-- 032: per business document settings, weekly off days and holidays
-- (design business-frontend/docs/superpowers/specs/2026-11-28-phase5-completion-design.md S5).
-- Additive and idempotent. A business with no row behaves as before.

CREATE TABLE IF NOT EXISTS core.business_settings (
    business_uuid UUID PRIMARY KEY REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    number_prefix VARCHAR(8),
    invoice_header TEXT,
    invoice_footer TEXT,
    invoice_terms TEXT,
    weekly_off_days SMALLINT[] NOT NULL DEFAULT '{}',
    updated_by_uuid UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS hr.holidays (
    holiday_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    holiday_date DATE NOT NULL,
    name VARCHAR(150) NOT NULL,
    created_by_uuid UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (business_uuid, holiday_date)
);

COMMENT ON TABLE core.business_settings IS 'Per business: invoice number prefix, invoice texts and weekly off days (0 = Sunday).';
