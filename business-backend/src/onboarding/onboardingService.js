const pool = require('../config/database');
const SecurityUtils = require('../utils/security');
const { todayInDhaka } = require('../warranty/warrantyRules');
const { modulesFor } = require('../modules/businessProfiles');
const BusinessIndustryModel = require('../models/BusinessIndustryModel');
const { MODULE_ID_TO_CODE } = require('../modules/moduleCodes');

/**
 * Vendor onboarding (docs/onboarding-design.md): one setup submit creates, in ONE transaction,
 * the tenant (plan vendor_free, picked plan remembered), the business, a main warehouse and
 * all active modules. Safe to retry: whatever already exists is reused, never duplicated.
 */
const httpError = (statusCode, message) => Object.assign(new Error(message), { statusCode });

const START_PLAN = 'vendor_free';

const str = (v, max) => {
  if (v === undefined || v === null) return null;
  const s = SecurityUtils.sanitizeString(String(v), { maxLength: max }).trim();
  return s || null;
};
const int = (v) => (v === undefined || v === null || v === '' ? null : (Number.isInteger(Number(v)) ? Number(v) : null));
const time = (v) => (typeof v === 'string' && /^\d{2}:\d{2}(:\d{2})?$/.test(v) ? v : null);
const bool = (v, d) => (v === undefined || v === null ? d : Boolean(v));

/** Check and clean what the setup page sends. Throws 400 with a readable message. */
function cleanInput(input = {}) {
  const typeUuid = input.business_type_uuid;
  if (!typeUuid || !SecurityUtils.isValidUUID(String(typeUuid))) throw httpError(400, 'Choose a business type');
  const name = str(input.business_name, 255);
  if (!name) throw httpError(400, 'Business name is required');
  const nameEn = str(input.business_name_en ?? input.name, 255);
  if (!nameEn) throw httpError(400, 'English name of the business is required');
  const phone = str(input.phone, 20);
  if (!phone) throw httpError(400, 'Mobile phone is required');

  const code = (str(input.code, 50) || nameEn.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10) || 'BIZ').toUpperCase();
  const plan = str(input.requested_plan_code, 50);

  return {
    business_type_uuid: typeUuid,
    business_name: name,
    business_name_en: nameEn,
    code,
    phone,
    email: str(input.email, 255),
    address: str(input.address, 1000),
    country_code: (str(input.country_code, 2) || 'BD').toUpperCase(),
    locations: [1, 2, 3, 4, 5, 6, 7].map((n) => int(input[`location_level_${n}_id`])),
    location_rank: int(input.location_rank),
    postal_code: str(input.postal_code, 20),
    tin_number: str(input.tin_number, 50),
    trade_license: str(input.trade_license, 100),
    opening_time: time(input.opening_time),
    closing_time: time(input.closing_time),
    is_personal_website_enabled: bool(input.is_personal_website_enabled, false),
    is_marketplace_enabled: bool(input.is_marketplace_enabled, true),
    requested_plan_code: plan,
  };
}

async function ensureUserCached(client, userId, companyId, data, profile) {
  const found = await client.query('SELECT user_uuid FROM core.user_cache WHERE user_uuid = $1', [userId]);
  if (found.rows[0]) return;
  const email = str(profile?.email, 255) || data.email;
  if (!email) throw httpError(400, 'Email is required');
  await client.query(
    `INSERT INTO core.user_cache (user_uuid, email, first_name, last_name, phone, company_id)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (user_uuid) DO NOTHING`,
    [userId, email, str(profile?.firstName, 255), str(profile?.lastName, 255), data.phone, companyId],
  );
}

async function findOrCreateTenant(client, userId, companyId, data, today) {
  const existing = await client.query(
    'SELECT tenant_uuid, plan_code FROM core.tenants WHERE user_id = $1 LIMIT 1 FOR UPDATE',
    [userId],
  );
  if (existing.rows[0]) return { tenant: existing.rows[0], created: false };
  const inserted = await client.query(
    `INSERT INTO core.tenants (company_id, user_id, phone, email, subscription_start_date, plan_code, requested_plan_code)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING tenant_uuid, plan_code`,
    [companyId, userId, data.phone, data.email, today, START_PLAN, data.requested_plan_code],
  );
  return { tenant: inserted.rows[0], created: true };
}

