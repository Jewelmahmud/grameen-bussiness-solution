/**
 * Live alerts of one business, worked out from the records when asked. Nothing is stored and there is no
 * read or unread: an item goes away when what caused it does.
 */
const { alertOf } = require('../notifications/alertRules');
const ApprovalModel = require('./ApprovalModel');
const InventoryModel = require('./InventoryModel');
const BatchExpiryModel = require('./BatchExpiryModel');
const CustomerDuesModel = require('./CustomerDuesModel');
const PurchasingModel = require('./PurchasingModel');
const SupplierBillModel = require('./SupplierBillModel');
const { todayInDhaka } = require('../warranty/warrantyRules');

const taka = (v) => `৳${Number(v || 0).toLocaleString('bn-BD', { maximumFractionDigits: 2 })}`;
const number = (v) => Number(v || 0).toLocaleString('bn-BD', { maximumFractionDigits: 3 });

/** Each source answers one line per thing that needs attention. */
const SOURCES = {
  async approvals(scope) {
    const waiting = await ApprovalModel.list(scope, { status: 'pending', limit: 200 });
    return waiting.map((r) => r.summary || r.subject_number || '');
  },

  async low_stock(scope) {
    const rows = await InventoryModel.listLowStockAlerts(scope);
    return rows.map((r) => `${r.product_name} (${number(r.available_quantity)})`);
  },

  async customer_overdue(scope) {
    const report = await CustomerDuesModel.ageingReport(scope);
    return report.items.filter((c) => Number(c.overdue) > 0).map((c) => `${c.name} · ${taka(c.overdue)}`);
  },

  /** Suppliers with an order past its due date, or with a bill that has fallen due while money is still owed. */
  async supplier_due(scope) {
    const [balances, bills] = await Promise.all([
      PurchasingModel.listSupplierBalances(scope),
      SupplierBillModel.list(scope, { limit: 500 }),
    ]);
    const today = todayInDhaka();
    const billed = new Set(bills
      .filter((b) => b.status !== 'cancelled' && b.due_date && b.due_date <= today)
      .map((b) => b.supplier_uuid));
    return balances.items
      .filter((s) => Number(s.total) > 0 && (Number(s.overdue) > 0 || billed.has(s.supplier_uuid)))
      .map((s) => `${s.name} · ${taka(Number(s.overdue) > 0 ? s.overdue : s.total)}`);
  },

  async expiring_batches(scope) {
    const { items } = await BatchExpiryModel.listBatches(scope, { status: 'all', days: 30 });
    return items
      .filter((b) => Number(b.quantity) > 0 && (b.status === 'expired' || b.status === 'expiring_soon'))
      .map((b) => `${b.product_name} · ${b.batch_number}`);
  },
};

class AlertModel {
  /**
   * @param {string[]} types the kinds this person may see
   * @returns {Promise<{total: number, items: object[], failed: string[]}>}
   */
  async collect(scope, types) {
    const results = await Promise.all(types.map(async (type) => {
      try {
        return { type, lines: await SOURCES[type](scope) };
      } catch (error) {
        console.error(`[alerts] ${type}:`, error.message);
        return { type, failed: true };
      }
    }));
    const items = results
      .filter((r) => !r.failed && r.lines.length > 0)
      .map(({ type, lines }) => {
        const { title, path } = alertOf(type);
        return { type, title, path, count: lines.length, samples: lines.filter(Boolean).slice(0, 3) };
      });
    return {
      total: items.reduce((sum, i) => sum + i.count, 0),
      items,
      failed: results.filter((r) => r.failed).map((r) => r.type),
    };
  }
}

module.exports = new AlertModel();
