import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { DocumentChunk, Prisma } from '../../generated/prisma/client.js';
import {
    computeChunkContentHash,
    type ExistingChunkForDiff,
    type InsertChunkPlanItem,
    type KeptChunkPlanItem,
} from '../../documents/helpers/chunk-diff.helper.js';
import {
    extractTextAnchorFromChunkMetadata,
    type TextCitationAnchor,
} from '../../common/types/source-ref.types.js';

export interface InsertedChunkRecord {
    id: string;
    chunkIndex: number;
    pageNumbers: number[];
    content: string;
    hasImage: boolean;
    metadata?: Record<string, unknown>;
}

/**
 * Số dòng tối đa trong một câu lệnh multi-row INSERT.
 * Gộp lô loại bỏ chi phí round-trip/compile của Prisma cho từng chunk
 * (đo thực tế: 60 lệnh INSERT riêng lẻ ~2.640 ms, còn 1 lệnh gộp 60 dòng ~63 ms),
 * nhờ đó transaction không bị vượt mốc 5.000 ms mặc định của Prisma.
 */
const CHUNK_WRITE_BATCH_SIZE = 50;

/**
 * Prisma mặc định chỉ cho interactive transaction sống 5.000 ms (maxWait 2.000 ms).
 * Nới ngưỡng để tài liệu rất lớn (hàng trăm chunk) vẫn còn biên an toàn.
 */
const CHUNK_WRITE_TRANSACTION_TIMEOUT_MS = 30_000;
const CHUNK_WRITE_TRANSACTION_MAX_WAIT_MS = 10_000;

const CHUNK_WRITE_TRANSACTION_OPTIONS = {
    timeout: CHUNK_WRITE_TRANSACTION_TIMEOUT_MS,
    maxWait: CHUNK_WRITE_TRANSACTION_MAX_WAIT_MS,
} as const;

/** Một dòng INSERT đã chuẩn hóa của bảng "document_chunks" (dùng cho chèn theo lô). */
interface ChunkInsertRow {
    chunkIndex: number;
    pageNumbers: number[];
    content: string;
    contentHash: string;
    vector: string;
    rawContent?: string;
    tokenCount?: number;
    headings?: string[];
    bboxes?: unknown[];
    metadata?: Record<string, unknown>;
    chunkType?: 'text' | 'table' | 'code' | 'formula' | 'image_desc' | 'mixed';
    hasImage?: boolean;
    hasTable?: boolean;
}

@Injectable()
export class DocumentChunksRepoService {
    constructor(private readonly prisma: PrismaService) {}

    async createDocumentChunk(
        documentId: string,
        userId: string,
        data: Omit<Prisma.DocumentChunkUncheckedCreateInput, 'document_id'>
    ): Promise<DocumentChunk> {
        const document = await this.prisma.document.findFirst({
            where: {
                id: documentId,
                user_id: userId,
            },
            select: {
                id: true,
            },
        });

        if (!document) {
            throw new NotFoundException('Không tìm thấy tài liệu hoặc bạn không có quyền truy cập');
        }

        return await this.prisma.documentChunk.create({
            data: {
                ...data,
                document_id: documentId,
            },
        });
    }

    async getAllDocumentChunks(
        documentId: string,
        userId: string
    ): Promise<DocumentChunk[]> {
        return await this.prisma.documentChunk.findMany({
            where: {
                document_id: documentId,
                document: {
                    user_id: userId,
                },
            },
            orderBy: {
                chunk_index: 'asc',
            },
        });
    }

    /**
     * Lấy danh sách chunks (kèm page_numbers, headings, bboxes) cho nhiều tài liệu một lượt,
     * phục vụ sinh Flashcard & Quiz AI gắn nguồn gốc tọa độ.
     */
    async findChunksByDocumentIds(
        documentIds: string[],
        userId?: string
    ): Promise<
        Array<{
            id: string;
            document_id: string;
            chunk_index: number;
            content: string;
            raw_content: string | null;
            page_numbers: number[];
            headings: string[];
            bboxes: Prisma.JsonValue | null;
            chunk_metadata: Prisma.JsonValue | null;
        }>
    > {
        const uniqueIds = [...new Set(documentIds.filter(Boolean))];
        if (uniqueIds.length === 0) return [];

        return await this.prisma.documentChunk.findMany({
            where: {
                document_id: { in: uniqueIds },
                ...(userId ? { document: { user_id: userId } } : {}),
            },
            select: {
                id: true,
                document_id: true,
                chunk_index: true,
                content: true,
                raw_content: true,
                page_numbers: true,
                headings: true,
                bboxes: true,
                chunk_metadata: true,
            },
            orderBy: [{ document_id: 'asc' }, { chunk_index: 'asc' }],
        });
    }

