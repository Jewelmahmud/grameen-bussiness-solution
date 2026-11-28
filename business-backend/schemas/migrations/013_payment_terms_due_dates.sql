-- 013: payment terms and due dates
-- (design business-frontend/docs/superpowers/specs/2026-11-26-due-dates-payment-terms-design.md).
-- Additive and idempotent. Existing rows keep NULL: no due date is never counted as late.

-- How many days a customer of this business, or a supplier, has to pay (NULL = no term).
ALTER TABLE sales.tenant_customers
    ADD COLUMN IF NOT EXISTS payment_terms_days INTEGER;

ALTER TABLE purchasing.suppliers
    ADD COLUMN IF NOT EXISTS payment_terms_days INTEGER;

-- When a credit sale / purchase order is to be paid (NULL = no due date).
ALTER TABLE sales.orders
    ADD COLUMN IF NOT EXISTS due_date DATE;

ALTER TABLE purchasing.purchase_orders
    ADD COLUMN IF NOT EXISTS due_date DATE;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'tenant_customers_payment_terms_days_check'
    ) THEN
        ALTER TABLE sales.tenant_customers
            ADD CONSTRAINT tenant_customers_payment_terms_days_check
            CHECK (payment_terms_days BETWEEN 0 AND 365);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'suppliers_payment_terms_days_check'
    ) THEN
        ALTER TABLE purchasing.suppliers
            ADD CONSTRAINT suppliers_payment_terms_days_check
            CHECK (payment_terms_days BETWEEN 0 AND 365);
    END IF;
END $$;

COMMENT ON COLUMN sales.tenant_customers.payment_terms_days IS
    'Days a customer of this business has to pay a credit sale; NULL = no term.';
COMMENT ON COLUMN purchasing.suppliers.payment_terms_days IS
    'Days this business has to pay a purchase order of the supplier; NULL = no term.';
COMMENT ON COLUMN sales.orders.due_date IS
    'When a credit sale is to be paid; NULL = no due date (never late).';
COMMENT ON COLUMN purchasing.purchase_orders.due_date IS
    'When a purchase order is to be paid; NULL = no due date (never late).';
