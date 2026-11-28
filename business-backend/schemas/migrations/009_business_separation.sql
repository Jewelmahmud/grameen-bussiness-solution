-- Migration 009: separate businesses and branches (industry-platform-plan.md Phase 1, ADR-011).
-- A tenant (one owner account) owns one or more businesses. Each business keeps its own books,
-- customer links (dues), suppliers, purchase orders, expenses, returns, warranties and employees,
-- so every one of those tables gets business_uuid, unique keys become per business, and existing rows
-- are given the business they belong to (their natural parent, else the tenant's primary business).
-- Businesses get branches; a main branch is created for every business, now and for new ones.
-- Additive: no table or column is dropped. Old unique keys are replaced by per-business ones.
-- Safe to run twice. Runs in one transaction (src/database/migrations.js).

-- 1. The column and its index on every per-tenant table -------------------------------------------
ALTER TABLE finance.chart_of_accounts ADD COLUMN IF NOT EXISTS business_uuid UUID;
ALTER TABLE finance.journal_entries ADD COLUMN IF NOT EXISTS business_uuid UUID;
ALTER TABLE finance.general_ledger ADD COLUMN IF NOT EXISTS business_uuid UUID;
ALTER TABLE finance.payments ADD COLUMN IF NOT EXISTS business_uuid UUID;
ALTER TABLE finance.expenses ADD COLUMN IF NOT EXISTS business_uuid UUID;
ALTER TABLE finance.expense_categories ADD COLUMN IF NOT EXISTS business_uuid UUID;
ALTER TABLE finance.payment_methods ADD COLUMN IF NOT EXISTS business_uuid UUID;
ALTER TABLE sales.tenant_customers ADD COLUMN IF NOT EXISTS business_uuid UUID;
ALTER TABLE purchasing.suppliers ADD COLUMN IF NOT EXISTS business_uuid UUID;
ALTER TABLE purchasing.purchase_orders ADD COLUMN IF NOT EXISTS business_uuid UUID;
ALTER TABLE purchasing.purchase_returns ADD COLUMN IF NOT EXISTS business_uuid UUID;
ALTER TABLE sales.returns ADD COLUMN IF NOT EXISTS business_uuid UUID;
ALTER TABLE warranty.warranties ADD COLUMN IF NOT EXISTS business_uuid UUID;
ALTER TABLE warranty.claims ADD COLUMN IF NOT EXISTS business_uuid UUID;
ALTER TABLE hr.employees ADD COLUMN IF NOT EXISTS business_uuid UUID;

CREATE INDEX IF NOT EXISTS idx_chart_of_accounts_tenant_business ON finance.chart_of_accounts (tenant_uuid, business_uuid);
CREATE INDEX IF NOT EXISTS idx_journal_entries_tenant_business ON finance.journal_entries (tenant_uuid, business_uuid);
CREATE INDEX IF NOT EXISTS idx_general_ledger_tenant_business ON finance.general_ledger (tenant_uuid, business_uuid);
CREATE INDEX IF NOT EXISTS idx_payments_tenant_business ON finance.payments (tenant_uuid, business_uuid);
CREATE INDEX IF NOT EXISTS idx_expenses_tenant_business ON finance.expenses (tenant_uuid, business_uuid);
CREATE INDEX IF NOT EXISTS idx_expense_categories_tenant_business ON finance.expense_categories (tenant_uuid, business_uuid);
CREATE INDEX IF NOT EXISTS idx_payment_methods_tenant_business ON finance.payment_methods (tenant_uuid, business_uuid);
CREATE INDEX IF NOT EXISTS idx_tenant_customers_tenant_business ON sales.tenant_customers (tenant_uuid, business_uuid);
CREATE INDEX IF NOT EXISTS idx_suppliers_tenant_business ON purchasing.suppliers (tenant_uuid, business_uuid);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_tenant_business ON purchasing.purchase_orders (tenant_uuid, business_uuid);
CREATE INDEX IF NOT EXISTS idx_purchase_returns_tenant_business ON purchasing.purchase_returns (tenant_uuid, business_uuid);
CREATE INDEX IF NOT EXISTS idx_sales_returns_tenant_business ON sales.returns (tenant_uuid, business_uuid);
CREATE INDEX IF NOT EXISTS idx_warranties_tenant_business ON warranty.warranties (tenant_uuid, business_uuid);
CREATE INDEX IF NOT EXISTS idx_claims_tenant_business ON warranty.claims (tenant_uuid, business_uuid);
CREATE INDEX IF NOT EXISTS idx_employees_tenant_business ON hr.employees (tenant_uuid, business_uuid);

-- 2. Rows whose business follows from their natural parent ----------------------------------------
UPDATE purchasing.purchase_orders po SET business_uuid = w.business_uuid
FROM inventory.warehouses w
WHERE po.business_uuid IS NULL AND w.warehouse_uuid = po.warehouse_uuid AND w.tenant_uuid = po.tenant_uuid;

UPDATE purchasing.purchase_returns pr SET business_uuid = po.business_uuid
FROM purchasing.purchase_orders po
WHERE pr.business_uuid IS NULL AND po.po_uuid = pr.po_uuid AND po.tenant_uuid = pr.tenant_uuid;

UPDATE finance.payments p SET business_uuid = po.business_uuid
FROM purchasing.purchase_orders po
WHERE p.business_uuid IS NULL AND p.reference_type = 'purchase_order'
  AND po.po_uuid = p.reference_uuid AND po.tenant_uuid = p.tenant_uuid;

UPDATE sales.returns r SET business_uuid = o.business_uuid
FROM sales.orders o
WHERE r.business_uuid IS NULL AND o.order_uuid = r.order_uuid AND o.tenant_uuid = r.tenant_uuid;

UPDATE warranty.warranties wa SET business_uuid = o.business_uuid
FROM sales.orders o
WHERE wa.business_uuid IS NULL AND o.order_uuid = wa.order_uuid AND o.tenant_uuid = wa.tenant_uuid;

UPDATE finance.expenses e SET business_uuid = w.business_uuid
FROM inventory.warehouses w
WHERE e.business_uuid IS NULL AND w.warehouse_uuid = e.warehouse_uuid AND w.tenant_uuid = e.tenant_uuid;

-- 3. everything else: the tenant's primary business (active first, then primary, then oldest) -----
CREATE OR REPLACE FUNCTION pg_temp.fill_primary_business(tbl text) RETURNS void AS $$
BEGIN
  EXECUTE format(
    'UPDATE %s t SET business_uuid = (
       SELECT b.business_uuid FROM business.businesses b
       WHERE b.tenant_uuid = t.tenant_uuid
       ORDER BY b.is_active DESC, b.is_primary DESC, b.created_at ASC
       LIMIT 1)
     WHERE t.business_uuid IS NULL', tbl);
END $$ LANGUAGE plpgsql;

SELECT pg_temp.fill_primary_business(t) FROM unnest(ARRAY[
  'finance.chart_of_accounts', 'finance.payments', 'finance.expenses', 'finance.expense_categories',
  'finance.payment_methods', 'sales.tenant_customers', 'purchasing.suppliers', 'purchasing.purchase_orders',
  'purchasing.purchase_returns', 'sales.returns', 'warranty.warranties', 'hr.employees'
]) AS t;

-- Ledger rows follow their account, entries follow their ledger rows, claims follow their warranty.
UPDATE finance.general_ledger gl SET business_uuid = a.business_uuid
FROM finance.chart_of_accounts a
WHERE gl.business_uuid IS NULL AND a.account_uuid = gl.account_uuid;

UPDATE finance.journal_entries je SET business_uuid = (
  SELECT gl.business_uuid FROM finance.general_ledger gl
  WHERE gl.entry_uuid = je.entry_uuid AND gl.business_uuid IS NOT NULL
  ORDER BY gl.created_at ASC LIMIT 1)
WHERE je.business_uuid IS NULL;

UPDATE warranty.claims c SET business_uuid = wa.business_uuid
FROM warranty.warranties wa
WHERE c.business_uuid IS NULL AND wa.warranty_uuid = c.warranty_uuid;

SELECT pg_temp.fill_primary_business(t) FROM unnest(ARRAY[
  'finance.general_ledger', 'finance.journal_entries', 'warranty.claims'
]) AS t;

-- 4. Required from now on. A row still without a business belongs to a tenant that has no business at
--    all: stop (the whole migration rolls back) rather than leave books that belong to no business.
CREATE OR REPLACE FUNCTION pg_temp.require_business(tbl text) RETURNS void AS $$
DECLARE missing bigint;
BEGIN
  EXECUTE format('SELECT COUNT(*) FROM %s WHERE business_uuid IS NULL', tbl) INTO missing;
  IF missing > 0 THEN
    RAISE EXCEPTION 'migration 009: % rows of % have no business (their tenant has no business)', missing, tbl;
  END IF;
  EXECUTE format('ALTER TABLE %s ALTER COLUMN business_uuid SET NOT NULL', tbl);
END $$ LANGUAGE plpgsql;

SELECT pg_temp.require_business(t) FROM unnest(ARRAY[
  'finance.chart_of_accounts', 'finance.journal_entries', 'finance.general_ledger', 'finance.payments',
  'finance.expenses', 'finance.expense_categories', 'finance.payment_methods', 'sales.tenant_customers',
  'purchasing.suppliers', 'purchasing.purchase_orders', 'purchasing.purchase_returns', 'sales.returns',
  'warranty.warranties', 'warranty.claims', 'hr.employees'
]) AS t;

-- 5. Unique keys per business: drop the per-tenant key (found by its columns), add the new one once.
CREATE OR REPLACE FUNCTION pg_temp.swap_unique(tbl text, old_cols text[], new_name text, new_cols text) RETURNS void AS $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT con.conname FROM pg_constraint con
    WHERE con.conrelid = tbl::regclass AND con.contype = 'u'
      AND (SELECT array_agg(a.attname::text ORDER BY a.attname::text)
           FROM unnest(con.conkey) AS k(attnum)
           JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = k.attnum)
          = (SELECT array_agg(x ORDER BY x) FROM unnest(old_cols) AS x)
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', tbl, c.conname);
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = tbl::regclass AND conname = new_name) THEN
    EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I UNIQUE (%s)', tbl, new_name, new_cols);
  END IF;
