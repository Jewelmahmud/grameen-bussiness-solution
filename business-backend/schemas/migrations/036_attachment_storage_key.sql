-- 036: attached files move from the server's disk to private object storage
-- (design business-frontend/docs/superpowers/specs/2026-11-28-r2-storage-staging-design.md §5.3).
-- Additive and safe to run twice. A row without a key has no stored object.

ALTER TABLE core.attachments ADD COLUMN IF NOT EXISTS storage_key VARCHAR(500);

COMMENT ON COLUMN core.attachments.storage_key IS 'Object key in the private bucket; stored_name is its file name.';
