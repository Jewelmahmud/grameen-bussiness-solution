-- 037: uploaded product images
-- (design business-frontend/docs/superpowers/specs/2026-11-28-r2-storage-staging-design.md §5.1).
-- Additive and safe to run twice. A row without a key is a link that was not uploaded here.

ALTER TABLE catalog.product_images ADD COLUMN IF NOT EXISTS storage_key VARCHAR(500);
ALTER TABLE catalog.product_images ADD COLUMN IF NOT EXISTS size_bytes INTEGER;
ALTER TABLE catalog.product_images ADD COLUMN IF NOT EXISTS mime_type VARCHAR(100);
ALTER TABLE catalog.product_images ADD COLUMN IF NOT EXISTS uploaded_by_uuid UUID;

CREATE INDEX IF NOT EXISTS idx_product_images_product
    ON catalog.product_images (product_uuid, display_order);

COMMENT ON COLUMN catalog.product_images.storage_key IS 'Object key in the public bucket; image_url is its public link.';
