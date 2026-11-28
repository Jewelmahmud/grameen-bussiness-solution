const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');

class VariantModel {

  async listVariants(tenantUuid, productUuid, query = {}) {
    // Route passes the raw query string (is_active); accept camelCase too.
    const isActive = query.is_active !== undefined ? query.is_active : query.isActive;
    if (!SecurityUtils.isValidUUID(productUuid)) {
      const err = new Error('অবৈধ পণ্য আইডি'); err.statusCode = 400; throw err;
    }
    // Verify product belongs to tenant
    const prodCheck = await SafeQuery.execute(
      `SELECT product_uuid FROM catalog.products WHERE tenant_uuid=$1 AND product_uuid=$2`,
      [tenantUuid, productUuid]
    );
    if (!prodCheck.rows[0]) { const err = new Error('পণ্য পাওয়া যায়নি'); err.statusCode = 404; throw err; }

    const params = [productUuid];
    const conditions = ['v.product_uuid = $1'];
    if (isActive !== undefined) {
      params.push(isActive === 'true' || isActive === true);
      conditions.push(`v.is_active = $${params.length}`);
    }

    const result = await SafeQuery.execute(
      `SELECT v.variant_uuid, v.variant_name, v.sku, v.barcode,
              v.cost_price, v.selling_price, v.variant_attributes,
              v.expiry_date, v.batch_number, v.is_active, v.created_at
       FROM catalog.product_variants v
       WHERE ${conditions.join(' AND ')}
       ORDER BY v.created_at`,
      params
    );
    return result.rows;
  }

  async getVariant(tenantUuid, productUuid, variantUuid) {
    if (!SecurityUtils.isValidUUID(variantUuid)) {
      const err = new Error('অবৈধ ভেরিয়েন্ট আইডি'); err.statusCode = 400; throw err;
    }
    const result = await SafeQuery.execute(
      `SELECT v.*
       FROM catalog.product_variants v
       JOIN catalog.products p ON p.product_uuid = v.product_uuid
       WHERE p.tenant_uuid=$1 AND v.product_uuid=$2 AND v.variant_uuid=$3`,
      [tenantUuid, productUuid, variantUuid]
    );
    if (!result.rows[0]) { const err = new Error('ভেরিয়েন্ট পাওয়া যায়নি'); err.statusCode = 404; throw err; }
    return result.rows[0];
  }

  async createVariant(tenantUuid, productUuid, data) {
    if (!SecurityUtils.isValidUUID(productUuid)) {
      const err = new Error('অবৈধ পণ্য আইডি'); err.statusCode = 400; throw err;
    }
    const variantName = SecurityUtils.sanitizeString(data.variant_name || '');
    if (!variantName) { const err = new Error('ভেরিয়েন্টের নাম প্রয়োজন'); err.statusCode = 400; throw err; }
    const sku = SecurityUtils.sanitizeString(data.sku || '');
    if (!sku) { const err = new Error('SKU প্রয়োজন'); err.statusCode = 400; throw err; }
    if (Number(data.selling_price) <= 0) {
      const err = new Error('বিক্রয় মূল্য শূন্যের বেশি হতে হবে'); err.statusCode = 400; throw err;
    }

    // Verify product belongs to tenant
    const prodCheck = await SafeQuery.execute(
      `SELECT product_uuid FROM catalog.products WHERE tenant_uuid=$1 AND product_uuid=$2`,
      [tenantUuid, productUuid]
    );
    if (!prodCheck.rows[0]) { const err = new Error('পণ্য পাওয়া যায়নি'); err.statusCode = 404; throw err; }

    let attributes = {};
    if (data.variant_attributes) {
      try { attributes = typeof data.variant_attributes === 'string' ? JSON.parse(data.variant_attributes) : data.variant_attributes; }
      catch { const err = new Error('variant_attributes অবৈধ JSON'); err.statusCode = 400; throw err; }
    }

    const result = await SafeQuery.execute(
      `INSERT INTO catalog.product_variants
         (product_uuid, variant_name, sku, barcode, cost_price, selling_price,
          variant_attributes, expiry_date, batch_number)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING *`,
      [
        productUuid, variantName, sku,
        SecurityUtils.sanitizeString(data.barcode || '') || null,
        Number(data.cost_price) || 0,
        Number(data.selling_price),
        JSON.stringify(attributes),
        data.expiry_date || null,
        SecurityUtils.sanitizeString(data.batch_number || '') || null,
      ]
    );
    return result.rows[0];
  }

