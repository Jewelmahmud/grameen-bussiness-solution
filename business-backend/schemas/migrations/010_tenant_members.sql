-- 010: local staff roles (industry-platform-plan.md Phase 2). Additive and idempotent.
-- The owner is core.tenants.user_id (GiLab role grameen_business_tenant). Everyone else who works in
-- a tenant is a row here: GiLab holds the account (plain role saas_user), we hold the role and scope.

CREATE TABLE IF NOT EXISTS core.tenant_members (
    member_uuid    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid    UUID NOT NULL REFERENCES core.tenants(tenant_uuid),
    user_uuid      UUID NOT NULL,
    role           VARCHAR(20) NOT NULL CHECK (role IN ('manager', 'accountant', 'cashier', 'staff')),
    business_uuid  UUID REFERENCES business.businesses(business_uuid), -- NULL = every business of the tenant
    branch_uuid    UUID,                                               -- stored now, enforced later
    warehouse_uuid UUID,                                               -- stored now, enforced later
    status         VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'removed')),
    designation    VARCHAR(100),
    phone          VARCHAR(30),
    added_by_uuid  UUID,
    created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_uuid, user_uuid)
);

CREATE INDEX IF NOT EXISTS idx_tenant_members_user
    ON core.tenant_members (user_uuid);
CREATE INDEX IF NOT EXISTS idx_tenant_members_tenant
    ON core.tenant_members (tenant_uuid, status);

-- Audit log v1: who did what to which record (staff changes now; money and stock added per module).
CREATE TABLE IF NOT EXISTS core.audit_log (
    audit_uuid   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid  UUID NOT NULL,
    business_uuid UUID,
    actor_uuid   UUID,
    action       VARCHAR(60) NOT NULL,
    entity_type  VARCHAR(60),
    entity_uuid  UUID,
    details      JSONB,
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_audit_log_tenant
    ON core.audit_log (tenant_uuid, created_at DESC);
