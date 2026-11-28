-- 008: customer dues (halkhata slice 1, design docs/superpowers/specs/2026-11-21-halkhata-dues-design.md).
-- Additive and idempotent.

-- Shop customers (name + phone) usually have no email or Grameen login.
ALTER TABLE core.user_cache
    ALTER COLUMN email DROP NOT NULL;

-- A credit sale names its customer (sales.orders.user_uuid is the cashier).
ALTER TABLE sales.orders
    ADD COLUMN IF NOT EXISTS customer_uuid UUID;

CREATE INDEX IF NOT EXISTS idx_orders_tenant_customer
    ON sales.orders (tenant_uuid, customer_uuid)
    WHERE customer_uuid IS NOT NULL;

-- Per-shop customer money settings (sales.customers is global across shops).
ALTER TABLE sales.tenant_customers
    ADD COLUMN IF NOT EXISTS opening_due DECIMAL(15,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS credit_limit DECIMAL(15,2) NOT NULL DEFAULT 0;

COMMENT ON COLUMN sales.orders.customer_uuid IS
    'Customer (sales.customers.user_uuid) of the sale; required for credit (halkhata) sales.';
COMMENT ON COLUMN sales.tenant_customers.opening_due IS
    'What the customer already owed this shop when its dues started being kept here.';
COMMENT ON COLUMN sales.tenant_customers.credit_limit IS
    'Most this customer may owe this shop; 0 = no limit. Credit sales above it are refused.';
