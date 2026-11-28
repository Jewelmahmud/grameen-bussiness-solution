-- Migration 024: Phase 7 Pack 3 - restaurant_kitchen (tables, KOT, recipes, food cost, wastage)
-- Additive and idempotent. Safe to re-run.

CREATE SCHEMA IF NOT EXISTS restaurant;

CREATE TABLE IF NOT EXISTS restaurant.tables (
    table_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    table_number VARCHAR(40) NOT NULL,
    name VARCHAR(100),
    capacity INTEGER NOT NULL DEFAULT 4 CHECK (capacity > 0),
    area VARCHAR(80) DEFAULT 'Main Hall',
    status VARCHAR(20) NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'occupied', 'reserved', 'cleaning')),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_uuid, business_uuid, table_number)
);

CREATE TABLE IF NOT EXISTS restaurant.kitchen_tickets (
    kot_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    kot_number VARCHAR(50) NOT NULL,
    table_uuid UUID REFERENCES restaurant.tables(table_uuid) ON DELETE SET NULL,
    order_type VARCHAR(20) NOT NULL DEFAULT 'dine_in' CHECK (order_type IN ('dine_in', 'takeaway', 'delivery')),
    guest_count INTEGER DEFAULT 1,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'preparing', 'ready', 'served', 'cancelled')),
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    total_amount NUMERIC(15, 2) NOT NULL DEFAULT 0,
    stock_deducted BOOLEAN NOT NULL DEFAULT false,
    notes TEXT,
    created_by_uuid UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_uuid, business_uuid, kot_number)
);

CREATE INDEX IF NOT EXISTS idx_restaurant_kot_scope
    ON restaurant.kitchen_tickets (tenant_uuid, business_uuid, status, created_at DESC);

CREATE TABLE IF NOT EXISTS restaurant.recipes (
    recipe_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    menu_product_uuid UUID NOT NULL REFERENCES catalog.products(product_uuid) ON DELETE CASCADE,
    yield_qty NUMERIC(10, 3) NOT NULL DEFAULT 1 CHECK (yield_qty > 0),
    ingredients JSONB NOT NULL DEFAULT '[]'::jsonb,
    total_food_cost NUMERIC(15, 2) NOT NULL DEFAULT 0,
    selling_price NUMERIC(15, 2) NOT NULL DEFAULT 0,
    food_cost_pct NUMERIC(6, 2) NOT NULL DEFAULT 0,
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_uuid, business_uuid, menu_product_uuid)
);

CREATE TABLE IF NOT EXISTS restaurant.wastage_logs (
    wastage_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    product_uuid UUID NOT NULL REFERENCES catalog.products(product_uuid) ON DELETE RESTRICT,
    warehouse_uuid UUID REFERENCES inventory.warehouses(warehouse_uuid) ON DELETE SET NULL,
    quantity NUMERIC(12, 3) NOT NULL CHECK (quantity > 0),
    unit_cost NUMERIC(15, 2) NOT NULL DEFAULT 0,
    total_cost NUMERIC(15, 2) NOT NULL DEFAULT 0,
    reason VARCHAR(255) NOT NULL,
    wastage_date DATE NOT NULL DEFAULT CURRENT_DATE,
    created_by_uuid UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_restaurant_wastage_scope
    ON restaurant.wastage_logs (tenant_uuid, business_uuid, wastage_date DESC);

UPDATE core.subscription_plans
SET features = features || '["restaurant"]'::jsonb
WHERE code IN ('dokandar', 'byabshayi', 'enterprise')
  AND NOT (features ? 'restaurant');
