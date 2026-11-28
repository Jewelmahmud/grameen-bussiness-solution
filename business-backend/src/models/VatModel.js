const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const { assertScope } = require('../utils/businessScope');
const { planRange } = require('../finance/ledgerReports');
const { isSaleSql } = require('../sales/salesDocRules');
const { todayInDhaka } = require('../warranty/warrantyRules');
const { summarizeVatPeriod, buildMushak63 } = require('../finance/vatRules');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });

class VatModel {
  static async _loadBusiness(tenantUuid, businessUuid) {
    const [bizRes, setRes] = await Promise.all([
      SafeQuery.execute(
        `SELECT business_uuid, business_name, business_name_en, tin_number, address, phone
         FROM business.businesses WHERE tenant_uuid = $1 AND business_uuid = $2 LIMIT 1`,
        [tenantUuid, businessUuid],
      ),
      SafeQuery.execute(
        `SELECT enable_vat, vat_percentage, receipt_header, receipt_footer
         FROM core.tenant_settings WHERE tenant_uuid = $1 LIMIT 1`,
        [tenantUuid],
      ),
    ]);
    return {
      business: bizRes.rows[0] || {},
      settings: setRes.rows[0] || {},
    };
  }

  static async getVatSummary(scope, range = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const { start, end } = planRange(range, todayInDhaka());

    const [{ business }, salesRes, itemRes, poRes] = await Promise.all([
      this._loadBusiness(tenantUuid, businessUuid),
      SafeQuery.execute(
        `SELECT order_uuid, subtotal, tax_amount, total_amount
         FROM sales.orders
         WHERE tenant_uuid = $1 AND business_uuid = $2
           AND status <> 'cancelled'
           AND ${isSaleSql('')}
           AND order_date BETWEEN $3::date AND $4::date`,
        [tenantUuid, businessUuid, start, end],
      ),
      SafeQuery.execute(
        `SELECT oi.order_uuid, oi.subtotal, COALESCE(oi.tax_percentage, 0) AS tax_percentage,
                oi.unit_price, oi.quantity
         FROM sales.order_items oi
         JOIN sales.orders o ON o.order_uuid = oi.order_uuid
         WHERE o.tenant_uuid = $1 AND o.business_uuid = $2
           AND o.status <> 'cancelled'
           AND ${isSaleSql('o')}
           AND o.order_date BETWEEN $3::date AND $4::date`,
        [tenantUuid, businessUuid, start, end],
      ),
      SafeQuery.execute(
        `SELECT po_uuid, subtotal, tax_amount, total_amount
         FROM purchasing.purchase_orders
         WHERE tenant_uuid = $1 AND business_uuid = $2
           AND status <> 'cancelled'
           AND purchase_date BETWEEN $3::date AND $4::date`,
        [tenantUuid, businessUuid, start, end],
      ),
    ]);

    const itemsByOrder = new Map();
    for (const row of itemRes.rows) {
      if (!itemsByOrder.has(row.order_uuid)) itemsByOrder.set(row.order_uuid, []);
      itemsByOrder.get(row.order_uuid).push(row);
    }

    const sales = salesRes.rows.map((s) => ({
      ...s,
      items: itemsByOrder.get(s.order_uuid) || [],
    }));

    return summarizeVatPeriod({
      business,
      sales,
      purchases: poRes.rows,
      period: { start_date: start, end_date: end },
    });
  }

  static async getMushak63(scope, orderUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(String(orderUuid || ''))) throw fail(400, 'অবৈধ অর্ডার UUID');

    const [{ business, settings }, orderRes, itemRes] = await Promise.all([
      this._loadBusiness(tenantUuid, businessUuid),
      SafeQuery.execute(
        `SELECT o.order_uuid, o.order_number, o.order_date::text AS order_date,
                o.subtotal, o.discount_amount, o.tax_amount, o.total_amount, o.notes,
                NULLIF(concat_ws(' ', uc.first_name, uc.last_name), '') AS customer_name,
                uc.phone AS customer_phone,
                NULL::text AS customer_address
         FROM sales.orders o
         LEFT JOIN core.user_cache uc ON uc.user_uuid = o.customer_uuid
         WHERE o.tenant_uuid = $1 AND o.business_uuid = $2 AND o.order_uuid = $3
         LIMIT 1`,
        [tenantUuid, businessUuid, orderUuid],
      ),
      SafeQuery.execute(
        `SELECT oi.product_uuid, oi.quantity, oi.unit_price, oi.tax_percentage, oi.subtotal, oi.total,
                p.name AS product_name, p.sku
         FROM sales.order_items oi
         LEFT JOIN catalog.products p ON p.product_uuid = oi.product_uuid
         WHERE oi.order_uuid = $1
         ORDER BY oi.id`,
        [orderUuid],
      ),
    ]);

    const order = orderRes.rows[0];
    if (!order) throw fail(404, 'বিক্রয় চালান পাওয়া যায়নি');

    if (!order.customer_name && order.notes) {
      const idx = order.notes.indexOf('[customer]');
      if (idx !== -1) {
        try {
          const parsed = JSON.parse(order.notes.slice(idx + 10).trim().split('\n')[0]);
          if (parsed?.name) order.customer_name = parsed.name;
          if (parsed?.phone) order.customer_phone = parsed.phone;
        } catch { /* ignore */ }
      }
    }

    return buildMushak63({ business, order, items: itemRes.rows, settings });
  }
}

module.exports = VatModel;
