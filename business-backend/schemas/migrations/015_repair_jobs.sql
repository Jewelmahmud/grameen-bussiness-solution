-- 015: Warranty & Repair Job Cards Pack (Phase 7)
-- Additive and idempotent. Safe to run repeatedly.

CREATE TABLE IF NOT EXISTS warranty.repair_jobs (
    job_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    job_number VARCHAR(50) NOT NULL,
    warranty_uuid UUID REFERENCES warranty.warranties(warranty_uuid) ON DELETE SET NULL,
    customer_uuid UUID,
    customer_name VARCHAR(200) NOT NULL,
    customer_phone VARCHAR(40) NOT NULL,
    device_name VARCHAR(200) NOT NULL,
    device_model VARCHAR(150),
    serial_or_imei VARCHAR(100),
    problem_description TEXT NOT NULL,
    diagnosis TEXT,
    technician_name VARCHAR(150),
    estimated_cost NUMERIC(12,2) NOT NULL DEFAULT 0,
    parts_cost NUMERIC(12,2) NOT NULL DEFAULT 0,
    labor_cost NUMERIC(12,2) NOT NULL DEFAULT 0,
    total_cost NUMERIC(12,2) NOT NULL DEFAULT 0,
    advance_paid NUMERIC(12,2) NOT NULL DEFAULT 0,
    status VARCHAR(30) NOT NULL DEFAULT 'received',
    received_date DATE NOT NULL DEFAULT CURRENT_DATE,
    promised_date DATE,
    delivered_date DATE,
    notes TEXT,
    created_by_uuid UUID,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_uuid, business_uuid, job_number)
);

CREATE INDEX IF NOT EXISTS idx_repair_jobs_scope
    ON warranty.repair_jobs (tenant_uuid, business_uuid, status, received_date DESC);

UPDATE core.capability_packs
SET build_status = 'built',
    build_state = 'built'
WHERE id = 'warranty_repair_jobs';
