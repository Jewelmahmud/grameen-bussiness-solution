const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const marketplaceRules = require('../marketplace/marketplaceRules');
const KycDocumentModel = require('./KycDocumentModel');

function formatSellerRow(row) {
  const attrs = row.attributes && typeof row.attributes === 'object' ? row.attributes : {};
  const mpConfig = attrs.marketplace && typeof attrs.marketplace === 'object'
    ? attrs.marketplace
    : { stock_mode: 'live', stock_buffer: 0, fixed_stock: 0, rejection_reason: null };
  const liveStock = Number(row.live_stock) || 0;
  const sellingPrice = Number(row.selling_price) || 0;
  const onlinePrice = row.online_price != null ? Number(row.online_price) : null;

  return {
    product_uuid: row.product_uuid,
    name: row.name,
    sku: row.sku,
    primary_image_url: row.primary_image_url,
    selling_price: sellingPrice,
    online_price: onlinePrice,
    effective_price: onlinePrice != null ? onlinePrice : sellingPrice,
    online_description: row.online_description || null,
    is_marketplace_enabled: Boolean(row.is_marketplace_enabled),
    marketplace_status: row.marketplace_status || 'draft',
    live_stock: liveStock,
    online_stock: marketplaceRules.computeOnlineStock(liveStock, mpConfig),
    marketplace_config: {
      stock_mode: mpConfig.stock_mode || 'live',
      stock_buffer: Number(mpConfig.stock_buffer) || 0,
      fixed_stock: Number(mpConfig.fixed_stock) || 0,
      rejection_reason: mpConfig.rejection_reason || null,
    },
    business_uuid: row.business_uuid || null,
    business_name: row.business_name || null,
  };
}

class MarketplaceSellerModel {
  static async getBusinessStatus(tenantUuid, businessUuid) {
    const res = await SafeQuery.execute(
      `SELECT business_uuid, business_name, is_marketplace_enabled
       FROM business.businesses
       WHERE business_uuid = $1 AND tenant_uuid = $2
       LIMIT 1`,
      [businessUuid, tenantUuid],
    );
    if (!res.rows[0]) {
      const err = new Error('ব্যবসা পাওয়া যায়নি');
      err.statusCode = 404;
      throw err;
    }
    return res.rows[0];
  }

  static async setBusinessMarketplaceEnabled(tenantUuid, businessUuid, enabled) {
    const res = await SafeQuery.execute(
      `UPDATE business.businesses
       SET is_marketplace_enabled = $3, updated_at = NOW()
       WHERE business_uuid = $1 AND tenant_uuid = $2
       RETURNING business_uuid, business_name, is_marketplace_enabled`,
      [businessUuid, tenantUuid, Boolean(enabled)],
    );
    if (!res.rows[0]) {
      const err = new Error('ব্যবসা পাওয়া যায়নি');
      err.statusCode = 404;
      throw err;
    }
    return res.rows[0];
  }

