-- 029: sales orders (design business-frontend/docs/superpowers/specs/2026-11-28-phase5-completion-design.md S2).
-- Which document a sale or order came from, and which sale a challan of an order made.
-- Additive and idempotent.

ALTER TABLE sales.orders
    ADD COLUMN IF NOT EXISTS source_order_uuid UUID;

ALTER TABLE sales.delivery_challans
    ADD COLUMN IF NOT EXISTS sale_order_uuid UUID;

CREATE INDEX IF NOT EXISTS idx_orders_source
    ON sales.orders (tenant_uuid, source_order_uuid) WHERE source_order_uuid IS NOT NULL;

COMMENT ON COLUMN sales.orders.source_order_uuid IS 'Quotation a sales order or sale came from, or sales order a delivery sale came from.';
COMMENT ON COLUMN sales.delivery_challans.sale_order_uuid IS 'For a challan of a sales order: the sale made by that delivery.';
