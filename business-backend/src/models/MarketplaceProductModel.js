const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const marketplaceRules = require('../marketplace/marketplaceRules');

function toPublicReview(r) {
  if (!r || typeof r !== 'object') return null;
  return {
    reviewer_name: r.reviewer_name || 'ক্রেতা',
    rating: Number(r.rating) || 0,
    comment: r.comment || '',
    created_at: r.created_at || null,
  };
}

function enrichPublicProduct(row) {
  if (!row) return row;
  const attrs = row.attributes && typeof row.attributes === 'object' ? row.attributes : {};
  const mpConfig = attrs.marketplace && typeof attrs.marketplace === 'object' ? attrs.marketplace : {};
  const sellingPrice = Number(row.selling_price) || 0;
  const onlinePrice = row.online_price != null ? Number(row.online_price) : null;
  const liveStock = Number(row.live_stock) || 0;
  const reviews = Array.isArray(mpConfig.reviews) ? mpConfig.reviews : [];
  const revSummary = marketplaceRules.summarizeReviews(reviews);
  return {
    ...row,
    effective_price: onlinePrice != null ? onlinePrice : sellingPrice,
    online_stock: marketplaceRules.computeOnlineStock(liveStock, mpConfig),
    average_rating: revSummary.average_rating,
    review_count: revSummary.review_count,
  };
}

/**
 * Marketplace Product Model
 * Pulls products eligible for Grameen Bazaar marketplace.
 *
 * Eligibility:
 *   - product.is_marketplace_enabled = true AND product.marketplace_status = 'approved'
 *   - business.is_marketplace_enabled = true
 *
 * Category resolution priority:
 *   1. catalog.category_marketplace_mapping  (direct / auto-mapped category)
 *   2. marketplace.business_type_category_mapping (business-type fallback)
 */
class MarketplaceProductModel {

