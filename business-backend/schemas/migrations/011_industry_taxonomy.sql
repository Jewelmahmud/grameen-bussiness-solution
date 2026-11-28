-- 011: industry taxonomy, capability packs and size tiers (industry-platform-plan.md Phase 3, ADR-010/011/013).
-- Additive and idempotent: creates tables and one column, never drops, deletes or updates anything.
-- The rows come from bangladesh_erp_industry_taxonomy.json through src/taxonomy/seedTaxonomy.js
-- (npm run db:seed:taxonomy, also run by npm run db:migrate). Until that has run the tables are empty
-- and every business behaves exactly as before.

-- Level 1 and 2 of the taxonomy.
CREATE TABLE IF NOT EXISTS core.industry_groups (
    id         TEXT PRIMARY KEY,
    code       VARCHAR(20) NOT NULL,
    name       TEXT NOT NULL,
    status     VARCHAR(20) NOT NULL DEFAULT 'active',
    sort_order INT NOT NULL DEFAULT 0
);

-- Capability packs: ids are the registry ids in code (src/plans/packs.js). feature_keys = plan feature keys the pack adds.
CREATE TABLE IF NOT EXISTS core.capability_packs (
    id            TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    build_status  TEXT NOT NULL DEFAULT 'not built',
    build_state   VARCHAR(20) NOT NULL DEFAULT 'not_built' CHECK (build_state IN ('built', 'partial', 'not_built', 'unknown')),
    feature_keys  TEXT[] NOT NULL DEFAULT '{}',
    typical_users TEXT[] NOT NULL DEFAULT '{}'
);

-- status: available = runs on what is built; planned = open at sign-up, unbuilt packs show "coming soon"; future = hidden at sign-up.
CREATE TABLE IF NOT EXISTS core.sub_industries (
    id            TEXT PRIMARY KEY,
    group_id      TEXT NOT NULL REFERENCES core.industry_groups(id),
    name          TEXT NOT NULL,
    status        VARCHAR(20) NOT NULL CHECK (status IN ('available', 'planned', 'future')),
    default_packs TEXT[] NOT NULL DEFAULT '{}',
    sort_order    INT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_sub_industries_group ON core.sub_industries (group_id);

-- The new business type list (taxonomy level 3). The old list stays in business.business_types (ids kept).
CREATE TABLE IF NOT EXISTS core.business_types (
    business_type_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code               TEXT NOT NULL UNIQUE,
    name               TEXT NOT NULL UNIQUE,
    name_bn            TEXT,
    sub_industry_id    TEXT NOT NULL REFERENCES core.sub_industries(id),
    is_active          BOOLEAN NOT NULL DEFAULT true,
    created_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_core_business_types_sub ON core.business_types (sub_industry_id);

-- Extra packs of one business type (taxonomy business_type_overrides, e.g. supermarkets).
CREATE TABLE IF NOT EXISTS core.business_type_packs (
    business_type_uuid UUID NOT NULL REFERENCES core.business_types(business_type_uuid),
    pack_id            TEXT NOT NULL REFERENCES core.capability_packs(id),
    PRIMARY KEY (business_type_uuid, pack_id)
);

-- One row per old business.business_types row (matched by English name): which sub-industry it belongs to
-- and, when it corresponds to one, the new business type. confidence: exact | close | uncertain | fallback.
CREATE TABLE IF NOT EXISTS core.legacy_business_type_map (
    legacy_business_type_uuid UUID PRIMARY KEY,
    legacy_name               TEXT NOT NULL,
    sub_industry_id           TEXT NOT NULL REFERENCES core.sub_industries(id),
    business_type_uuid        UUID REFERENCES core.business_types(business_type_uuid),
    confidence                VARCHAR(20) NOT NULL CHECK (confidence IN ('exact', 'close', 'uncertain', 'fallback')),
    note                      TEXT
);
CREATE INDEX IF NOT EXISTS idx_legacy_map_sub ON core.legacy_business_type_map (sub_industry_id);

-- Optional price of one pack on one tier (owner question: price per pack). Empty until the owner decides.
CREATE TABLE IF NOT EXISTS core.plan_pack_prices (
    plan_code VARCHAR(50) NOT NULL REFERENCES core.subscription_plans(code),
    pack_id   TEXT NOT NULL REFERENCES core.capability_packs(id),
    monthly   DECIMAL(15,2) NOT NULL DEFAULT 0,
    annual    DECIMAL(15,2),
    PRIMARY KEY (plan_code, pack_id)
);

-- plan = the business gets every feature of the tenant's plan (what every existing business has today);
-- packs = tier limited to core + the packs of its sub-industry and business type (set for new businesses).
ALTER TABLE business.businesses
    ADD COLUMN IF NOT EXISTS feature_mode VARCHAR(10) NOT NULL DEFAULT 'plan' CHECK (feature_mode IN ('plan', 'packs'));
