const SafeQuery = require('../utils/safeQuery');
const ApprovalModel = require('./ApprovalModel');
const SecurityUtils = require('../utils/security');
const Bookkeeper = require('../finance/bookkeeper');
const { nextFinanceNumber, ensurePaymentMethod } = require('../finance/financeHelpers');
const { planSupplierAdvance, planAdvanceApplication } = require('../purchasing/advanceRules');
const { payableOf, round2 } = require('../purchasing/purchaseRules');
const { orderCredits, payableCap } = require('../purchasing/payables');
const { todayInDhaka } = require('../warranty/warrantyRules');
const { assertScope } = require('../utils/businessScope');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const text = (value, maxLength) => (value ? SecurityUtils.sanitizeString(String(value), { maxLength }) : null);

/** Advance paid minus advance already used, for one supplier of one business. */
const BALANCE_SQL = `SELECT
    COALESCE((SELECT SUM(p.amount) FROM finance.payments p
              WHERE p.tenant_uuid = $1 AND p.business_uuid = $2 AND p.supplier_uuid = $3
                AND p.payment_type = 'paid' AND p.reference_type = 'supplier_advance'), 0)
  - COALESCE((SELECT SUM(a.amount) FROM purchasing.advance_applications a
              WHERE a.tenant_uuid = $1 AND a.business_uuid = $2 AND a.supplier_uuid = $3), 0) AS available`;

/** Locks the supplier so two applications of the same advance run one after the other. */
const LOCK_SUPPLIER = `SELECT supplier_uuid FROM purchasing.suppliers
   WHERE tenant_uuid = $1 AND business_uuid = $2 AND supplier_uuid = $3 FOR UPDATE`;

class SupplierAdvanceModel {
  /** Money paid to a supplier before the goods arrive. */
  async create(scope, supplierUuid, body = {}, userId = null, { actor = null } = {}) {
    assertScope(scope);
    // A bad request never opens a transaction.
    if (!SecurityUtils.isValidUUID(supplierUuid)) throw fail(400, 'অবৈধ সাপ্লায়ার আইডি');
    planSupplierAdvance(body, { today: todayInDhaka() });
    return SafeQuery.transaction((client) => this.createIn(client, scope, supplierUuid, body, userId, actor));
  }

  /** The advance on the caller's transaction (also used when an approval records it); may wait for approval. */
  async createIn(client, scope, supplierUuid, body = {}, userId = null, actor = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(supplierUuid)) throw fail(400, 'অবৈধ সাপ্লায়ার আইডি');
    const plan = planSupplierAdvance(body, { today: todayInDhaka() });
    const key = [tenantUuid, businessUuid, supplierUuid];

    const supplier = await client.query(LOCK_SUPPLIER, key);
    if (!supplier.rows[0]) throw fail(404, 'সরবরাহকারী পাওয়া যায়নি');

    const waiting = await ApprovalModel.queueIn(client, scope, {
      kind: 'supplier_payment', actor, amount: plan.amount, userId, summary: 'সরবরাহকারীকে অগ্রিম',
      payload: {
        type: 'advance', supplier_uuid: supplierUuid, amount: plan.amount, method: plan.method,
        payment_date: body.payment_date || null, transaction_id: body.transaction_id || null, notes: body.notes || null,
      },
    });
    if (waiting) return waiting;

