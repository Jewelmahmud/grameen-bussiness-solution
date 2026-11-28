const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const { assertScope } = require('../utils/businessScope');
const { todayInDhaka } = require('../warranty/warrantyRules');
const { round2, payableOf, PAYMENT_METHODS } = require('../purchasing/purchaseRules');
const { planDebitNote, planLandedCost, allocateLandedCost, planCostRaise } = require('../purchasing/purchaseExtraRules');
const { orderCredits, supplierOwed } = require('../purchasing/payables');
const { nextFinanceNumber, ensurePaymentMethod } = require('../finance/financeHelpers');
const Bookkeeper = require('../finance/bookkeeper');
const ApprovalModel = require('./ApprovalModel');

function httpErr(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

class PurchaseExtraModel {
  static async listDebitNotes(scope, { supplierUuid } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const conds = ['dn.tenant_uuid = $1', 'dn.business_uuid = $2'];
    if (supplierUuid && SecurityUtils.isValidUUID(supplierUuid)) {
      params.push(supplierUuid);
      conds.push(`dn.supplier_uuid = $${params.length}`);
    }
    const res = await SafeQuery.execute(
      `SELECT dn.debit_note_uuid, dn.debit_note_number, dn.supplier_uuid, s.name AS supplier_name,
              dn.po_uuid, po.po_number, dn.debit_date::text AS debit_date,
              dn.amount, dn.reason, dn.status, dn.created_at
       FROM purchasing.debit_notes dn
       JOIN purchasing.suppliers s ON s.supplier_uuid = dn.supplier_uuid
       LEFT JOIN purchasing.purchase_orders po ON po.po_uuid = dn.po_uuid
       WHERE ${conds.join(' AND ')}
       ORDER BY dn.debit_date DESC, dn.created_at DESC`,
      params,
    );
    return res.rows;
  }

  static async createDebitNote(scope, data = {}, userUuid = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const plan = planDebitNote(data, { today: todayInDhaka() });
    if (!SecurityUtils.isValidUUID(plan.supplierUuid)) throw httpErr('অবৈধ সরবরাহকারী UUID', 400);

    if (plan.poUuid && !SecurityUtils.isValidUUID(plan.poUuid)) throw httpErr('অবৈধ ক্রয় আদেশ UUID', 400);

    return SafeQuery.transaction(async (client) => {
      // The order first, then the supplier: the same locking order as applying an advance.
      let po = null;
      if (plan.poUuid) {
        po = (await client.query(
          `SELECT po_uuid, supplier_uuid, status::text AS status, total_amount, paid_amount
           FROM purchasing.purchase_orders WHERE tenant_uuid = $1 AND business_uuid = $2 AND po_uuid = $3 FOR UPDATE`,
          [tenantUuid, businessUuid, plan.poUuid],
        )).rows[0];
        if (!po) throw httpErr('ক্রয় আদেশ পাওয়া যায়নি', 404);
      }
      const sRes = await client.query(
        `SELECT supplier_uuid FROM purchasing.suppliers WHERE tenant_uuid = $1 AND business_uuid = $2 AND supplier_uuid = $3 FOR UPDATE`,
        [tenantUuid, businessUuid, plan.supplierUuid],
      );
      if (!sRes.rows[0]) throw httpErr('সরবরাহকারী পাওয়া যায়নি', 404);

      let limit = await supplierOwed(client, scope, plan.supplierUuid);
      if (po) {
        if (po.supplier_uuid !== plan.supplierUuid) throw httpErr('ক্রয় আদেশটি এই সরবরাহকারীর নয়', 400);
        if (po.status === 'cancelled') throw httpErr('বাতিল ক্রয় আদেশে ডেবিট নোট করা যাবে না', 400);
        await ApprovalModel.assertNotPending(client, scope, 'purchase_order', po.po_uuid);
        const { returned, debited } = await orderCredits(client, scope, po.po_uuid);
        limit = Math.min(limit, payableOf(po, returned, debited));
      }
      if (plan.amount > limit + 0.005) throw httpErr(`ডেবিট নোট বাকির চেয়ে বেশি হতে পারে না (more than owed): বাকি ${limit}`, 400);
      const poUuid = po ? po.po_uuid : null;

      const month = todayInDhaka().slice(0, 7).replace('-', '');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`purchasing.debit_notes:${tenantUuid}:${businessUuid}`]);
      const cnt = await client.query(
        `SELECT COUNT(*) AS cnt FROM purchasing.debit_notes WHERE tenant_uuid = $1 AND business_uuid = $2`,
        [tenantUuid, businessUuid],
      );
      const dnNumber = `DN-${month}-${String(Number(cnt.rows[0]?.cnt || 0) + 1).padStart(4, '0')}`;

      const res = await client.query(
        `INSERT INTO purchasing.debit_notes
           (tenant_uuid, business_uuid, debit_note_number, supplier_uuid, po_uuid, debit_date, amount, reason, status, created_by_uuid)
         VALUES ($1,$2,$3,$4,$5,$6::date,$7,$8,'issued',$9)
         RETURNING debit_note_uuid, debit_note_number, supplier_uuid, po_uuid,
                   debit_date::text AS debit_date, amount, reason, status, created_at`,
        [tenantUuid, businessUuid, dnNumber, plan.supplierUuid, poUuid, plan.debitDate, plan.amount, plan.reason, userUuid || null],
      );
      const note = res.rows[0];
      // Booked in the same transaction (only for tenants with accounting).
      await Bookkeeper.recordDebitNote(client, scope, { note, userId: userUuid || null });
      return note;
    });
  }

  /** Cancels a debit note: it stops counting against the supplier and its book entry is reversed. */
  static async cancelDebitNote(scope, debitNoteUuid, userUuid = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(debitNoteUuid)) throw httpErr('অবৈধ ডেবিট নোট UUID', 400);
    return SafeQuery.transaction(async (client) => {
      const note = (await client.query(
        `SELECT debit_note_uuid, debit_note_number, amount, status, debit_date::text AS debit_date
         FROM purchasing.debit_notes WHERE tenant_uuid = $1 AND business_uuid = $2 AND debit_note_uuid = $3 FOR UPDATE`,
        [tenantUuid, businessUuid, debitNoteUuid],
      )).rows[0];
      if (!note) throw httpErr('ডেবিট নোট পাওয়া যায়নি', 404);
      if (note.status === 'cancelled') throw httpErr('ডেবিট নোটটি আগেই বাতিল করা হয়েছে', 409);
      await client.query(
        `UPDATE purchasing.debit_notes SET status = 'cancelled'
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND debit_note_uuid = $3`,
        [tenantUuid, businessUuid, debitNoteUuid],
      );
      await Bookkeeper.reverseDebitNote(client, scope, { note, userId: userUuid || null });
      return { debit_note_uuid: debitNoteUuid, status: 'cancelled' };
    });
  }

  static async listLandedCosts(scope, poUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(poUuid)) throw httpErr('অবৈধ ক্রয় আদেশ UUID', 400);

    const [poRes, costRes, itemRes] = await Promise.all([
      SafeQuery.execute(
        `SELECT po_uuid, po_number FROM purchasing.purchase_orders WHERE tenant_uuid = $1 AND business_uuid = $2 AND po_uuid = $3 LIMIT 1`,
        [tenantUuid, businessUuid, poUuid],
      ),
      SafeQuery.execute(
        `SELECT landed_cost_uuid, cost_type, amount, allocation_method, notes, created_at, method, allocation
         FROM purchasing.landed_costs
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND po_uuid = $3
         ORDER BY created_at ASC`,
        [tenantUuid, businessUuid, poUuid],
      ),
      SafeQuery.execute(
        `SELECT poi.product_uuid, COALESCE(p.name, 'পণ্য') AS product_name,
                poi.quantity, poi.unit_cost
         FROM purchasing.purchase_order_items poi
         LEFT JOIN catalog.products p ON p.product_uuid = poi.product_uuid
         WHERE poi.po_uuid = $1 ORDER BY poi.id`,
        [poUuid],
      ),
    ]);
    if (!poRes.rows[0]) throw httpErr('ক্রয় আদেশ পাওয়া যায়নি', 404);

    const costs = costRes.rows;
    const totalLanded = round2(costs.reduce((s, c) => s + Number(c.amount || 0), 0));
    const method = costs[0]?.allocation_method || 'by_value';
    const allocation = allocateLandedCost(itemRes.rows, totalLanded, method);
    return { po: poRes.rows[0], total_landed_cost: totalLanded, costs, allocation };
  }

  /**
   * Records money paid to bring in an order's goods (transport, duty ...): a payment, a raise of the
   * products' cost price spread over the stock now on hand, and the book entry, in one transaction.
   */
  static async addLandedCost(scope, poUuid, data = {}, userUuid = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(poUuid)) throw httpErr('অবৈধ ক্রয় আদেশ UUID', 400);
    const plan = planLandedCost(data);
    const method = data.method || data.payment_method;
    if (!Object.prototype.hasOwnProperty.call(PAYMENT_METHODS, method)) {
      throw httpErr('টাকা কীভাবে দেওয়া হয়েছে তা বেছে নিন (payment method)', 400);
    }

    return SafeQuery.transaction(async (client) => {
      const po = (await client.query(
        `SELECT po_uuid, po_number, status::text AS status
         FROM purchasing.purchase_orders WHERE tenant_uuid = $1 AND business_uuid = $2 AND po_uuid = $3 FOR UPDATE`,
        [tenantUuid, businessUuid, poUuid],
      )).rows[0];
      if (!po) throw httpErr('ক্রয় আদেশ পাওয়া যায়নি', 404);
      if (po.status === 'cancelled') throw httpErr('বাতিল ক্রয় আদেশে খরচ যোগ করা যাবে না', 400);
      await ApprovalModel.assertNotPending(client, scope, 'purchase_order', poUuid);

      const received = (await client.query(
        `SELECT poi.product_uuid, COALESCE(MAX(p.name), 'পণ্য') AS product_name,
                SUM(poi.received_quantity) AS quantity,
                COALESCE(SUM(poi.received_quantity * poi.unit_cost) / NULLIF(SUM(poi.received_quantity), 0), 0) AS unit_cost
         FROM purchasing.purchase_order_items poi
         LEFT JOIN catalog.products p ON p.product_uuid = poi.product_uuid
         WHERE poi.po_uuid = $1
         GROUP BY poi.product_uuid
         ORDER BY MIN(poi.id)`,
        [poUuid],
      )).rows.filter((r) => Number(r.quantity) > 0);
      if (!received.length) throw httpErr('পণ্য গ্রহণের পরই ল্যান্ডেড কস্ট যোগ করা যায়', 400);

      const ids = received.map((r) => r.product_uuid);
      const products = (await client.query(
        `SELECT product_uuid, cost_price FROM catalog.products
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND product_uuid = ANY($3::uuid[]) FOR UPDATE`,
        [tenantUuid, businessUuid, ids],
      )).rows;
      const stock = (await client.query(
        `SELECT product_uuid, SUM(quantity) AS on_hand FROM inventory.stock
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND product_uuid = ANY($3::uuid[])
         GROUP BY product_uuid`,
        [tenantUuid, businessUuid, ids],
      )).rows;
      const lines = received.map((r) => ({
        ...r,
        cost_price: products.find((p) => p.product_uuid === r.product_uuid)?.cost_price || 0,
        on_hand: stock.find((s) => s.product_uuid === r.product_uuid)?.on_hand || 0,
      }));
      const allocation = planCostRaise(lines, plan.amount, plan.allocationMethod);

      const cost = (await client.query(
        `INSERT INTO purchasing.landed_costs
           (tenant_uuid, business_uuid, po_uuid, cost_type, amount, allocation_method, notes, created_by_uuid, method, allocation)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)
         RETURNING landed_cost_uuid, po_uuid, cost_type, amount, allocation_method, notes, created_at, method`,
        [tenantUuid, businessUuid, poUuid, plan.costType, plan.amount, plan.allocationMethod, plan.notes,
          userUuid || null, method, JSON.stringify(allocation)],
      )).rows[0];

      const methodUuid = await ensurePaymentMethod(client, scope, method);
      const number = await nextFinanceNumber(client, scope, 'payments', 'PAY');
      const date = todayInDhaka();
      const payment = (await client.query(
        `INSERT INTO finance.payments
           (tenant_uuid, business_uuid, payment_number, payment_type, reference_type, reference_uuid,
            payment_date, amount, payment_method_uuid, notes, created_by_uuid)
         VALUES ($1, $2, $3, 'paid', 'landed_cost', $4, $5::date, $6, $7, $8, $9)
         RETURNING payment_uuid`,
        [tenantUuid, businessUuid, number, cost.landed_cost_uuid, date, plan.amount, methodUuid,
          `ল্যান্ডেড কস্ট: ${po.po_number}`, userUuid || null],
      )).rows[0];
      await client.query(
        'UPDATE purchasing.landed_costs SET payment_uuid = $1 WHERE landed_cost_uuid = $2',
        [payment.payment_uuid, cost.landed_cost_uuid],
      );
      for (const line of allocation) {
        // eslint-disable-next-line no-await-in-loop
        await client.query(
          `UPDATE catalog.products SET cost_price = $1, updated_at = CURRENT_TIMESTAMP
           WHERE tenant_uuid = $2 AND business_uuid = $3 AND product_uuid = $4`,
          [line.new_cost, tenantUuid, businessUuid, line.product_uuid],
        );
      }
      await Bookkeeper.recordLandedCost(client, scope, {
        paymentUuid: payment.payment_uuid, number, amount: plan.amount, method, date, userId: userUuid || null,
      });
      return { ...cost, payment_number: number, allocation };
    });
  }

  static async getProductPriceHistory(scope, productUuid, { limit = 25 } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(productUuid)) throw httpErr('অবৈধ পণ্য UUID', 400);

    const res = await SafeQuery.execute(
      `SELECT po.po_uuid, po.po_number, po.purchase_date::text AS order_date,
              s.supplier_uuid, s.name AS supplier_name,
              poi.quantity, poi.unit_cost, (poi.quantity * poi.unit_cost)::numeric AS line_total
       FROM purchasing.purchase_order_items poi
       JOIN purchasing.purchase_orders po ON po.po_uuid = poi.po_uuid
       JOIN purchasing.suppliers s ON s.supplier_uuid = po.supplier_uuid
       WHERE po.tenant_uuid = $1 AND po.business_uuid = $2
         AND poi.product_uuid = $3 AND po.status::text <> 'cancelled'
       ORDER BY po.purchase_date DESC, po.created_at DESC
       LIMIT $4`,
      [tenantUuid, businessUuid, productUuid, Math.min(Number(limit) || 25, 100)],
    );
    return res.rows;
  }
}

module.exports = PurchaseExtraModel;
