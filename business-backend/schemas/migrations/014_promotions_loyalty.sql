-- 014: Promotions, Coupons, Vouchers & Customer Loyalty Pack (Phase 7)
-- Additive and idempotent. Safe to run repeatedly.

CREATE TABLE IF NOT EXISTS sales.promotions (
    promotion_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    code VARCHAR(50) NOT NULL,
    name VARCHAR(150) NOT NULL,
    promo_type VARCHAR(20) NOT NULL DEFAULT 'percentage',
    discount_value NUMERIC(12,2) NOT NULL DEFAULT 0,
    min_order_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
    max_discount_amount NUMERIC(12,2),
    usage_limit INTEGER,
    usage_count INTEGER NOT NULL DEFAULT 0,
    valid_from DATE,
    valid_until DATE,
    is_active BOOLEAN NOT NULL DEFAULT true,
    notes TEXT,
    created_by_uuid UUID,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_uuid, business_uuid, code)
);

CREATE INDEX IF NOT EXISTS idx_promotions_scope
    ON sales.promotions (tenant_uuid, business_uuid, is_active);

CREATE TABLE IF NOT EXISTS sales.loyalty_settings (
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    is_enabled BOOLEAN NOT NULL DEFAULT false,
    points_per_amount NUMERIC(12,2) NOT NULL DEFAULT 100,
    point_value_bdt NUMERIC(12,2) NOT NULL DEFAULT 1,
    min_redeem_points INTEGER NOT NULL DEFAULT 50,
    max_redeem_pct NUMERIC(5,2) NOT NULL DEFAULT 50,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_uuid, business_uuid)
);

CREATE TABLE IF NOT EXISTS sales.loyalty_transactions (
    tx_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    customer_uuid UUID NOT NULL,
    order_uuid UUID,
    tx_type VARCHAR(20) NOT NULL,
    points INTEGER NOT NULL,
    balance_after INTEGER NOT NULL,
    notes TEXT,
    created_by_uuid UUID,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_loyalty_tx_customer
    ON sales.loyalty_transactions (tenant_uuid, business_uuid, customer_uuid, created_at DESC);

-- Mark promotions_loyalty pack built and enable 'promotions' feature on paid ERP plans
UPDATE core.capability_packs
SET build_status = 'built',
    build_state = 'built',
    feature_keys = ARRAY['promotions']::text[]
WHERE id = 'promotions_loyalty';

UPDATE core.subscription_plans
SET features = features || '["promotions"]'::jsonb
WHERE code IN ('dokandar', 'byabshayi', 'enterprise')
  AND NOT (features ? 'promotions');