    /**
     * Truy xuất danh sách chunks mục tiêu (kèm các chunk liền kề chunk_index ± 1 trong cùng tài liệu)
     * phục vụ tính năng Weak-Chunk Targeted Quiz mà vẫn giữ đầy đủ ngữ cảnh và tọa độ source_refs.
     */
    async findChunksWithNeighborsByIds(
        chunkIds: string[],
        userId: string,
        conversationId: string
    ): Promise<
        Array<{
            documentId: string;
            fileName: string;
            chunks: Array<{
                id: string;
                chunkIndex: number;
                content: string;
                rawContent: string | null;
                pageNumbers: number[];
                headings: string[];
                bboxes: Prisma.JsonValue | null;
                textAnchor?: TextCitationAnchor;
            }>;
        }>
    > {
        const uniqueIds = [...new Set(chunkIds.filter(Boolean))];
        if (uniqueIds.length === 0) return [];

        const targetRows = await this.prisma.documentChunk.findMany({
            where: {
                id: { in: uniqueIds },
                document: {
                    user_id: userId,
                    conversation_id: conversationId,
                },
            },
            select: {
                id: true,
                document_id: true,
                chunk_index: true,
                content: true,
                raw_content: true,
                page_numbers: true,
                headings: true,
                bboxes: true,
                document: {
                    select: {
                        file_name: true,
                    },
                },
            },
        });

        if (targetRows.length === 0) return [];

        const neighborIndexesByDoc = new Map<string, Set<number>>();
        const docNameMap = new Map<string, string>();

        for (const row of targetRows) {
            docNameMap.set(row.document_id, row.document.file_name);
            let idxSet = neighborIndexesByDoc.get(row.document_id);
            if (!idxSet) {
                idxSet = new Set<number>();
                neighborIndexesByDoc.set(row.document_id, idxSet);
            }
            if (row.chunk_index > 0) idxSet.add(row.chunk_index - 1);
            idxSet.add(row.chunk_index);
            idxSet.add(row.chunk_index + 1);
        }

        const orConditions = Array.from(neighborIndexesByDoc.entries()).map(
            ([docId, indexes]) => ({
                document_id: docId,
                chunk_index: { in: Array.from(indexes) },
            })
        );

        const expandedRows = await this.prisma.documentChunk.findMany({
            where: {
                OR: orConditions,
                document: {
                    user_id: userId,
                    conversation_id: conversationId,
                },
            },
            select: {
                id: true,
                document_id: true,
                chunk_index: true,
                content: true,
                raw_content: true,
                page_numbers: true,
                headings: true,
                bboxes: true,
                chunk_metadata: true,
                document: {
                    select: {
                        file_name: true,
                    },
                },
            },
            orderBy: [{ document_id: 'asc' }, { chunk_index: 'asc' }],
        });

        const grouped = new Map<
            string,
            {
                documentId: string;
                fileName: string;
                chunks: Array<{
                    id: string;
                    chunkIndex: number;
                    content: string;
                    rawContent: string | null;
                    pageNumbers: number[];
                    headings: string[];
                    bboxes: Prisma.JsonValue | null;
                    textAnchor?: TextCitationAnchor;
                }>;
            }
        >();

        for (const row of expandedRows) {
            let entry = grouped.get(row.document_id);
            if (!entry) {
                entry = {
                    documentId: row.document_id,
                    fileName:
                        docNameMap.get(row.document_id) ??
                        row.document.file_name,
                    chunks: [],
                };
                grouped.set(row.document_id, entry);
            }
            const textAnchor = extractTextAnchorFromChunkMetadata(row.chunk_metadata);
            entry.chunks.push({
                id: row.id,
                chunkIndex: row.chunk_index,
                content: row.content,
                rawContent: row.raw_content,
                pageNumbers: row.page_numbers,
                headings: row.headings,
                bboxes: row.bboxes,
                ...(textAnchor ? { textAnchor } : {}),
            });
        }

        return Array.from(grouped.values());
    }

    async getDocumentChunkById(
        chunkId: string,
        documentId: string,
        userId: string
    ): Promise<DocumentChunk | null> {
        return await this.prisma.documentChunk.findFirst({
            where: {
                id: chunkId,
                document_id: documentId,
                document: {
                    user_id: userId,
                },
            },
        });
    }