END $$ LANGUAGE plpgsql;

SELECT pg_temp.swap_unique('finance.chart_of_accounts', ARRAY['tenant_uuid', 'account_code'], 'uq_chart_of_accounts_business_code', 'tenant_uuid, business_uuid, account_code');
SELECT pg_temp.swap_unique('finance.journal_entries', ARRAY['tenant_uuid', 'entry_number'], 'uq_journal_entries_business_number', 'tenant_uuid, business_uuid, entry_number');
SELECT pg_temp.swap_unique('finance.payments', ARRAY['tenant_uuid', 'payment_number'], 'uq_payments_business_number', 'tenant_uuid, business_uuid, payment_number');
SELECT pg_temp.swap_unique('finance.expenses', ARRAY['tenant_uuid', 'expense_number'], 'uq_expenses_business_number', 'tenant_uuid, business_uuid, expense_number');
SELECT pg_temp.swap_unique('finance.expense_categories', ARRAY['tenant_uuid', 'name'], 'uq_expense_categories_business_name', 'tenant_uuid, business_uuid, name');
SELECT pg_temp.swap_unique('finance.payment_methods', ARRAY['tenant_uuid', 'name'], 'uq_payment_methods_business_name', 'tenant_uuid, business_uuid, name');
SELECT pg_temp.swap_unique('purchasing.suppliers', ARRAY['tenant_uuid', 'phone'], 'uq_suppliers_business_phone', 'tenant_uuid, business_uuid, phone');
SELECT pg_temp.swap_unique('purchasing.purchase_orders', ARRAY['tenant_uuid', 'po_number'], 'uq_purchase_orders_business_number', 'tenant_uuid, business_uuid, po_number');
SELECT pg_temp.swap_unique('purchasing.purchase_returns', ARRAY['tenant_uuid', 'return_number'], 'uq_purchase_returns_business_number', 'tenant_uuid, business_uuid, return_number');
SELECT pg_temp.swap_unique('sales.returns', ARRAY['tenant_uuid', 'return_number'], 'uq_sales_returns_business_number', 'tenant_uuid, business_uuid, return_number');
SELECT pg_temp.swap_unique('warranty.warranties', ARRAY['tenant_uuid', 'warranty_number'], 'uq_warranties_business_number', 'tenant_uuid, business_uuid, warranty_number');
SELECT pg_temp.swap_unique('warranty.claims', ARRAY['tenant_uuid', 'claim_number'], 'uq_claims_business_number', 'tenant_uuid, business_uuid, claim_number');
SELECT pg_temp.swap_unique('hr.employees', ARRAY['tenant_uuid', 'employee_code'], 'uq_employees_business_code', 'tenant_uuid, business_uuid, employee_code');