  static async listSellerProducts(tenantUuid, businessUuid, options = {}) {
    const conditions = ['p.tenant_uuid = $1', 'p.business_uuid = $2', 'p.is_active = true'];
    const params = [tenantUuid, businessUuid];
    let idx = 3;

    if (options.status && options.status !== 'all') {
      if (options.status === 'unpublished') {
        conditions.push('p.is_marketplace_enabled = false');
      } else {
        conditions.push(`p.marketplace_status = $${idx++}`);
        params.push(SecurityUtils.sanitizeString(String(options.status), { maxLength: 50 }));
      }
    }

    if (options.search) {
      const term = `%${SecurityUtils.sanitizeString(String(options.search), { maxLength: 100 })}%`;
      conditions.push(`(p.name ILIKE $${idx} OR p.sku ILIKE $${idx})`);
      params.push(term);
      idx++;
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const limit = Math.min(Math.max(parseInt(options.limit ?? 20, 10) || 20, 1), 100);
    const page = Math.max(parseInt(options.page ?? 1, 10) || 1, 1);
    const offset = (page - 1) * limit;

    const query = `
      SELECT p.product_uuid, p.name, p.sku, p.primary_image_url,
             p.selling_price, p.online_price, p.online_description,
             p.is_marketplace_enabled, p.marketplace_status, p.attributes,
             COALESCE((SELECT SUM(s.quantity) FROM inventory.stock s WHERE s.product_uuid = p.product_uuid AND s.business_uuid = p.business_uuid), 0) AS live_stock
      FROM catalog.products p
      ${where}
      ORDER BY p.is_marketplace_enabled DESC, p.updated_at DESC NULLS LAST, p.name ASC
      LIMIT $${idx} OFFSET $${idx + 1}
    `;
    const countQuery = `SELECT COUNT(*) AS total FROM catalog.products p ${where}`;

    const [rowsRes, countRes] = await Promise.all([
      SafeQuery.execute(query, [...params, limit, offset]),
      SafeQuery.execute(countQuery, params),
    ]);

    return {
      items: (rowsRes.rows || []).map(formatSellerRow),
      total: parseInt(countRes.rows[0]?.total ?? 0, 10),
      page,
      limit,
    };
  }

  static async updateProductListing(tenantUuid, businessUuid, productUuid, input = {}) {
    const existingRes = await SafeQuery.execute(
      `SELECT product_uuid, selling_price, online_price, online_description,
              is_marketplace_enabled, marketplace_status, attributes
       FROM catalog.products
       WHERE product_uuid = $1 AND tenant_uuid = $2 AND business_uuid = $3 AND is_active = true
       LIMIT 1`,
      [productUuid, tenantUuid, businessUuid],
    );
    const product = existingRes.rows[0];
    if (!product) {
      const err = new Error('পণ্য পাওয়া যায়নি');
      err.statusCode = 404;
      throw err;
    }

    const planned = marketplaceRules.planListingUpdate(product, input);

    const updatedRes = await SafeQuery.execute(
      `UPDATE catalog.products
       SET is_marketplace_enabled = $4,
           marketplace_status = $5,
           online_price = $6,
           online_description = $7,
           attributes = $8::jsonb,
           updated_at = NOW()
       WHERE product_uuid = $1 AND tenant_uuid = $2 AND business_uuid = $3
       RETURNING product_uuid, name, sku, primary_image_url, selling_price, online_price,
                 online_description, is_marketplace_enabled, marketplace_status, attributes`,
      [
        productUuid,
        tenantUuid,
        businessUuid,
        planned.isMarketplaceEnabled,
        planned.marketplaceStatus,
        planned.onlinePrice,
        planned.onlineDescription,
        JSON.stringify(planned.mergedAttributes),
      ],
    );

    return formatSellerRow(updatedRes.rows[0]);
  }

  static async bulkUpdateListings(tenantUuid, businessUuid, { product_uuids: productUuids = [], action }) {
    if (!Array.isArray(productUuids) || productUuids.length === 0) {
      const err = new Error('অন্তত একটি পণ্য নির্বাচন করুন');
      err.statusCode = 400;
      throw err;
    }
    if (!marketplaceRules.SELLER_ACTIONS.includes(String(action))) {
      const err = new Error('অবৈধ বাল্ক অ্যাকশন');
      err.statusCode = 400;
      throw err;
    }

    const validIds = productUuids.filter((id) => SecurityUtils.isValidUUID(id));
    if (validIds.length === 0) {
      const err = new Error('সঠিক পণ্য আইডি দিন');
      err.statusCode = 400;
      throw err;
    }

    const planned = marketplaceRules.planListingUpdate({}, { action });
    const res = await SafeQuery.execute(
      `UPDATE catalog.products
       SET is_marketplace_enabled = $4,
           marketplace_status = $5,
           updated_at = NOW()
       WHERE tenant_uuid = $1
         AND business_uuid = $2
         AND is_active = true
         AND product_uuid = ANY($3::uuid[])
       RETURNING product_uuid`,
      [tenantUuid, businessUuid, validIds, planned.isMarketplaceEnabled, planned.marketplaceStatus],
    );

    return {
      updatedCount: (res.rows || []).length,
      action,
      marketplace_status: planned.marketplaceStatus,
    };
  }

  static async listModerationQueue(options = {}) {
    const conditions = ['p.is_active = true', 'p.is_marketplace_enabled = true'];
    const params = [];
    let idx = 1;

    if (options.status && options.status !== 'all') {
      conditions.push(`p.marketplace_status = $${idx++}`);
      params.push(SecurityUtils.sanitizeString(String(options.status), { maxLength: 50 }));
    }
    if (options.search) {
      const term = `%${SecurityUtils.sanitizeString(String(options.search), { maxLength: 100 })}%`;
      conditions.push(`(p.name ILIKE $${idx} OR b.business_name ILIKE $${idx})`);
      params.push(term);
      idx++;
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const limit = Math.min(Math.max(parseInt(options.limit ?? 20, 10) || 20, 1), 100);
    const page = Math.max(parseInt(options.page ?? 1, 10) || 1, 1);
    const offset = (page - 1) * limit;

    const query = `
      SELECT p.product_uuid, p.name, p.sku, p.primary_image_url,
             p.selling_price, p.online_price, p.online_description,
             p.is_marketplace_enabled, p.marketplace_status, p.attributes,
             b.business_uuid, b.business_name,
             COALESCE((SELECT SUM(s.quantity) FROM inventory.stock s WHERE s.product_uuid = p.product_uuid AND s.business_uuid = p.business_uuid), 0) AS live_stock
      FROM catalog.products p
      JOIN business.businesses b ON b.business_uuid = p.business_uuid
      ${where}
      ORDER BY p.updated_at DESC NULLS LAST
      LIMIT $${idx} OFFSET $${idx + 1}
    `;
    const countQuery = `
      SELECT COUNT(*) AS total
      FROM catalog.products p
      JOIN business.businesses b ON b.business_uuid = p.business_uuid
      ${where}
    `;

    const [rowsRes, countRes] = await Promise.all([
      SafeQuery.execute(query, [...params, limit, offset]),
      SafeQuery.execute(countQuery, params),
    ]);

    return {
      items: (rowsRes.rows || []).map(formatSellerRow),
      total: parseInt(countRes.rows[0]?.total ?? 0, 10),
      page,
      limit,
    };
  }

  static async moderateProduct(productUuid, input = {}) {
    const mod = marketplaceRules.planModeration(input);
    const existingRes = await SafeQuery.execute(
      `SELECT product_uuid, attributes FROM catalog.products WHERE product_uuid = $1 LIMIT 1`,
      [productUuid],
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      const err = new Error('পণ্য পাওয়া যায়নি');
      err.statusCode = 404;
      throw err;
    }

    const attrs = existing.attributes && typeof existing.attributes === 'object' ? existing.attributes : {};
    const prevMp = attrs.marketplace && typeof attrs.marketplace === 'object' ? attrs.marketplace : {};
    const mergedAttrs = {
      ...attrs,
      marketplace: {
        ...prevMp,
        rejection_reason: mod.rejectionReason,
        reviewed_at: new Date().toISOString(),
      },
    };

    const res = await SafeQuery.execute(
      `UPDATE catalog.products
       SET marketplace_status = $2,
           attributes = $3::jsonb,
           updated_at = NOW()
       WHERE product_uuid = $1
       RETURNING product_uuid, name, sku, primary_image_url, selling_price, online_price,
                 online_description, is_marketplace_enabled, marketplace_status, attributes`,
      [productUuid, mod.marketplaceStatus, JSON.stringify(mergedAttrs)],
    );
    return formatSellerRow(res.rows[0]);
  }

  static async getVendorKyc(tenantUuid, businessUuid) {
    try {
      const res = await SafeQuery.execute(
        `SELECT b.business_uuid, b.business_name, b.trade_license AS biz_trade_license, b.tin_number AS biz_tin_number,
                k.kyc_uuid, k.nid_number, k.trade_license, k.tin_number,
                k.payout_method, k.payout_account, k.payout_account_name, k.payout_bank_name,
                k.payout_schedule, k.verification_status, k.rejection_reason,
                k.submitted_at::text AS submitted_at, k.reviewed_at::text AS reviewed_at
         FROM business.businesses b
         LEFT JOIN marketplace.vendor_kyc k ON k.business_uuid = b.business_uuid
         WHERE b.business_uuid = $1 AND b.tenant_uuid = $2
         LIMIT 1`,
        [businessUuid, tenantUuid],
      );
      const row = res.rows[0];
      if (!row) {
        const err = new Error('ব্যবসা পাওয়া যায়নি');
        err.statusCode = 404;
        throw err;
      }
      return {
        business_uuid: row.business_uuid,
        business_name: row.business_name,
        kyc_uuid: row.kyc_uuid || null,
        nid_number: row.nid_number || '',
        trade_license: row.trade_license ?? row.biz_trade_license ?? '',
        tin_number: row.tin_number ?? row.biz_tin_number ?? '',
        payout_method: row.payout_method || 'bkash',
        payout_account: row.payout_account || '',
        payout_account_name: row.payout_account_name || '',
        payout_bank_name: row.payout_bank_name || '',
        payout_schedule: row.payout_schedule || 'weekly',
        verification_status: row.verification_status || 'new',
        rejection_reason: row.rejection_reason || null,
        submitted_at: row.submitted_at || null,
        reviewed_at: row.reviewed_at || null,
      };
    } catch (err) {
      if (err && err.code === '42P01') {
        const fallback = await SafeQuery.execute(
          `SELECT business_uuid, business_name, trade_license, tin_number
           FROM business.businesses
           WHERE business_uuid = $1 AND tenant_uuid = $2 LIMIT 1`,
          [businessUuid, tenantUuid],
        );
        const b = fallback.rows[0] || {};
        return {
          business_uuid: b.business_uuid || businessUuid,
          business_name: b.business_name || '',
          kyc_uuid: null,
          nid_number: '',
          trade_license: b.trade_license || '',
          tin_number: b.tin_number || '',
          payout_method: 'bkash',
          payout_account: '',
          payout_account_name: '',
          payout_bank_name: '',
          payout_schedule: 'weekly',
          verification_status: 'new',
          rejection_reason: null,
          submitted_at: null,
          reviewed_at: null,
          migration_pending: true,
        };
      }
      throw err;
    }
  }

  static async submitVendorKyc(tenantUuid, businessUuid, input = {}) {
    const kyc = marketplaceRules.planKycSubmission(input);
    const res = await SafeQuery.execute(
      `INSERT INTO marketplace.vendor_kyc (
         tenant_uuid, business_uuid, nid_number, trade_license, tin_number,
         payout_method, payout_account, payout_account_name, payout_bank_name,
         payout_schedule, verification_status, rejection_reason, submitted_at, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pending_verification', NULL, NOW(), NOW())
       ON CONFLICT (business_uuid) DO UPDATE SET
         nid_number = EXCLUDED.nid_number,
         trade_license = EXCLUDED.trade_license,
         tin_number = EXCLUDED.tin_number,
         payout_method = EXCLUDED.payout_method,
         payout_account = EXCLUDED.payout_account,
         payout_account_name = EXCLUDED.payout_account_name,
         payout_bank_name = EXCLUDED.payout_bank_name,
         payout_schedule = EXCLUDED.payout_schedule,
         verification_status = 'pending_verification',
         rejection_reason = NULL,
         submitted_at = NOW(),
         updated_at = NOW()
       RETURNING kyc_uuid, business_uuid, nid_number, trade_license, tin_number,
                 payout_method, payout_account, payout_account_name, payout_bank_name,
                 payout_schedule, verification_status, rejection_reason,
                 submitted_at::text AS submitted_at, reviewed_at::text AS reviewed_at`,
      [
        tenantUuid,
        businessUuid,
        kyc.nidNumber,
        kyc.tradeLicense,
        kyc.tinNumber,
        kyc.payoutMethod,
        kyc.payoutAccount,
        kyc.payoutAccountName,
        kyc.payoutBankName,
        kyc.payoutSchedule,
      ],
    );

    if (kyc.tradeLicense || kyc.tinNumber) {
      await SafeQuery.execute(
        `UPDATE business.businesses
         SET trade_license = COALESCE($3, trade_license),
             tin_number = COALESCE($4, tin_number),
             updated_at = NOW()
         WHERE business_uuid = $1 AND tenant_uuid = $2`,
        [businessUuid, tenantUuid, kyc.tradeLicense, kyc.tinNumber],
      );
    }

    return res.rows[0];
  }

  static async listKycQueue(options = {}) {
    const conditions = ['1=1'];
    const params = [];
    let idx = 1;

    if (options.status && options.status !== 'all') {
      conditions.push(`k.verification_status = $${idx++}`);
      params.push(SecurityUtils.sanitizeString(String(options.status), { maxLength: 30 }));
    }
    if (options.search) {
      const term = `%${SecurityUtils.sanitizeString(String(options.search), { maxLength: 100 })}%`;
      conditions.push(`(b.business_name ILIKE $${idx} OR k.nid_number ILIKE $${idx} OR k.payout_account ILIKE $${idx})`);
      params.push(term);
      idx++;
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const limit = Math.min(Math.max(parseInt(options.limit ?? 20, 10) || 20, 1), 100);
    const page = Math.max(parseInt(options.page ?? 1, 10) || 1, 1);
    const offset = (page - 1) * limit;

    const query = `
      SELECT k.kyc_uuid, k.business_uuid, b.business_name, k.nid_number, k.trade_license, k.tin_number,
             k.payout_method, k.payout_account, k.payout_account_name, k.payout_bank_name,
             k.payout_schedule, k.verification_status, k.rejection_reason,
             k.submitted_at::text AS submitted_at, k.reviewed_at::text AS reviewed_at
      FROM marketplace.vendor_kyc k
      JOIN business.businesses b ON b.business_uuid = k.business_uuid
      ${where}
      ORDER BY k.submitted_at DESC NULLS LAST
      LIMIT $${idx} OFFSET $${idx + 1}
    `;
    const countQuery = `
      SELECT COUNT(*) AS total
      FROM marketplace.vendor_kyc k
      JOIN business.businesses b ON b.business_uuid = k.business_uuid
      ${where}
    `;
    const [rowsRes, countRes] = await Promise.all([
      SafeQuery.execute(query, [...params, limit, offset]),
      SafeQuery.execute(countQuery, params),
    ]);

    return {
      items: rowsRes.rows || [],
      total: parseInt(countRes.rows[0]?.total ?? 0, 10),
      page,
      limit,
    };
  }

  static async reviewVendorKyc(businessUuid, input = {}) {
    const rev = marketplaceRules.planKycReview(input);
    const res = await SafeQuery.execute(
      `UPDATE marketplace.vendor_kyc
       SET verification_status = $2,
           rejection_reason = $3,
           reviewed_at = NOW(),
           updated_at = NOW()
       WHERE business_uuid = $1
       RETURNING kyc_uuid, business_uuid, verification_status, rejection_reason, reviewed_at::text AS reviewed_at`,
      [businessUuid, rev.verificationStatus, rev.rejectionReason],
    );
    if (!res.rows[0]) {
      const err = new Error('ভেন্ডর KYC তথ্য পাওয়া যায়নি');
      err.statusCode = 404;
      throw err;
    }
    if (rev.verificationStatus === 'suspended') {
      await SafeQuery.execute(
        `UPDATE business.businesses SET is_marketplace_enabled = false, updated_at = NOW() WHERE business_uuid = $1`,
        [businessUuid],
      );
    }
    // What the admin has just checked stays on record from now on.
    if (rev.verificationStatus === 'verified') await KycDocumentModel.markVerified(businessUuid);
    return res.rows[0];
  }
}

module.exports = MarketplaceSellerModel;