    async updateDocumentChunk(
        chunkId: string,
        documentId: string,
        userId: string,
        data: Prisma.DocumentChunkUpdateInput
    ): Promise<DocumentChunk> {
        try {
            return await this.prisma.documentChunk.update({
                where: {
                    id: chunkId,
                    document_id: documentId,
                    document: {
                        user_id: userId,
                    },
                },
                data,
            });
        } catch (error) {
            if (
                error instanceof Prisma.PrismaClientKnownRequestError &&
                error.code === 'P2025'
            ) {
                throw new NotFoundException('Không tìm thấy đoạn tài liệu hoặc bạn không có quyền truy cập');
            }
            throw error;
        }
    }

    async updateDocumentChunkEmbedding(
        chunkId: string,
        documentId: string,
        userId: string,
        embedding: number[]
    ): Promise<void> {
        if (
            embedding.length !== 768 ||
            embedding.some((value) => !Number.isFinite(value))
        ) {
            throw new BadRequestException('Embedding phải chứa đúng 768 giá trị số hợp lệ');
        }

        const vector = `[${embedding.join(',')}]`;
        const updatedRows = await this.prisma.$executeRaw(
            Prisma.sql`
                UPDATE "document_chunks"
                SET "embedding" = ${vector}::vector
                WHERE "id" = ${chunkId}::uuid
                  AND "document_id" = ${documentId}::uuid
                  AND EXISTS (
                      SELECT 1
                      FROM "documents"
                      WHERE "documents"."id" = "document_chunks"."document_id"
                        AND "documents"."user_id" = ${userId}::uuid
                  )
            `
        );

        if (updatedRows === 0) {
            throw new NotFoundException('Không tìm thấy đoạn tài liệu hoặc bạn không có quyền truy cập');
        }
    }

    /**
     * Xóa toàn bộ chunks cũ của document (đảm bảo idempotent khi BullMQ retry)
     * và lưu danh sách chunks kèm vector 768 chiều vào pgvector trong một transaction.
     */
    async replaceChunksWithEmbeddings(
        documentId: string,
        chunks: Array<{
            chunkIndex: number;
            pageNumbers: number[];
            content: string;
            embedding: number[];
            contentHash?: string;
            rawContent?: string;
            tokenCount?: number;
            headings?: string[];
            bboxes?: unknown[];
            chunkType?: 'text' | 'table' | 'code' | 'formula' | 'image_desc' | 'mixed';
            hasImage?: boolean;
            hasTable?: boolean;
            metadata?: Record<string, unknown>;
        }>
    ): Promise<InsertedChunkRecord[]> {
        for (const chunk of chunks) {
            if (
                chunk.embedding.length !== 768 ||
                chunk.embedding.some((value) => !Number.isFinite(value))
            ) {
                throw new BadRequestException(
                    `Chunk #${chunk.chunkIndex} có vector embedding không hợp lệ (yêu cầu 768 chiều)`
                );
            }
        }

        const rows: ChunkInsertRow[] = chunks.map((chunk) => ({
            chunkIndex: chunk.chunkIndex,
            pageNumbers: chunk.pageNumbers,
            content: chunk.content,
            contentHash:
                chunk.contentHash ??
                computeChunkContentHash({
                    content: chunk.content,
                    headings: chunk.headings,
                }),
            vector: `[${chunk.embedding.join(',')}]`,
            rawContent: chunk.rawContent,
            tokenCount: chunk.tokenCount,
            headings: chunk.headings,
            bboxes: chunk.bboxes,
            metadata: chunk.metadata,
            chunkType: chunk.chunkType,
            hasImage: chunk.hasImage,
            hasTable: chunk.hasTable,
        }));

        const insertedRecords: InsertedChunkRecord[] = [];

        await this.prisma.$transaction(
            async (tx) => {
                await tx.documentChunk.deleteMany({
                    where: { document_id: documentId },
                });

                const inserted = await this.insertChunkRows(
                    tx,
                    documentId,
                    rows
                );
                if (inserted.length === 0) {
                    return;
                }

                const idByChunkIndex = new Map(
                    inserted.map((record) => [record.chunkIndex, record.id])
                );

                // Giữ đúng thứ tự chunk như tham số đầu vào (caller dùng phần tử [0] làm mốc liên kết asset)
                for (const row of rows) {
                    const id = idByChunkIndex.get(row.chunkIndex);
                    if (!id) {
                        continue;
                    }

                    insertedRecords.push({
                        id,
                        chunkIndex: row.chunkIndex,
                        pageNumbers: row.pageNumbers,
                        content: row.content,
                        hasImage: row.hasImage ?? false,
                        metadata: row.metadata,
                    });
                }
            },
            CHUNK_WRITE_TRANSACTION_OPTIONS
        );

        return insertedRecords;
    }

