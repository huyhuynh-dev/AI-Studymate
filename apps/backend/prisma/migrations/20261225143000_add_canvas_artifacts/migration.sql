-- CreateTable
CREATE TABLE "canvas_artifacts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "conversation_id" UUID NOT NULL,
    "chat_session_id" UUID,
    "user_id" UUID NOT NULL,
    "source_message_id" VARCHAR(255),
    "title" VARCHAR(255) NOT NULL,
    "kind" VARCHAR(30) NOT NULL,
    "language" VARCHAR(40),
    "current_version_number" INTEGER NOT NULL DEFAULT 1,
    "linked_summary_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "canvas_artifacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "canvas_artifact_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "artifact_id" UUID NOT NULL,
    "version_number" INTEGER NOT NULL,
    "author_type" VARCHAR(16) NOT NULL,
    "content_markdown" TEXT,
    "content_json" JSONB,
    "change_summary" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "canvas_artifact_versions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_canvas_artifacts_conv_updated" ON "canvas_artifacts"("conversation_id", "updated_at" DESC);

-- CreateIndex
CREATE INDEX "idx_canvas_artifacts_session" ON "canvas_artifacts"("chat_session_id");

-- CreateIndex
CREATE INDEX "idx_canvas_artifacts_user" ON "canvas_artifacts"("user_id");

-- CreateIndex
CREATE INDEX "idx_canvas_artifact_versions_art_ver" ON "canvas_artifact_versions"("artifact_id", "version_number" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "uq_canvas_artifact_version" ON "canvas_artifact_versions"("artifact_id", "version_number");

-- AddForeignKey
ALTER TABLE "canvas_artifacts" ADD CONSTRAINT "canvas_artifacts_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "canvas_artifacts" ADD CONSTRAINT "canvas_artifacts_chat_session_id_fkey" FOREIGN KEY ("chat_session_id") REFERENCES "chat_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "canvas_artifacts" ADD CONSTRAINT "canvas_artifacts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "canvas_artifacts" ADD CONSTRAINT "canvas_artifacts_linked_summary_id_fkey" FOREIGN KEY ("linked_summary_id") REFERENCES "summaries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "canvas_artifact_versions" ADD CONSTRAINT "canvas_artifact_versions_artifact_id_fkey" FOREIGN KEY ("artifact_id") REFERENCES "canvas_artifacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