  /**
   * List marketplace products with optional filters.
   * @param {Object} options - { marketplace_category_uuid?, slug?, search?, page?, limit? }
   */
  static async getProducts(options = {}) {
    const conditions = [
      'p.is_marketplace_enabled = true',
      "p.marketplace_status = 'approved'",
      'b.is_marketplace_enabled = true',
      'p.is_active = true',
    ];
    const params = [];
    let idx = 1;

    // Filter by marketplace category via slug
    if (options.slug) {
      conditions.push(`
        COALESCE(cm.marketplace_category_uuid, btm.marketplace_category_uuid) =
          (SELECT category_uuid FROM marketplace.categories WHERE slug = $${idx} LIMIT 1)
      `);
      params.push(SecurityUtils.sanitizeString(String(options.slug), { maxLength: 255 }));
      idx++;
    } else if (options.marketplace_category_uuid && SecurityUtils.isValidUUID(options.marketplace_category_uuid)) {
      conditions.push(`
        COALESCE(cm.marketplace_category_uuid, btm.marketplace_category_uuid) = $${idx}
      `);
      params.push(options.marketplace_category_uuid);
      idx++;
    }

    // Full-text search on product name / description
    if (options.search) {
      const term = '%' + SecurityUtils.sanitizeString(String(options.search), { maxLength: 100 }) + '%';
      conditions.push(`(p.name ILIKE $${idx} OR p.online_description ILIKE $${idx})`);
      params.push(term);
      idx++;
    }

    // Location filter against seller business address
    if (options.location && String(options.location).trim()) {
      const locTerm = '%' + SecurityUtils.sanitizeString(String(options.location).trim(), { maxLength: 100 }) + '%';
      conditions.push(`b.address ILIKE $${idx}`);
      params.push(locTerm);
      idx++;
    }

    // Price range filters (effective online price)
    if (options.min_price != null && Number.isFinite(Number(options.min_price))) {
      conditions.push(`COALESCE(p.online_price, p.selling_price) >= $${idx++}`);
      params.push(Number(options.min_price));
    }
    if (options.max_price != null && Number.isFinite(Number(options.max_price))) {
      conditions.push(`COALESCE(p.online_price, p.selling_price) <= $${idx++}`);
      params.push(Number(options.max_price));
    }

    const SORT_SQL = {
      featured: 'p.is_featured DESC, p.created_at DESC',
      newest: 'p.created_at DESC',
      price_asc: 'COALESCE(p.online_price, p.selling_price) ASC, p.created_at DESC',
      price_desc: 'COALESCE(p.online_price, p.selling_price) DESC, p.created_at DESC',
    };
    const orderBy = SORT_SQL[options.sort] || SORT_SQL.featured;

    const where = 'WHERE ' + conditions.join(' AND ');
    const limit  = Math.min(parseInt(options.limit  ?? 20, 10), 100);
    const offset = (Math.max(parseInt(options.page ?? 1, 10), 1) - 1) * limit;

    const query = `
      SELECT
        p.product_uuid,
        p.name,
        p.sku,
        p.primary_image_url,
        p.online_description,
        p.selling_price,
        p.online_price,
        p.mrp,
        p.is_featured,
        p.marketplace_status,
        p.attributes,
        p.tags,
        b.business_uuid,
        b.business_name,
        b.logo_url AS business_logo,
        COALESCE(cm.marketplace_category_uuid, btm.marketplace_category_uuid) AS marketplace_category_uuid,
        mc.name    AS marketplace_category_name,
        mc.name_en AS marketplace_category_name_en,
        mc.slug    AS marketplace_category_slug,
        cm.confidence,
        cm.mapping_source,
        COALESCE((SELECT SUM(s.quantity) FROM inventory.stock s WHERE s.product_uuid = p.product_uuid AND s.business_uuid = p.business_uuid), 0) AS live_stock
      FROM catalog.products p
      JOIN business.businesses b ON b.business_uuid = p.business_uuid
      LEFT JOIN catalog.category_marketplace_mapping cm
        ON cm.category_uuid = p.category_uuid
      LEFT JOIN marketplace.business_type_category_mapping btm
        ON btm.business_type_uuid = b.business_type_uuid
      LEFT JOIN marketplace.categories mc
        ON mc.category_uuid = COALESCE(cm.marketplace_category_uuid, btm.marketplace_category_uuid)
      ${where}
      ORDER BY ${orderBy}
      LIMIT $${idx} OFFSET $${idx + 1}
    `;
    params.push(limit, offset);

    const countQuery = `
      SELECT COUNT(*) AS total
      FROM catalog.products p
      JOIN business.businesses b ON b.business_uuid = p.business_uuid
      LEFT JOIN catalog.category_marketplace_mapping cm
        ON cm.category_uuid = p.category_uuid
      LEFT JOIN marketplace.business_type_category_mapping btm
        ON btm.business_type_uuid = b.business_type_uuid
      ${where}
    `;

    const [data, count] = await Promise.all([
      SafeQuery.execute(query, params),
      SafeQuery.execute(countQuery, params.slice(0, params.length - 2)),
    ]);

    return {
      products: (data.rows || []).map(enrichPublicProduct),
      total: parseInt(count.rows[0]?.total ?? 0, 10),
      page:  Math.max(parseInt(options.page ?? 1, 10), 1),
      limit,
    };
  }