    /**
     * Chèn danh sách chunk vào "document_chunks" bằng multi-row INSERT theo lô.
     * - Mỗi lô chỉ tốn 1 round-trip + 1 lần compile query thay vì 1 round-trip/chunk.
     * - Trả về danh sách `{ id, chunkIndex }` để caller dựng lại InsertedChunkRecord.
     */
    private async insertChunkRows(
        tx: Prisma.TransactionClient,
        documentId: string,
        rows: ChunkInsertRow[]
    ): Promise<Array<{ id: string; chunkIndex: number }>> {
        const inserted: Array<{ id: string; chunkIndex: number }> = [];

        for (
            let start = 0;
            start < rows.length;
            start += CHUNK_WRITE_BATCH_SIZE
        ) {
            const batch = rows.slice(start, start + CHUNK_WRITE_BATCH_SIZE);

            const valueRows = batch.map(
                (row) => Prisma.sql`(
                    gen_random_uuid(),
                    ${documentId}::uuid,
                    ${row.chunkIndex}::integer,
                    ${row.pageNumbers}::integer[],
                    ${row.content}::text,
                    ${row.rawContent ?? null}::text,
                    ${row.contentHash}::text,
                    ${row.tokenCount ?? null}::integer,
                    ${row.headings ?? []}::text[],
                    ${row.bboxes ? JSON.stringify(row.bboxes) : null}::jsonb,
                    ${row.metadata ? JSON.stringify(row.metadata) : null}::jsonb,
                    ${row.chunkType ?? 'text'}::"ChunkType",
                    ${row.hasImage ?? false}::boolean,
                    ${row.hasTable ?? false}::boolean,
                    ${row.vector}::vector,
                    NOW()
                )`
            );

            const insertedRows = await tx.$queryRaw<
                Array<{ id: string; chunk_index: number }>
            >(
                Prisma.sql`
                    INSERT INTO "document_chunks" (
                        "id", "document_id", "chunk_index", "page_numbers", "content",
                        "raw_content", "content_hash", "token_count", "headings", "bboxes", "chunk_metadata",
                        "chunk_type", "has_image", "has_table", "embedding", "created_at"
                    )
                    VALUES ${Prisma.join(valueRows)}
                    RETURNING "id", "chunk_index"
                `
            );

            for (const record of insertedRows) {
                inserted.push({
                    id: record.id,
                    chunkIndex: record.chunk_index,
                });
            }
        }

        return inserted;
    }

    async findExistingChunksForDiff(
        documentId: string
    ): Promise<ExistingChunkForDiff[]> {
        const rows = await this.prisma.documentChunk.findMany({
            where: { document_id: documentId },
            orderBy: { chunk_index: 'asc' },
            select: {
                id: true,
                chunk_index: true,
                content_hash: true,
                content: true,
                headings: true,
            },
        });

        return rows.map((row) => ({
            id: row.id,
            chunkIndex: row.chunk_index,
            contentHash: row.content_hash,
            content: row.content,
            headings: row.headings,
        }));
    }

