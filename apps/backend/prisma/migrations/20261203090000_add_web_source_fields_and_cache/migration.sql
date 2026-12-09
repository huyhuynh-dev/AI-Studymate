-- Add web source metadata columns to documents and create global web_source_caches table
ALTER TABLE "documents"
  ADD COLUMN IF NOT EXISTS "source_type" VARCHAR(20) NOT NULL DEFAULT 'upload',
  ADD COLUMN IF NOT EXISTS "source_url" VARCHAR(2048),
  ADD COLUMN IF NOT EXISTS "canonical_url" VARCHAR(2048),
  ADD COLUMN IF NOT EXISTS "source_meta" JSONB;

-- Backfill legacy Google Docs records stored in doc_metadata
UPDATE "documents"
SET
  "source_type" = 'google_docs',
  "source_url" = COALESCE("source_url", "doc_metadata"->>'source_url')
WHERE "doc_metadata"->>'source_type' = 'google_docs'
  AND "source_type" = 'upload';

-- Enforce per-conversation URL deduplication when canonical_url is present
CREATE UNIQUE INDEX IF NOT EXISTS "uq_documents_conv_canonical_url"
  ON "documents" ("conversation_id", "canonical_url")
  WHERE "canonical_url" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "idx_documents_conv_source_type"
  ON "documents" ("conversation_id", "source_type");

-- Global cross-conversation cache for public web sources (7-day TTL by application policy)
CREATE TABLE IF NOT EXISTS "web_source_caches" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "url_hash" VARCHAR(64) NOT NULL,
  "canonical_url" VARCHAR(2048) NOT NULL,
  "source_url" VARCHAR(2048) NOT NULL,
  "domain" VARCHAR(255) NOT NULL,
  "title" VARCHAR(500) NOT NULL,
  "mime_type" VARCHAR(100) NOT NULL,
  "content_format" VARCHAR(20) NOT NULL,
  "storage_key" VARCHAR(1000) NOT NULL,
  "file_hash" VARCHAR(64) NOT NULL,
  "file_size" BIGINT NOT NULL,
  "page_count" INTEGER,
  "doc_metadata" JSONB,
  "source_meta" JSONB,
  "reference_document_id" UUID,
  "fetched_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  "hit_count" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "web_source_caches_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "web_source_caches_url_hash_key"
  ON "web_source_caches" ("url_hash");

CREATE INDEX IF NOT EXISTS "idx_web_source_caches_expires_at"
  ON "web_source_caches" ("expires_at");
