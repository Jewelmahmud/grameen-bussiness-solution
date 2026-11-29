-- 039: Daraz marketplace integration, phase 1 foundation
-- (design business-frontend/docs/superpowers/specs/2026-11-29-daraz-integration-design.md).
-- Seller connections, sign-in states, background jobs, API call log, and the 'daraz' plan feature.
-- Additive and safe to run twice.

CREATE SCHEMA IF NOT EXISTS daraz;

-- One Daraz seller account per business, and one business per seller account.
CREATE TABLE IF NOT EXISTS daraz.connections (
    connection_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL UNIQUE REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    seller_id VARCHAR(40) NOT NULL,
    seller_name TEXT,
    short_code TEXT,
    access_token_enc TEXT NOT NULL,
    refresh_token_enc TEXT NOT NULL,
    access_expires_at TIMESTAMPTZ NOT NULL,
    refresh_expires_at TIMESTAMPTZ,
    warehouse_uuid UUID,
    stock_buffer INT NOT NULL DEFAULT 0 CHECK (stock_buffer >= 0),
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'needs_reconnect')),
    last_error TEXT,
    terms_version VARCHAR(20) NOT NULL,
    terms_accepted_by UUID NOT NULL,
    terms_accepted_at TIMESTAMPTZ NOT NULL,
    connected_by_uuid UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_daraz_connections_seller
    ON daraz.connections (seller_id);

-- Pending Daraz sign-ins. Only the hash of the state value is stored.
CREATE TABLE IF NOT EXISTS daraz.oauth_states (
    state_hash CHAR(64) PRIMARY KEY,
    tenant_uuid UUID NOT NULL,
    business_uuid UUID NOT NULL,
    user_uuid UUID NOT NULL,
    terms_version VARCHAR(20) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS daraz.jobs (
    id BIGSERIAL PRIMARY KEY,
    kind VARCHAR(60) NOT NULL,
    business_uuid UUID,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    dedupe_key VARCHAR(200),
    status VARCHAR(10) NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed')),
    run_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    attempts INT NOT NULL DEFAULT 0,
    max_attempts INT NOT NULL DEFAULT 5,
    locked_at TIMESTAMPTZ,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- At most one waiting or running job per dedupe key; finished jobs do not block a new one.
CREATE UNIQUE INDEX IF NOT EXISTS ux_daraz_jobs_dedupe
    ON daraz.jobs (dedupe_key) WHERE status IN ('queued', 'running');

CREATE INDEX IF NOT EXISTS idx_daraz_jobs_status_run_at
    ON daraz.jobs (status, run_at);

-- Daraz API calls, for support. Holds no tokens and no personal data.
CREATE TABLE IF NOT EXISTS daraz.api_log (
    id BIGSERIAL PRIMARY KEY,
    business_uuid UUID,
    path VARCHAR(120),
    http_status INT,
    code VARCHAR(80),
    error_type VARCHAR(20),
    request_id VARCHAR(80),
    duration_ms INT,
    message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_daraz_api_log_created_at
    ON daraz.api_log (created_at);

UPDATE core.subscription_plans
SET features = features || '["daraz"]'::jsonb
WHERE code IN ('dokandar', 'byabshayi', 'enterprise')
  AND NOT (features ? 'daraz');