    /**
     * Phương án 2: Áp dụng kế hoạch Incremental Chunk Diffing trong một Prisma transaction duy nhất.
     * - Xóa chunk dư thừa (`toDeleteIds`).
     * - Dùng 2-Phase Negative-Index Shift để cập nhật `chunk_index` & metadata cho `keptChunks` mà KHÔNG chạm vào `id` (UUID) hay `embedding` 768 chiều cũ.
     * - Chỉ INSERT các chunk mới/sửa đổi (`toInsertWithEmbeddings`) kèm vector mới.
     */
    async applyIncrementalChunkPlanWithEmbeddings(
        documentId: string,
        plan: {
            keptChunks: KeptChunkPlanItem[];
            toInsertWithEmbeddings: Array<
                InsertChunkPlanItem & { embedding: number[] }
            >;
            toDeleteIds: string[];
        }
    ): Promise<InsertedChunkRecord[]> {
        for (const item of plan.toInsertWithEmbeddings) {
            if (
                item.embedding.length !== 768 ||
                item.embedding.some((value) => !Number.isFinite(value))
            ) {
                throw new BadRequestException(
                    `Chunk #${item.chunkIndex} có vector embedding không hợp lệ (yêu cầu 768 chiều)`
                );
            }
        }

        const resultRecords: InsertedChunkRecord[] = [];

        await this.prisma.$transaction(async (tx) => {
            if (plan.toDeleteIds.length > 0) {
                await tx.documentChunk.deleteMany({
                    where: {
                        document_id: documentId,
                        id: { in: plan.toDeleteIds },
                    },
                });
            }

            // Phase 1: Dời tạm các chunk giữ nguyên bị đổi vị trí sang index âm để tránh xung đột @@unique([document_id, chunk_index])
            const shiftedChunks = plan.keptChunks.filter(
                (kept) => kept.previousChunkIndex !== kept.chunkIndex
            );
            for (
                let start = 0;
                start < shiftedChunks.length;
                start += CHUNK_WRITE_BATCH_SIZE
            ) {
                const batch = shiftedChunks.slice(
                    start,
                    start + CHUNK_WRITE_BATCH_SIZE
                );
                const valueRows = batch.map(
                    (kept, index) => Prisma.sql`(
                        ${kept.existingId}::uuid,
                        ${-(start + index + 1)}::integer
                    )`
                );

                await tx.$executeRaw(
                    Prisma.sql`
                        UPDATE "document_chunks" AS c
                        SET "chunk_index" = v."chunk_index"
                        FROM (VALUES ${Prisma.join(valueRows)}) AS v("id", "chunk_index")
                        WHERE c."id" = v."id"
                          AND c."document_id" = ${documentId}::uuid
                    `
                );
            }

            // Phase 2: Cập nhật vị trí & metadata mới cho keptChunks, bảo toàn 100% UUID và vector embedding cũ
            for (
                let start = 0;
                start < plan.keptChunks.length;
                start += CHUNK_WRITE_BATCH_SIZE
            ) {
                const batch = plan.keptChunks.slice(
                    start,
                    start + CHUNK_WRITE_BATCH_SIZE
                );
                const valueRows = batch.map((kept) => {
                    const { chunk } = kept;
                    return Prisma.sql`(
                        ${kept.existingId}::uuid,
                        ${kept.chunkIndex}::integer,
                        ${chunk.pageNumbers}::integer[],
                        ${chunk.rawContent ?? null}::text,
                        ${kept.contentHash}::text,
                        ${chunk.tokenCount ?? null}::integer,
                        ${chunk.headings ?? []}::text[],
                        ${chunk.bboxes ? JSON.stringify(chunk.bboxes) : null}::jsonb,
                        ${chunk.metadata ? JSON.stringify(chunk.metadata) : null}::jsonb,
                        ${chunk.chunkType ?? 'text'}::"ChunkType",
                        ${chunk.hasImage ?? false}::boolean,
                        ${chunk.hasTable ?? false}::boolean
                    )`;
                });

                await tx.$executeRaw(
                    Prisma.sql`
                        UPDATE "document_chunks" AS c
                        SET "chunk_index" = v."chunk_index",
                            "page_numbers" = v."page_numbers",
                            "raw_content" = v."raw_content",
                            "content_hash" = v."content_hash",
                            "token_count" = v."token_count",
                            "headings" = v."headings",
                            "bboxes" = v."bboxes",
                            "chunk_metadata" = v."chunk_metadata",
                            "chunk_type" = v."chunk_type",
                            "has_image" = v."has_image",
                            "has_table" = v."has_table"
                        FROM (VALUES ${Prisma.join(valueRows)}) AS v(
                            "id", "chunk_index", "page_numbers", "raw_content", "content_hash",
                            "token_count", "headings", "bboxes", "chunk_metadata",
                            "chunk_type", "has_image", "has_table"
                        )
                        WHERE c."id" = v."id"
                          AND c."document_id" = ${documentId}::uuid
                    `
                );
            }

            for (const kept of plan.keptChunks) {
                const { chunk } = kept;
                resultRecords.push({
                    id: kept.existingId,
                    chunkIndex: kept.chunkIndex,
                    pageNumbers: chunk.pageNumbers,
                    content: chunk.content,
                    hasImage: chunk.hasImage ?? false,
                    metadata: chunk.metadata,
                });
            }

            // Phase 3: Chèn các chunk mới / bị sửa đổi kèm vector 768 chiều (gộp lô multi-row INSERT)
            const insertRows: ChunkInsertRow[] = plan.toInsertWithEmbeddings.map(
                (item) => ({
                    chunkIndex: item.chunkIndex,
                    pageNumbers: item.chunk.pageNumbers,
                    content: item.chunk.content,
                    contentHash: item.contentHash,
                    vector: `[${item.embedding.join(',')}]`,
                    rawContent: item.chunk.rawContent,
                    tokenCount: item.chunk.tokenCount,
                    headings: item.chunk.headings,
                    bboxes: item.chunk.bboxes,
                    metadata: item.chunk.metadata,
                    chunkType: item.chunk.chunkType,
                    hasImage: item.chunk.hasImage,
                    hasTable: item.chunk.hasTable,
                })
            );

            const inserted = await this.insertChunkRows(
                tx,
                documentId,
                insertRows
            );
            const idByChunkIndex = new Map(
                inserted.map((record) => [record.chunkIndex, record.id])
            );

            for (const row of insertRows) {
                const id = idByChunkIndex.get(row.chunkIndex);
                if (!id) {
                    continue;
                }

                resultRecords.push({
                    id,
                    chunkIndex: row.chunkIndex,
                    pageNumbers: row.pageNumbers,
                    content: row.content,
                    hasImage: row.hasImage ?? false,
                    metadata: row.metadata,
                });
            }
        }, CHUNK_WRITE_TRANSACTION_OPTIONS);

        return resultRecords.sort((a, b) => a.chunkIndex - b.chunkIndex);
    }

