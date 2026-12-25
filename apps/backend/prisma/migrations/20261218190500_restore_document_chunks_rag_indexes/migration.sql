-- Khôi phục chỉ mục vector (HNSW) và full-text PGRoonga cho bảng document_chunks
-- (đã bị Prisma auto-generated DROP INDEX ở các migration 20261102062350 và 20261106013935).
CREATE EXTENSION IF NOT EXISTS pgroonga;

CREATE INDEX IF NOT EXISTS "document_chunks_embedding_hnsw_idx"
  ON "document_chunks"
  USING hnsw ("embedding" vector_cosine_ops);

CREATE INDEX IF NOT EXISTS "document_chunks_content_pgroonga_idx"
  ON "document_chunks"
  USING pgroonga ("content");
