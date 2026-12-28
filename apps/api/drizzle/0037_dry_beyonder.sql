-- Collapse pre-existing duplicate chunks (concurrent ingest runs could both insert the same
-- chunk_index) before the unique index can be created. Keep the newest row per position so the
-- surviving set matches the latest completed run.
DELETE FROM "knowledge_source_chunks" AS dup
USING "knowledge_source_chunks" AS keep
WHERE dup."knowledge_source_id" = keep."knowledge_source_id"
  AND dup."chunk_index" = keep."chunk_index"
  AND (
    dup."created_at" < keep."created_at"
    OR (dup."created_at" = keep."created_at" AND dup."id" < keep."id")
  );
--> statement-breakpoint
CREATE UNIQUE INDEX "knowledge_source_chunks_source_chunk_idx" ON "knowledge_source_chunks" USING btree ("knowledge_source_id","chunk_index");
