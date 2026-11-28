const SafeQuery = require('../utils/safeQuery');
const { buildCashBook, saleMethodType } = require('../finance/cashBook');
const { isRealDate } = require('../finance/expenseRules');
const { PAYMENT_METHODS } = require('../purchasing/purchaseRules');
const { todayInDhaka } = require('../warranty/warrantyRules');

const { assertScope } = require('../utils/businessScope');

const bad = (message) => { const err = new Error(message); err.statusCode = 400; return err; };

/**
 * Cash book: every real money movement of the tenant, built on read from the source tables.
 *   in : POS/web sale payments, other received payments
 *   out: supplier payments, expenses, refunds on approved sale returns
 * Credit (halkhata) sales move no money and are left out.
 */
class CashBookModel {
  async load(scope, { start, end, method } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const today = todayInDhaka();
    const from = start || `${today.slice(0, 7)}-01`;
    const to = end || today;
    if (!isRealDate(from) || !isRealDate(to)) throw bad('তারিখ অবৈধ (start_date / end_date)');
    if (from > to) throw bad('শুরুর তারিখ শেষ তারিখের পরে হতে পারবে না');
    if (method && !Object.prototype.hasOwnProperty.call(PAYMENT_METHODS, method) && method !== 'other') {
      throw bad('পেমেন্ট পদ্ধতি অবৈধ (method)');
    }

    const result = await SafeQuery.execute(
      `SELECT o.order_date::text AS date, o.payment_method AS method, 'sale' AS kind,
              o.order_number AS ref, 'বিক্রয়' AS description,
              o.paid_amount AS "in", 0 AS "out", o.created_at
       FROM sales.orders o
       WHERE o.tenant_uuid = $1 AND o.business_uuid = $3 AND o.status <> 'cancelled' AND o.paid_amount > 0 AND o.order_date <= $2::date
       UNION ALL
       SELECT r.return_date::text, o.payment_method, 'sale_refund',
              r.return_number, 'বিক্রয় ফেরত',
              0, r.refund_amount, r.created_at
       FROM sales.returns r
       JOIN sales.orders o ON o.order_uuid = r.order_uuid AND o.tenant_uuid = r.tenant_uuid
       WHERE r.tenant_uuid = $1 AND r.business_uuid = $3 AND r.status = 'approved' AND r.refund_amount > 0 AND r.return_date <= $2::date
       UNION ALL
       SELECT p.payment_date::text, pm.type::text,
              CASE WHEN p.reference_type = 'landed_cost' THEN 'landed_cost'
                   WHEN p.payment_type = 'paid' THEN 'supplier_payment' ELSE 'payment_received' END,
              p.payment_number, COALESCE(p.notes, ''),
              CASE WHEN p.payment_type = 'paid' THEN 0 ELSE p.amount END,
              CASE WHEN p.payment_type = 'paid' THEN p.amount ELSE 0 END,
              p.created_at
       FROM finance.payments p
       JOIN finance.payment_methods pm ON pm.payment_method_uuid = p.payment_method_uuid
       WHERE p.tenant_uuid = $1 AND p.business_uuid = $3 AND p.payment_type <> 'writeoff' AND p.payment_date <= $2::date
       UNION ALL
       SELECT e.expense_date::text, COALESCE(pm.type::text, 'cash'), 'expense',
              e.expense_number, COALESCE(NULLIF(e.description, ''), ec.name, 'খরচ'),
              0, e.amount, e.created_at
       FROM finance.expenses e
       LEFT JOIN finance.payment_methods pm ON pm.payment_method_uuid = e.payment_method_uuid
       LEFT JOIN finance.expense_categories ec ON ec.category_uuid = e.category_uuid
       WHERE e.tenant_uuid = $1 AND e.business_uuid = $3 AND e.expense_date <= $2::date`,
      [tenantUuid, to, businessUuid],
    );

    const entries = [];
    for (const r of result.rows) {
      const isSaleSide = r.kind === 'sale' || r.kind === 'sale_refund';
      const type = isSaleSide ? saleMethodType(r.method) : r.method;
      if (!type) continue;
      entries.push({
        date: r.date, method: type, kind: r.kind, ref: r.ref, description: r.description,
        in: Number(r.in), out: Number(r.out), created_at: r.created_at,
      });
    }
    return buildCashBook(entries, { start: from, end: to, method: method || undefined });
  }
}

module.exports = new CashBookModel();