  async updateVariant(tenantUuid, productUuid, variantUuid, data) {
    if (!SecurityUtils.isValidUUID(variantUuid)) {
      const err = new Error('অবৈধ ভেরিয়েন্ট আইডি'); err.statusCode = 400; throw err;
    }
    const fields = [];
    const params = [tenantUuid, productUuid, variantUuid];

    if (data.variant_name !== undefined) {
      params.push(SecurityUtils.sanitizeString(data.variant_name));
      fields.push(`variant_name = $${params.length}`);
    }
    if (data.sku !== undefined) {
      params.push(SecurityUtils.sanitizeString(data.sku));
      fields.push(`sku = $${params.length}`);
    }
    if (data.barcode !== undefined) {
      params.push(SecurityUtils.sanitizeString(data.barcode) || null);
      fields.push(`barcode = $${params.length}`);
    }
    if (data.cost_price !== undefined) {
      params.push(Number(data.cost_price));
      fields.push(`cost_price = $${params.length}`);
    }
    if (data.selling_price !== undefined) {
      params.push(Number(data.selling_price));
      fields.push(`selling_price = $${params.length}`);
    }
    if (data.variant_attributes !== undefined) {
      let attrs = data.variant_attributes;
      if (typeof attrs === 'string') { try { attrs = JSON.parse(attrs); } catch { attrs = {} } }
      params.push(JSON.stringify(attrs));
      fields.push(`variant_attributes = $${params.length}`);
    }
    if (data.is_active !== undefined) {
      params.push(Boolean(data.is_active));
      fields.push(`is_active = $${params.length}`);
    }
    if (data.expiry_date !== undefined) {
      params.push(data.expiry_date || null);
      fields.push(`expiry_date = $${params.length}`);
    }
    if (data.batch_number !== undefined) {
      params.push(SecurityUtils.sanitizeString(data.batch_number) || null);
      fields.push(`batch_number = $${params.length}`);
    }
    if (!fields.length) { const err = new Error('আপডেট করার জন্য কোনো ডেটা নেই'); err.statusCode = 400; throw err; }
    fields.push('updated_at = CURRENT_TIMESTAMP');

    const result = await SafeQuery.execute(
      `UPDATE catalog.product_variants v
       SET ${fields.join(', ')}
       FROM catalog.products p
       WHERE p.product_uuid = v.product_uuid
         AND p.tenant_uuid = $1
         AND v.product_uuid = $2
         AND v.variant_uuid = $3
       RETURNING v.*`,
      params
    );
    if (!result.rows[0]) { const err = new Error('ভেরিয়েন্ট পাওয়া যায়নি'); err.statusCode = 404; throw err; }
    return result.rows[0];
  }

  async deleteVariant(tenantUuid, productUuid, variantUuid) {
    if (!SecurityUtils.isValidUUID(variantUuid)) {
      const err = new Error('অবৈধ ভেরিয়েন্ট আইডি'); err.statusCode = 400; throw err;
    }
    const result = await SafeQuery.execute(
      `DELETE FROM catalog.product_variants v
       USING catalog.products p
       WHERE p.product_uuid = v.product_uuid
         AND p.tenant_uuid = $1 AND v.product_uuid = $2 AND v.variant_uuid = $3`,
      [tenantUuid, productUuid, variantUuid]
    );
    if (result.rowCount === 0) { const err = new Error('ভেরিয়েন্ট পাওয়া যায়নি'); err.statusCode = 404; throw err; }
  }

  async getVariationTemplates(businessTypeUuid) {
    if (!businessTypeUuid) return [];
    const result = await SafeQuery.execute(
      `SELECT template_uuid, variation_name, variation_name_bn, variation_type,
              display_order, is_required, default_values
       FROM catalog.product_variation_templates
       WHERE business_type_uuid=$1 AND is_active=true
       ORDER BY display_order, variation_name`,
      [businessTypeUuid]
    );
    return result.rows;
  }
}

module.exports = new VariantModel();
