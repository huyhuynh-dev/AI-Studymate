import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { Document, Prisma } from '../../generated/prisma/client.js';
import { buildMultiTokenWhere } from '../workspace-search.helper.js';

export type DocumentResponse = Omit<Document, 'file_size'> & { file_size: number };

export function serializeDocument(doc: Document): DocumentResponse {
    return {
        ...doc,
        file_size: Number(doc.file_size),
    };
}

@Injectable()
export class DocumentsRepoService {
    constructor(private readonly prisma: PrismaService) { }

    async createDocument(data: Prisma.DocumentUncheckedCreateInput): Promise<DocumentResponse> {
        const created = await this.prisma.document.create({
            data,
        });
        return serializeDocument(created);
    }

    async getAllDocumentsByConversationId(
        conversationId: string,
        userId: string
    ): Promise<DocumentResponse[]> {
        const list = await this.prisma.document.findMany({
            where: {
                conversation_id: conversationId,
                user_id: userId,
            },
            orderBy: {
                created_at: 'desc',
            },
        });
        return list.map(serializeDocument);
    }

    async getDocumentById(documentId: string, userId: string): Promise<DocumentResponse | null> {
        const doc = await this.prisma.document.findFirst({
            where: {
                id: documentId,
                user_id: userId,
            },
        });
        return doc ? serializeDocument(doc) : null;
    }

    async searchDocumentsForUser(params: {
        userId: string;
        conversationId?: string;
        subjectId?: string;
        query?: string;
        limit?: number;
    }) {
        const tokenWhere = buildMultiTokenWhere<Prisma.DocumentWhereInput>(
            params.query,
            (token) => ({
                OR: [
                    { file_name: { contains: token, mode: 'insensitive' } },
                    { raw_text: { contains: token, mode: 'insensitive' } },
                ],
            }),
        );
        return await this.prisma.document.findMany({
            where: {
                user_id: params.userId,
                ...(params.conversationId ? { conversation_id: params.conversationId } : {}),
                ...(params.subjectId
                    ? {
                          conversation: {
                              subject_id: params.subjectId,
                          },
                      }
                    : {}),
                ...tokenWhere,
            },
            orderBy: { uploaded_at: 'desc' },
            take: params.limit ?? 5,
            select: {
                id: true,
                file_name: true,
                mime_type: true,
                page_count: true,
                ocr_status: true,
                embed_status: true,
                conversation_id: true,
                uploaded_at: true,
                conversation: {
                    select: {
                        id: true,
                        title: true,
                        subject: {
                            select: {
                                name: true,
                            },
                        },
                    },
                },
            },
        });
    }

    async findRawDocumentById(documentId: string): Promise<Document | null> {
        return await this.prisma.document.findUnique({
            where: { id: documentId },
        });
    }

    async findDocumentsPendingEmbedding(): Promise<Array<{ id: string }>> {
        return await this.prisma.document.findMany({
            where: {
                ocr_status: 'done',
                embed_status: 'pending',
            },
            select: {
                id: true,
            },
        });
    }

    async findIncompleteDocuments(): Promise<
        Array<{
            id: string;
            mime_type: string;
            storage_key: string;
            file_name: string;
            content_version: number;
            indexed_version: number;
        }>
    > {
        return await this.prisma.document.findMany({
            where: {
                OR: [
                    { ocr_status: { in: ['pending', 'processing'] } },
                    {
                        ocr_status: 'done',
                        embed_status: { in: ['pending', 'processing'] },
                    },
                ],
            },
            select: {
                id: true,
                mime_type: true,
                storage_key: true,
                file_name: true,
                content_version: true,
                indexed_version: true,
            },
        });
    }

