-- Add source classification ('manual' | 'ai') and source_meta to summaries
ALTER TABLE "summaries" ADD COLUMN IF NOT EXISTS "source" VARCHAR(20) NOT NULL DEFAULT 'ai';
ALTER TABLE "summaries" ADD COLUMN IF NOT EXISTS "source_meta" JSONB;

-- Backfill legacy records: empty untitled notes without document_id -> 'manual'; others default to 'ai'
UPDATE "summaries"
SET "source" = 'manual'
WHERE "document_id" IS NULL
  AND btrim(COALESCE("title", '')) = ''
  AND ("content_json" IS NULL OR "content_json" = '[]'::jsonb);

CREATE INDEX IF NOT EXISTS "summaries_conversation_id_source_idx"
  ON "summaries" ("conversation_id", "source");