  /**
   * Get a single marketplace product by product_uuid.
   */
  static async getProduct(productUuid) {
    if (!SecurityUtils.isValidUUID(productUuid)) throw new Error('Invalid product UUID');

    const query = `
      SELECT
        p.product_uuid, p.name, p.sku, p.barcode, p.description,
        p.online_description, p.primary_image_url,
        p.selling_price, p.online_price, p.mrp,
        p.tax_type, p.tax_percentage,
        p.has_warranty, p.warranty_period, p.warranty_type,
        p.is_featured, p.marketplace_status, p.attributes, p.tags,
        p.manufacturer_name, p.country_of_origin,
        b.business_uuid, b.business_name, b.logo_url AS business_logo,
        b.phone AS business_phone, b.email AS business_email,
        COALESCE(cm.marketplace_category_uuid, btm.marketplace_category_uuid) AS marketplace_category_uuid,
        mc.name    AS marketplace_category_name,
        mc.name_en AS marketplace_category_name_en,
        mc.slug    AS marketplace_category_slug,
        COALESCE((SELECT SUM(s.quantity) FROM inventory.stock s WHERE s.product_uuid = p.product_uuid AND s.business_uuid = p.business_uuid), 0) AS live_stock
      FROM catalog.products p
      JOIN business.businesses b ON b.business_uuid = p.business_uuid
      LEFT JOIN catalog.category_marketplace_mapping cm ON cm.category_uuid = p.category_uuid
      LEFT JOIN marketplace.business_type_category_mapping btm ON btm.business_type_uuid = b.business_type_uuid
      LEFT JOIN marketplace.categories mc
        ON mc.category_uuid = COALESCE(cm.marketplace_category_uuid, btm.marketplace_category_uuid)
      WHERE p.product_uuid = $1
        AND p.is_marketplace_enabled = true
        AND p.marketplace_status = 'approved'
        AND b.is_marketplace_enabled = true
        AND p.is_active = true
      LIMIT 1
    `;
    const result = await SafeQuery.execute(query, [productUuid]);
    const row = result.rows[0];
    if (!row) return null;
    const uploaded = await SafeQuery.execute(
      'SELECT image_url FROM catalog.product_images WHERE product_uuid = $1 ORDER BY display_order, id',
      [productUuid],
    );
    const urls = (uploaded.rows || []).map((r) => r.image_url);
    return { ...enrichPublicProduct(row), images: urls.length ? urls : [row.primary_image_url].filter(Boolean) };
  }

  /**
   * List all marketplace products for a specific business (admin/owner use).
   */
  static async getProductsByBusiness(businessUuid, options = {}) {
    if (!SecurityUtils.isValidUUID(businessUuid)) throw new Error('Invalid business UUID');

    const conditions = ['p.business_uuid = $1'];
    const params = [businessUuid];
    let idx = 2;

    if (options.liveOnly) {
      conditions.push(
        'p.is_marketplace_enabled = true',
        "p.marketplace_status = 'approved'",
        'b.is_marketplace_enabled = true',
        'p.is_active = true',
      );
    } else if (options.marketplace_status) {
      conditions.push(`p.marketplace_status = $${idx++}`);
      params.push(SecurityUtils.sanitizeString(String(options.marketplace_status), { maxLength: 50 }));
    }

    const limit  = Math.min(parseInt(options.limit ?? 20, 10), 100);
    const offset = (Math.max(parseInt(options.page ?? 1, 10), 1) - 1) * limit;

    const query = `
      SELECT p.product_uuid, p.name, p.sku, p.primary_image_url,
             p.selling_price, p.online_price, p.is_marketplace_enabled,
             p.marketplace_status, p.is_active, p.created_at,
             COALESCE(cm.marketplace_category_uuid, btm.marketplace_category_uuid) AS marketplace_category_uuid,
             mc.name_en AS marketplace_category_name_en,
             cm.confidence, cm.mapping_source, cm.needs_review
      FROM catalog.products p
      JOIN business.businesses b ON b.business_uuid = p.business_uuid
      LEFT JOIN catalog.category_marketplace_mapping cm ON cm.category_uuid = p.category_uuid
      LEFT JOIN marketplace.business_type_category_mapping btm ON btm.business_type_uuid = b.business_type_uuid
      LEFT JOIN marketplace.categories mc
        ON mc.category_uuid = COALESCE(cm.marketplace_category_uuid, btm.marketplace_category_uuid)
      WHERE ${conditions.join(' AND ')}
      ORDER BY p.created_at DESC
      LIMIT $${idx} OFFSET $${idx + 1}
    `;
    params.push(limit, offset);

    const result = await SafeQuery.execute(query, params);
    return result.rows || [];
  }

