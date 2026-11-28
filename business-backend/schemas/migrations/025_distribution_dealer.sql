-- Migration 025: Phase 7 Pack 4 - distribution_dealer (territories, reps/targets, dealers, orders, collections)
-- Additive and idempotent. Safe to re-run.

CREATE SCHEMA IF NOT EXISTS distribution;

CREATE TABLE IF NOT EXISTS distribution.territories (
    territory_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    code VARCHAR(40) NOT NULL,
    name VARCHAR(150) NOT NULL,
    region VARCHAR(100),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_uuid, business_uuid, code)
);

CREATE TABLE IF NOT EXISTS distribution.sales_reps (
    rep_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    territory_uuid UUID REFERENCES distribution.territories(territory_uuid) ON DELETE SET NULL,
    name VARCHAR(150) NOT NULL,
    phone VARCHAR(30) NOT NULL,
    monthly_target NUMERIC(15, 2) NOT NULL DEFAULT 0,
    commission_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_uuid, business_uuid, phone)
);

CREATE TABLE IF NOT EXISTS distribution.dealers (
    dealer_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    territory_uuid UUID REFERENCES distribution.territories(territory_uuid) ON DELETE SET NULL,
    rep_uuid UUID REFERENCES distribution.sales_reps(rep_uuid) ON DELETE SET NULL,
    dealer_code VARCHAR(40) NOT NULL,
    name VARCHAR(150) NOT NULL,
    phone VARCHAR(30) NOT NULL,
    address TEXT,
    credit_limit NUMERIC(15, 2) NOT NULL DEFAULT 0,
    current_due NUMERIC(15, 2) NOT NULL DEFAULT 0,
    commission_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_uuid, business_uuid, dealer_code)
);

CREATE TABLE IF NOT EXISTS distribution.dealer_orders (
    order_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    order_number VARCHAR(50) NOT NULL,
    dealer_uuid UUID NOT NULL REFERENCES distribution.dealers(dealer_uuid) ON DELETE RESTRICT,
    rep_uuid UUID REFERENCES distribution.sales_reps(rep_uuid) ON DELETE SET NULL,
    order_date DATE NOT NULL DEFAULT CURRENT_DATE,
    subtotal NUMERIC(15, 2) NOT NULL CHECK (subtotal > 0),
    commission_amount NUMERIC(15, 2) NOT NULL DEFAULT 0,
    net_amount NUMERIC(15, 2) NOT NULL CHECK (net_amount >= 0),
    paid_amount NUMERIC(15, 2) NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'dispatched', 'delivered', 'cancelled')),
    notes TEXT,
    created_by_uuid UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_uuid, business_uuid, order_number)
);

CREATE TABLE IF NOT EXISTS distribution.dealer_collections (
    collection_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    receipt_number VARCHAR(50) NOT NULL,
    dealer_uuid UUID NOT NULL REFERENCES distribution.dealers(dealer_uuid) ON DELETE RESTRICT,
    rep_uuid UUID REFERENCES distribution.sales_reps(rep_uuid) ON DELETE SET NULL,
    collection_date DATE NOT NULL DEFAULT CURRENT_DATE,
    amount NUMERIC(15, 2) NOT NULL CHECK (amount > 0),
    method VARCHAR(30) NOT NULL DEFAULT 'cash',
    reference VARCHAR(100),
    notes TEXT,
    created_by_uuid UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_uuid, business_uuid, receipt_number)
);

UPDATE core.subscription_plans
SET features = features || '["distribution"]'::jsonb
WHERE code IN ('byabshayi', 'enterprise')
  AND NOT (features ? 'distribution');