-- The customer link: one row per customer per business (was per tenant).
DO $$
DECLARE pk text;
BEGIN
  SELECT conname INTO pk FROM pg_constraint
  WHERE conrelid = 'sales.tenant_customers'::regclass AND contype = 'p';
  IF pk IS NOT NULL AND pk <> 'pk_tenant_customers_business' THEN
    EXECUTE format('ALTER TABLE sales.tenant_customers DROP CONSTRAINT %I', pk);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'sales.tenant_customers'::regclass AND conname = 'pk_tenant_customers_business') THEN
    ALTER TABLE sales.tenant_customers
      ADD CONSTRAINT pk_tenant_customers_business PRIMARY KEY (tenant_uuid, business_uuid, user_uuid);
  END IF;
END $$;

-- 6. Branches ---------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS business.branches (
  id BIGSERIAL,
  branch_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_uuid UUID NOT NULL,
  business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  code VARCHAR(50) NOT NULL,
  address TEXT,
  phone VARCHAR(30),
  is_main BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (business_uuid, code)
);
CREATE INDEX IF NOT EXISTS idx_branches_tenant_business ON business.branches (tenant_uuid, business_uuid);
CREATE UNIQUE INDEX IF NOT EXISTS uq_branches_one_main ON business.branches (business_uuid) WHERE is_main;