    async findCompletedDocumentByHash(
        conversationId: string,
        userId: string,
        fileHash: string,
        excludeDocumentId: string
    ): Promise<Document | null> {
        return await this.prisma.document.findFirst({
            where: {
                conversation_id: conversationId,
                user_id: userId,
                file_hash: fileHash,
                id: { not: excludeDocumentId },
                ocr_status: 'done',
                embed_status: 'done',
            },
            orderBy: {
                created_at: 'desc',
            },
        });
    }

    async findByConversationAndCanonicalUrl(
        conversationId: string,
        userId: string,
        canonicalUrl: string,
    ): Promise<DocumentResponse | null> {
        const doc = await this.prisma.document.findFirst({
            where: {
                conversation_id: conversationId,
                user_id: userId,
                canonical_url: canonicalUrl,
            },
        });
        return doc ? serializeDocument(doc) : null;
    }

    async findByConversationAndCanonicalUrls(
        conversationId: string,
        userId: string,
        canonicalUrls: string[],
    ): Promise<Array<Pick<Document, 'id' | 'file_name' | 'canonical_url' | 'source_url' | 'embed_status' | 'ocr_status'>>> {
        if (!canonicalUrls.length) {
            return [];
        }
        return await this.prisma.document.findMany({
            where: {
                conversation_id: conversationId,
                user_id: userId,
                canonical_url: { in: canonicalUrls },
            },
            select: {
                id: true,
                file_name: true,
                canonical_url: true,
                source_url: true,
                embed_status: true,
                ocr_status: true,
            },
        });
    }

    async countWebSourcesByConversation(
        conversationId: string,
        userId: string,
    ): Promise<number> {
        return await this.prisma.document.count({
            where: {
                conversation_id: conversationId,
                user_id: userId,
                source_type: 'web_url',
            },
        });
    }

    async updateDocument(
        documentId: string,
        userId: string,
        data: Prisma.DocumentUpdateInput
    ): Promise<DocumentResponse> {
        try {
            const updated = await this.prisma.document.update({
                where: {
                    id: documentId,
                    user_id: userId,
                },
                data,
            });
            return serializeDocument(updated);
        } catch (error) {
            if (
                error instanceof Prisma.PrismaClientKnownRequestError &&
                error.code === 'P2025'
            ) {
                throw new NotFoundException('Không tìm thấy tài liệu hoặc bạn không có quyền truy cập');
            }
            throw error;
        }
    }

    async updateDocumentById(
        documentId: string,
        data: Prisma.DocumentUpdateInput
    ): Promise<DocumentResponse> {
        try {
            const updated = await this.prisma.document.update({
                where: { id: documentId },
                data,
            });
            return serializeDocument(updated);
        } catch (error) {
            if (
                error instanceof Prisma.PrismaClientKnownRequestError &&
                error.code === 'P2025'
            ) {
                throw new NotFoundException('Không tìm thấy tài liệu');
            }
            throw error;
        }
    }

    async updateDocumentWithOptimisticLock(
        documentId: string,
        userId: string,
        expectedVersion: number,
        data: Prisma.DocumentUncheckedUpdateManyInput
    ): Promise<DocumentResponse | null> {
        const result = await this.prisma.document.updateMany({
            where: {
                id: documentId,
                user_id: userId,
                content_version: expectedVersion,
            },
            data,
        });

        if (result.count === 0) {
            return null;
        }

        const updated = await this.prisma.document.findFirst({
            where: {
                id: documentId,
                user_id: userId,
            },
        });

        return updated ? serializeDocument(updated) : null;
    }

    async deleteDocument(documentId: string, userId: string): Promise<DocumentResponse> {
        try {
            const deleted = await this.prisma.document.delete({
                where: {
                    id: documentId,
                    user_id: userId,
                },
            });
            return serializeDocument(deleted);
        } catch (error) {
            if (
                error instanceof Prisma.PrismaClientKnownRequestError &&
                error.code === 'P2025'
            ) {
                throw new NotFoundException('Không tìm thấy tài liệu hoặc bạn không có quyền truy cập');
            }
            throw error;
        }
    }
}
