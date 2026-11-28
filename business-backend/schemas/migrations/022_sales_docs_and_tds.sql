-- Migration 022: Sales documents (salesperson, partial delivery challans) and Bangladesh TDS (withholding tax)
-- Additive and idempotent. Safe to re-run.

ALTER TABLE sales.orders
    ADD COLUMN IF NOT EXISTS salesperson_uuid UUID,
    ADD COLUMN IF NOT EXISTS salesperson_name VARCHAR(150);

CREATE TABLE IF NOT EXISTS sales.delivery_challans (
    challan_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    order_uuid UUID NOT NULL REFERENCES sales.orders(order_uuid) ON DELETE CASCADE,
    challan_number VARCHAR(50) NOT NULL,
    delivery_date DATE NOT NULL DEFAULT CURRENT_DATE,
    driver_name VARCHAR(150),
    vehicle_number VARCHAR(80),
    delivery_address TEXT,
    notes TEXT,
    created_by_uuid UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_uuid, business_uuid, challan_number)
);

CREATE INDEX IF NOT EXISTS idx_delivery_challans_order
    ON sales.delivery_challans (tenant_uuid, business_uuid, order_uuid);

CREATE TABLE IF NOT EXISTS sales.delivery_challan_items (
    item_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    challan_uuid UUID NOT NULL REFERENCES sales.delivery_challans(challan_uuid) ON DELETE CASCADE,
    product_uuid UUID NOT NULL REFERENCES catalog.products(product_uuid) ON DELETE RESTRICT,
    product_name VARCHAR(255) NOT NULL,
    quantity NUMERIC(12, 3) NOT NULL CHECK (quantity > 0)
);

CREATE TABLE IF NOT EXISTS finance.tds_deductions (
    tds_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    certificate_number VARCHAR(60) NOT NULL,
    deduction_date DATE NOT NULL DEFAULT CURRENT_DATE,
    section_code VARCHAR(40) NOT NULL DEFAULT 'SEC_52',
    party_type VARCHAR(20) NOT NULL DEFAULT 'supplier' CHECK (party_type IN ('supplier', 'customer', 'other')),
    party_name VARCHAR(150) NOT NULL,
    party_tin VARCHAR(50),
    base_amount NUMERIC(15, 2) NOT NULL CHECK (base_amount > 0),
    tds_rate NUMERIC(5, 2) NOT NULL CHECK (tds_rate >= 0 AND tds_rate <= 100),
    tds_amount NUMERIC(15, 2) NOT NULL CHECK (tds_amount >= 0),
    reference_number VARCHAR(80),
    challan_number VARCHAR(80),
    status VARCHAR(20) NOT NULL DEFAULT 'deducted' CHECK (status IN ('deducted', 'deposited')),
    deposited_date DATE,
    notes TEXT,
    created_by_uuid UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_uuid, business_uuid, certificate_number)
);

CREATE INDEX IF NOT EXISTS idx_tds_deductions_scope
    ON finance.tds_deductions (tenant_uuid, business_uuid, deduction_date DESC);