INSERT INTO business.branches (tenant_uuid, business_uuid, name, code, is_main)
SELECT b.tenant_uuid, b.business_uuid, 'প্রধান শাখা', 'MAIN', true
FROM business.businesses b
WHERE NOT EXISTS (SELECT 1 FROM business.branches br WHERE br.business_uuid = b.business_uuid AND br.is_main);

-- Every business created from now on gets its main branch in the same transaction.
CREATE OR REPLACE FUNCTION business.ensure_main_branch() RETURNS trigger AS $$
BEGIN
  INSERT INTO business.branches (tenant_uuid, business_uuid, name, code, is_main)
  SELECT NEW.tenant_uuid, NEW.business_uuid, 'প্রধান শাখা', 'MAIN', true
  WHERE NOT EXISTS (SELECT 1 FROM business.branches br WHERE br.business_uuid = NEW.business_uuid AND br.is_main);
  RETURN NEW;
END $$ LANGUAGE plpgsql;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_businesses_main_branch') THEN
    CREATE TRIGGER trg_businesses_main_branch
      AFTER INSERT ON business.businesses
      FOR EACH ROW EXECUTE FUNCTION business.ensure_main_branch();
  END IF;
END $$;

-- Warehouses, sales and POS sessions point at a branch (optional; warehouses start on the main one).
ALTER TABLE inventory.warehouses ADD COLUMN IF NOT EXISTS branch_uuid UUID;
ALTER TABLE sales.orders ADD COLUMN IF NOT EXISTS branch_uuid UUID;
ALTER TABLE sales.pos_sessions ADD COLUMN IF NOT EXISTS branch_uuid UUID;
CREATE INDEX IF NOT EXISTS idx_orders_branch ON sales.orders (branch_uuid);

UPDATE inventory.warehouses w SET branch_uuid = br.branch_uuid
FROM business.branches br
WHERE w.branch_uuid IS NULL AND br.business_uuid = w.business_uuid AND br.is_main;