    const methodUuid = await ensurePaymentMethod(client, scope, plan.method);
    const number = await nextFinanceNumber(client, scope, 'payments', 'PAY');
    const res = await client.query(
      `INSERT INTO finance.payments
         (tenant_uuid, business_uuid, payment_number, payment_type, reference_type, reference_uuid, supplier_uuid,
          payment_date, amount, payment_method_uuid, transaction_id, notes, created_by_uuid)
       VALUES ($1, $2, $3, 'paid', 'supplier_advance', $4, $4, $5::date, $6, $7, $8, $9, $10)
       RETURNING payment_uuid`,
      [tenantUuid, businessUuid, number, supplierUuid, plan.date, plan.amount, methodUuid,
        text(body.transaction_id, 100), text(body.notes, 1000), userId || null],
    );
    const paymentUuid = res.rows[0].payment_uuid;
    await Bookkeeper.recordSupplierAdvance(client, scope, {
      paymentUuid, number, amount: plan.amount, method: plan.method, date: plan.date, userId,
    });
    const balance = await client.query(BALANCE_SQL, key);
    return {
      payment_uuid: paymentUuid,
      payment_number: number,
      payment_date: plan.date,
      supplier_uuid: supplierUuid,
      amount: plan.amount,
      method: plan.method,
      advance_balance: round2(Number(balance.rows[0]?.available || 0)),
    };
  }

  /** The advance left with a supplier and the advances paid. */
  async summary(scope, supplierUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(supplierUuid)) throw fail(400, 'অবৈধ সাপ্লায়ার আইডি');
    const key = [tenantUuid, businessUuid, supplierUuid];
    const supplier = await SafeQuery.execute(
      `SELECT supplier_uuid FROM purchasing.suppliers
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND supplier_uuid = $3`,
      key,
    );
    if (!supplier.rows[0]) throw fail(404, 'সরবরাহকারী পাওয়া যায়নি');
    const [balance, advances] = await Promise.all([
      SafeQuery.execute(BALANCE_SQL, key),
      SafeQuery.execute(
        `SELECT p.payment_number, p.payment_date::text AS payment_date, p.amount, p.notes
         FROM finance.payments p
         WHERE p.tenant_uuid = $1 AND p.business_uuid = $2 AND p.supplier_uuid = $3
           AND p.payment_type = 'paid' AND p.reference_type = 'supplier_advance'
         ORDER BY p.payment_date DESC, p.id DESC
         LIMIT 100`,
        key,
      ),
    ]);
    return {
      supplier_uuid: supplierUuid,
      advance_balance: round2(Number(balance.rows[0]?.available || 0)),
      advances: advances.rows.map((r) => ({ ...r, amount: Number(r.amount) })),
    };
  }

  /** Use (part of) the supplier's advance to pay a purchase order. No money moves. */
  async apply(scope, poUuid, body = {}, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(poUuid)) throw fail(400, 'অবৈধ ক্রয় আদেশ আইডি');

    return SafeQuery.transaction(async (client) => {
      const poRes = await client.query(
        `SELECT * FROM purchasing.purchase_orders WHERE tenant_uuid=$1 AND po_uuid=$2 AND business_uuid=$3 FOR UPDATE`,
        [tenantUuid, poUuid, businessUuid],
      );
      const po = poRes.rows[0];
      if (!po) throw fail(404, 'ক্রয় আদেশ পাওয়া যায়নি');
      if (po.status === 'cancelled') throw fail(400, 'বাতিল ক্রয় আদেশে অগ্রিম সমন্বয় করা যাবে না');
      await ApprovalModel.assertNotPending(client, scope, 'purchase_order', poUuid);

      const key = [tenantUuid, businessUuid, po.supplier_uuid];
      await client.query(LOCK_SUPPLIER, key);
      const { returned, debited } = await orderCredits(client, scope, poUuid);
      const cap = await payableCap(client, scope, po.supplier_uuid);
      const balance = await client.query(BALANCE_SQL, key);
      const available = Number(balance.rows[0]?.available || 0);
      const owed = payableOf(po, returned, debited);
      const { amount } = planAdvanceApplication(body, { available, payable: cap === null ? owed : Math.min(owed, cap) });

      const date = todayInDhaka();
      const app = await client.query(
        `INSERT INTO purchasing.advance_applications
           (tenant_uuid, business_uuid, supplier_uuid, po_uuid, amount, applied_date, created_by_uuid)
         VALUES ($1, $2, $3, $4, $5, $6::date, $7)
         RETURNING application_uuid`,
        [tenantUuid, businessUuid, po.supplier_uuid, poUuid, amount, date, userId || null],
      );
      const paid = round2(Number(po.paid_amount) + amount);
      const status = round2(Number(po.total_amount) - returned - debited - paid) <= 0.005 ? 'paid' : 'partial';
      await client.query(
        `UPDATE purchasing.purchase_orders
         SET paid_amount=$3, payment_status=$4::sales.payment_status, updated_at=CURRENT_TIMESTAMP
         WHERE tenant_uuid=$1 AND po_uuid=$2 AND business_uuid=$5`,
        [tenantUuid, poUuid, paid, status, businessUuid],
      );
      await Bookkeeper.recordAdvanceApplication(client, scope, {
        applicationUuid: app.rows[0].application_uuid, number: po.po_number, amount, date, userId,
      });
      return {
        po_uuid: poUuid,
        applied: amount,
        paid_amount: paid,
        payment_status: status,
        advance_balance: round2(available - amount),
      };
    });
  }
}

module.exports = new SupplierAdvanceModel();
