const SafeQuery = require('./safeQuery');
const SecurityUtils = require('./security');

/**
 * Finds which tenant owns a catalog row, so routes can refuse to act on
 * rows that belong to another tenant.
 */
const RESOURCES = {
  product: { table: 'catalog.products', column: 'product_uuid', idType: 'uuid' },
  brand: { table: 'catalog.brands', column: 'brand_uuid', idType: 'uuid' },
  category: { table: 'catalog.categories', column: 'category_uuid', idType: 'uuid' },
  unit: { table: 'catalog.units', column: 'unit_uuid', idType: 'uuid' },
  unitConversion: { table: 'catalog.unit_conversions', column: 'id', idType: 'integer' },
};

class CatalogOwnership {
  /**
   * @param {'product'|'brand'|'category'|'unit'|'unitConversion'} resource
   * @param {string} id
   * @returns {Promise<string|null>} tenant_uuid of the row, or null if it does not exist
   */
  static async ownerTenant(resource, id) {
    const def = RESOURCES[resource];
    if (!def) {
      throw new Error(`Unknown catalog resource: ${resource}`);
    }

    let value;
    if (def.idType === 'uuid') {
      if (!SecurityUtils.isValidUUID(id)) return null;
      value = id;
    } else {
      if (!/^\d+$/.test(String(id))) return null;
      value = Number(id);
    }

    const result = await SafeQuery.execute(
      `SELECT tenant_uuid FROM ${def.table} WHERE ${def.column} = $1 LIMIT 1`,
      [value],
    );
    return result.rows[0]?.tenant_uuid || null;
  }
}

module.exports = CatalogOwnership;