  static async listReviews(productUuid) {
    if (!SecurityUtils.isValidUUID(productUuid)) throw Object.assign(new Error('Invalid product UUID'), { statusCode: 400 });
    const res = await SafeQuery.execute(
      `SELECT attributes FROM catalog.products WHERE product_uuid = $1 AND is_active = true LIMIT 1`,
      [productUuid],
    );
    if (!res.rows[0]) return { items: [], average_rating: 0, review_count: 0 };
    const attrs = res.rows[0].attributes && typeof res.rows[0].attributes === 'object' ? res.rows[0].attributes : {};
    const mp = attrs.marketplace && typeof attrs.marketplace === 'object' ? attrs.marketplace : {};
    const reviews = Array.isArray(mp.reviews) ? mp.reviews : [];
    const summary = marketplaceRules.summarizeReviews(reviews);
    return { items: reviews.map(toPublicReview).filter(Boolean), ...summary };
  }

  static async addReview(productUuid, userUuid, input = {}) {
    if (!SecurityUtils.isValidUUID(productUuid)) throw Object.assign(new Error('Invalid product UUID'), { statusCode: 400 });
    const rev = marketplaceRules.planReviewSubmission(input);
    const res = await SafeQuery.execute(
      `SELECT attributes FROM catalog.products
       WHERE product_uuid = $1 AND is_active = true AND is_marketplace_enabled = true LIMIT 1`,
      [productUuid],
    );
    if (!res.rows[0]) throw Object.assign(new Error('পণ্য পাওয়া যায়নি'), { statusCode: 404 });

    const purchaseRes = await SafeQuery.execute(
      `SELECT o.order_uuid
       FROM sales.orders o
       JOIN sales.order_items oi ON oi.order_uuid = o.order_uuid
       WHERE o.user_uuid = $1
         AND o.channel = 'grameenbazaar'
         AND o.status <> 'cancelled'
         AND oi.product_uuid = $2
       LIMIT 1`,
      [userUuid, productUuid],
    );
    if (!purchaseRes.rows || !purchaseRes.rows[0]) {
      throw Object.assign(new Error('রিভিউ দিতে হলে পণ্যটি আগে কিনতে হবে'), { statusCode: 403 });
    }

    let resolvedName = rev.reviewer_name;
    try {
      const userRes = await SafeQuery.execute(
        `SELECT NULLIF(TRIM(CONCAT_WS(' ', first_name, last_name)), '') AS full_name
         FROM core.user_cache WHERE user_uuid = $1 LIMIT 1`,
        [userUuid],
      );
      const cachedName = userRes.rows && userRes.rows[0] && userRes.rows[0].full_name;
      if (cachedName) resolvedName = cachedName;
    } catch (_) {
      // Fallback to rev.reviewer_name if user_cache lookup is unavailable
    }

    const attrs = res.rows[0].attributes && typeof res.rows[0].attributes === 'object' ? res.rows[0].attributes : {};
    const mp = attrs.marketplace && typeof attrs.marketplace === 'object' ? attrs.marketplace : {};
    const prev = Array.isArray(mp.reviews) ? mp.reviews : [];
    const entry = {
      user_uuid: userUuid,
      reviewer_name: resolvedName,
      rating: rev.rating,
      comment: rev.comment,
      created_at: new Date().toISOString(),
    };
    const nextReviews = [entry, ...prev.filter((r) => r.user_uuid !== userUuid)].slice(0, 100);
    const merged = { ...attrs, marketplace: { ...mp, reviews: nextReviews } };

    await SafeQuery.execute(
      `UPDATE catalog.products SET attributes = $2::jsonb, updated_at = NOW() WHERE product_uuid = $1`,
      [productUuid, JSON.stringify(merged)],
    );
    return {
      items: nextReviews.map(toPublicReview).filter(Boolean),
      ...marketplaceRules.summarizeReviews(nextReviews),
    };
  }
}

module.exports = MarketplaceProductModel;