async function findOrCreateBusiness(client, tenantUuid, companyId, data) {
  const existing = await client.query(
    `SELECT business_uuid, business_type_uuid FROM business.businesses
     WHERE tenant_uuid = $1 ORDER BY is_primary DESC, created_at ASC LIMIT 1`,
    [tenantUuid],
  );
  if (existing.rows[0]) return { business: existing.rows[0], created: false };
  const inserted = await client.query(
    `INSERT INTO business.businesses (
       tenant_uuid, business_name, business_name_en, company_id, business_type_uuid, code, address,
       country_code, location_level_1_id, location_level_2_id, location_level_3_id, location_level_4_id,
       location_level_5_id, location_level_6_id, location_level_7_id, location_rank, postal_code,
       phone, email, tin_number, trade_license, is_active, is_primary, opening_time, closing_time,
       enable_pos, is_personal_website_enabled, is_marketplace_enabled, feature_mode
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21,
               true, true, $22::TIME, $23::TIME, true, $24, $25, 'packs')
     RETURNING business_uuid, business_type_uuid`,
    [
      tenantUuid, data.business_name, data.business_name_en, companyId, data.business_type_uuid, data.code,
      data.address, data.country_code, ...data.locations, data.location_rank, data.postal_code,
      data.phone, data.email, data.tin_number, data.trade_license, data.opening_time, data.closing_time,
      data.is_personal_website_enabled, data.is_marketplace_enabled,
    ],
  );
  return { business: inserted.rows[0], created: true };
}

async function findOrCreateWarehouse(client, tenantUuid, businessUuid) {
  const existing = await client.query(
    `SELECT warehouse_uuid FROM inventory.warehouses
     WHERE tenant_uuid = $1 ORDER BY is_primary DESC, created_at ASC LIMIT 1`,
    [tenantUuid],
  );
  if (existing.rows[0]) return existing.rows[0];
  const inserted = await client.query(
    `INSERT INTO inventory.warehouses (tenant_uuid, business_uuid, name, code, warehouse_type, is_active, is_primary)
     VALUES ($1, $2, $3, $4, $5, true, true)
     RETURNING warehouse_uuid`,
    [tenantUuid, businessUuid, 'প্রধান গুদাম', 'WH-001', 'shop'],
  );
  return inserted.rows[0];
}

/**
 * One row per active module. The sub-industry of the business type (and its packs) decides which
 * start switched on; General, a hidden industry or a type the taxonomy does not know gets all of
 * them. Rows already there (a retry, or the owner's own changes) stay.
 */
async function setupModules(client, tenantUuid, typeUuid) {
  const industry = await BusinessIndustryModel.packsOfType(client, typeUuid);
  const ids = industry ? modulesFor(industry.subIndustryId, industry.packIds) : null;
  const codes = ids ? ids.map((id) => MODULE_ID_TO_CODE[id]) : null;
  await client.query(
    `INSERT INTO core.tenant_modules (tenant_uuid, module_uuid, is_enabled, activated_at)
     SELECT $1, m.module_uuid, ($2::text[] IS NULL OR m.code = ANY($2::text[])),
            CASE WHEN $2::text[] IS NULL OR m.code = ANY($2::text[]) THEN CURRENT_TIMESTAMP END
     FROM core.modules m WHERE m.is_active = true
     ON CONFLICT (tenant_uuid, module_uuid) DO NOTHING`,
    [tenantUuid, codes],
  );
}

async function setupBusiness({ userId, companyId, input, profile = null, today = todayInDhaka() }) {
  if (!userId || !SecurityUtils.isValidUUID(String(userId))) throw httpError(401, 'Sign in again');
  if (!companyId || !SecurityUtils.isValidUUID(String(companyId))) throw httpError(400, 'Company is not configured');
  const data = cleanInput(input);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const coreType = await client.query(
      `SELECT bt.business_type_uuid, bt.name, si.status
         FROM core.business_types bt
         JOIN core.sub_industries si ON si.id = bt.sub_industry_id
        WHERE bt.business_type_uuid = $1 AND bt.is_active = true`,
      [data.business_type_uuid],
    );
    if (coreType.rows[0]) {
      if (coreType.rows[0].status === 'future') throw httpError(400, 'This industry is not open yet');
    } else {
      const legacyType = await client.query(
        'SELECT business_type_uuid, name FROM business.business_types WHERE business_type_uuid = $1 AND is_active = true',
        [data.business_type_uuid],
      );
      if (!legacyType.rows[0]) throw httpError(400, 'Unknown business type');
    }
    if (data.requested_plan_code) {
      const plan = await client.query(
        'SELECT code FROM core.subscription_plans WHERE code = $1 AND is_active = true',
        [data.requested_plan_code],
      );
      if (!plan.rows[0]) throw httpError(400, 'Unknown plan');
    }

    await ensureUserCached(client, userId, companyId, data, profile);
    const { tenant, created: tenantCreated } = await findOrCreateTenant(client, userId, companyId, data, today);
    const { business, created: businessCreated } = await findOrCreateBusiness(client, tenant.tenant_uuid, companyId, data);
    const warehouse = await findOrCreateWarehouse(client, tenant.tenant_uuid, business.business_uuid);
    await setupModules(client, tenant.tenant_uuid, data.business_type_uuid);

    await client.query('COMMIT');
    return {
      created: tenantCreated || businessCreated,
      tenant_uuid: tenant.tenant_uuid,
      business_uuid: business.business_uuid,
      business_type_uuid: business.business_type_uuid,
      warehouse_uuid: warehouse.warehouse_uuid,
      plan_code: tenant.plan_code,
    };
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.code === '23505') throw httpError(409, 'Setup is already in progress, reload and try again');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { setupBusiness, cleanInput, START_PLAN };