    async countByDocumentId(documentId: string): Promise<number> {
        return await this.prisma.documentChunk.count({
            where: { document_id: documentId },
        });
    }

    async findChunkRecordsByDocumentId(
        documentId: string
    ): Promise<InsertedChunkRecord[]> {
        const rows = await this.prisma.documentChunk.findMany({
            where: { document_id: documentId },
            orderBy: { chunk_index: 'asc' },
            select: {
                id: true,
                chunk_index: true,
                page_numbers: true,
                content: true,
                has_image: true,
                bboxes: true,
                chunk_metadata: true,
            },
        });

        return rows.map((row) => ({
            id: row.id,
            chunkIndex: row.chunk_index,
            pageNumbers: row.page_numbers,
            content: row.content,
            hasImage: row.has_image,
            metadata:
                row.chunk_metadata && typeof row.chunk_metadata === 'object'
                    ? (row.chunk_metadata as Record<string, unknown>)
                    : undefined,
        }));
    }

    /**
     * Sao chép toàn bộ chunks (bao gồm cả vector embedding 768 chiều) từ tài liệu nguồn sang tài liệu đích
     * khi phát hiện trùng lặp file_hash trong cùng cuộc trò chuyện.
     */
    async cloneChunksFromDocument(
        sourceDocumentId: string,
        targetDocumentId: string
    ): Promise<number> {
        return await this.prisma.$transaction(async (tx) => {
            await tx.documentChunk.deleteMany({
                where: { document_id: targetDocumentId },
            });

            const copiedCount = await tx.$executeRaw(
                Prisma.sql`
                    INSERT INTO "document_chunks" (
                        "id", "document_id", "chunk_index", "page_numbers", "content",
                        "raw_content", "content_hash", "token_count", "headings", "bboxes", "chunk_metadata",
                        "chunk_type", "has_image", "has_table", "embedding", "created_at"
                    )
                    SELECT
                        gen_random_uuid(),
                        ${targetDocumentId}::uuid,
                        "chunk_index",
                        "page_numbers",
                        "content",
                        "raw_content",
                        "content_hash",
                        "token_count",
                        "headings",
                        "bboxes",
                        "chunk_metadata",
                        "chunk_type",
                        "has_image",
                        "has_table",
                        "embedding",
                        NOW()
                    FROM "document_chunks"
                    WHERE "document_id" = ${sourceDocumentId}::uuid
                    ORDER BY "chunk_index" ASC
                `
            );

            return Number(copiedCount);
        });
    }

    async deleteDocumentChunk(
        chunkId: string,
        documentId: string,
        userId: string
    ): Promise<DocumentChunk> {
        try {
            return await this.prisma.documentChunk.delete({
                where: {
                    id: chunkId,
                    document_id: documentId,
                    document: {
                        user_id: userId,
                    },
                },
            });
        } catch (error) {
            if (
                error instanceof Prisma.PrismaClientKnownRequestError &&
                error.code === 'P2025'
            ) {
                throw new NotFoundException('Không tìm thấy đoạn tài liệu hoặc bạn không có quyền truy cập');
            }
            throw error;
        }
    }
}
