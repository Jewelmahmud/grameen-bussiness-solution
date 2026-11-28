-- Migration 028: Phase 7 Pack 7 - online_marketplace_channel (F-commerce orders, COD & courier dispatch)
-- Additive and idempotent. Safe to re-run.

CREATE SCHEMA IF NOT EXISTS channel;

CREATE TABLE IF NOT EXISTS channel.fcommerce_orders (
    order_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    order_number VARCHAR(50) NOT NULL,
    channel VARCHAR(30) NOT NULL DEFAULT 'facebook' CHECK (channel IN ('facebook', 'whatsapp', 'instagram', 'website', 'phone')),
    customer_name VARCHAR(150) NOT NULL,
    customer_phone VARCHAR(30) NOT NULL,
    delivery_address TEXT NOT NULL,
    district VARCHAR(80),
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    subtotal NUMERIC(15, 2) NOT NULL CHECK (subtotal > 0),
    delivery_charge NUMERIC(15, 2) NOT NULL DEFAULT 0,
    advance_paid NUMERIC(15, 2) NOT NULL DEFAULT 0,
    cod_amount NUMERIC(15, 2) NOT NULL DEFAULT 0,
    courier_name VARCHAR(50),
    tracking_code VARCHAR(100),
    status VARCHAR(30) NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'confirmed', 'packed', 'shipped', 'delivered', 'returned', 'cancelled')),
    order_date DATE NOT NULL DEFAULT CURRENT_DATE,
    notes TEXT,
    created_by_uuid UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_uuid, business_uuid, order_number)
);

CREATE INDEX IF NOT EXISTS idx_fcommerce_orders_scope
    ON channel.fcommerce_orders (tenant_uuid, business_uuid, status, order_date DESC);
