-- Migration 026: Phase 7 Pack 5 - precious_metals (gold/silver rates, karat pricing, making charge, old-gold exchange)
-- Additive and idempotent. Safe to re-run.

CREATE SCHEMA IF NOT EXISTS jewellery;

CREATE TABLE IF NOT EXISTS jewellery.metal_rates (
    rate_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    metal_type VARCHAR(20) NOT NULL DEFAULT 'gold' CHECK (metal_type IN ('gold', 'silver', 'platinum')),
    karat VARCHAR(30) NOT NULL,
    rate_date DATE NOT NULL DEFAULT CURRENT_DATE,
    rate_per_gram NUMERIC(15, 2) NOT NULL CHECK (rate_per_gram > 0),
    rate_per_bhori NUMERIC(15, 2) NOT NULL CHECK (rate_per_bhori > 0),
    created_by_uuid UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_uuid, business_uuid, metal_type, karat, rate_date)
);

CREATE TABLE IF NOT EXISTS jewellery.transactions (
    tx_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    tx_number VARCHAR(50) NOT NULL,
    tx_type VARCHAR(30) NOT NULL DEFAULT 'sale' CHECK (tx_type IN ('sale', 'old_gold_exchange', 'custom_order')),
    customer_name VARCHAR(150) NOT NULL,
    customer_phone VARCHAR(30),
    metal_type VARCHAR(20) NOT NULL DEFAULT 'gold',
    karat VARCHAR(30) NOT NULL DEFAULT '22K',
    gross_weight_gram NUMERIC(12, 3) NOT NULL CHECK (gross_weight_gram > 0),
    stone_weight_gram NUMERIC(12, 3) NOT NULL DEFAULT 0,
    net_weight_gram NUMERIC(12, 3) NOT NULL CHECK (net_weight_gram >= 0),
    rate_per_gram NUMERIC(15, 2) NOT NULL CHECK (rate_per_gram > 0),
    metal_value NUMERIC(15, 2) NOT NULL DEFAULT 0,
    making_charge NUMERIC(15, 2) NOT NULL DEFAULT 0,
    stone_charge NUMERIC(15, 2) NOT NULL DEFAULT 0,
    vat_amount NUMERIC(15, 2) NOT NULL DEFAULT 0,
    old_gold_credit NUMERIC(15, 2) NOT NULL DEFAULT 0,
    net_payable NUMERIC(15, 2) NOT NULL DEFAULT 0,
    tx_date DATE NOT NULL DEFAULT CURRENT_DATE,
    notes TEXT,
    created_by_uuid UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_uuid, business_uuid, tx_number)
);

CREATE INDEX IF NOT EXISTS idx_jewellery_tx_scope
    ON jewellery.transactions (tenant_uuid, business_uuid, tx_date DESC);

UPDATE core.subscription_plans
SET features = features || '["precious_metals"]'::jsonb
WHERE code IN ('dokandar', 'byabshayi', 'enterprise')
  AND NOT (features ? 'precious_metals');
