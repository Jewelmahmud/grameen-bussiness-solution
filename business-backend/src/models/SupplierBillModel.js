/**
 * Supplier bills: the supplier's invoice number, dates and amount against a purchase order. A record for
 * checking only: it changes no money, stock, books or supplier balance.
 */
const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const { assertScope } = require('../utils/businessScope');
const { todayInDhaka } = require('../warranty/warrantyRules');
const { planBill, receivedValue, billCheck } = require('../purchasing/billRules');
const { round2 } = require('../purchasing/purchaseRules');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const isId = (v) => SecurityUtils.isValidUUID(String(v || ''));

class SupplierBillModel {
  /** Bills newest first, each with how its order's bills compare to the value received. */
  async list(scope, { po_uuid: poUuid, limit = 200 } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const where = ['b.tenant_uuid = $1', 'b.business_uuid = $2'];
    if (isId(poUuid)) { params.push(poUuid); where.push(`b.po_uuid = $${params.length}`); }
    params.push(Math.min(Number(limit) || 200, 500));
    const res = await SafeQuery.execute(
      `SELECT b.bill_uuid, b.bill_number, b.bill_date::text AS bill_date, b.due_date::text AS due_date,
              b.amount, b.status, b.notes, b.po_uuid, po.po_number, po.status::text AS po_status,
              po.total_amount AS po_total, b.supplier_uuid, s.name AS supplier_name,
              (SELECT COALESCE(SUM(x.amount), 0) FROM purchasing.supplier_bills x
               WHERE x.po_uuid = b.po_uuid AND x.status <> 'cancelled') AS billed_total
       FROM purchasing.supplier_bills b
       JOIN purchasing.purchase_orders po ON po.po_uuid = b.po_uuid
       JOIN purchasing.suppliers s ON s.supplier_uuid = b.supplier_uuid
       WHERE ${where.join(' AND ')}
       ORDER BY b.bill_date DESC, b.created_at DESC
       LIMIT $${params.length}`,
      params,
    );
    if (!res.rows.length) return [];
    const items = await SafeQuery.execute(
      `SELECT po_uuid, quantity, received_quantity, total
       FROM purchasing.purchase_order_items WHERE po_uuid = ANY($1::uuid[])`,
      [[...new Set(res.rows.map((r) => r.po_uuid))]],
    );
    return res.rows.map((r) => {
      const value = receivedValue(
        { status: r.po_status, total_amount: r.po_total },
        items.rows.filter((i) => i.po_uuid === r.po_uuid),
      );
      return { ...r, amount: Number(r.amount), ...billCheck(value, Number(r.billed_total)) };
    });
  }

  async create(scope, data = {}, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!isId(data.po_uuid)) throw fail(400, 'ক্রয় আদেশ বেছে নিন (po_uuid)');
    const plan = planBill(data, { today: todayInDhaka() });

    try {
      return await SafeQuery.transaction(async (client) => {
        const found = await client.query(
          `SELECT po_uuid, po_number, supplier_uuid, status::text AS status, total_amount
           FROM purchasing.purchase_orders WHERE tenant_uuid = $1 AND business_uuid = $2 AND po_uuid = $3 FOR UPDATE`,
          [tenantUuid, businessUuid, data.po_uuid],
        );
        const po = found.rows[0];
        if (!po) throw fail(404, 'ক্রয় আদেশ পাওয়া যায়নি');
        if (po.status === 'cancelled') throw fail(400, 'বাতিল ক্রয় আদেশে বিল লেখা যাবে না');
        const bill = (await client.query(
          `INSERT INTO purchasing.supplier_bills
             (tenant_uuid, business_uuid, po_uuid, supplier_uuid, bill_number, bill_date, due_date, amount, notes, created_by_uuid)
           VALUES ($1,$2,$3,$4,$5,$6::date,$7::date,$8,$9,$10)
           RETURNING bill_uuid, bill_number, bill_date::text AS bill_date, due_date::text AS due_date, amount, status`,
          [tenantUuid, businessUuid, po.po_uuid, po.supplier_uuid, plan.billNumber, plan.billDate, plan.dueDate,
            plan.amount, plan.notes, userId || null],
        )).rows[0];
        const items = await client.query(
          'SELECT quantity, received_quantity, total FROM purchasing.purchase_order_items WHERE po_uuid = $1',
          [po.po_uuid],
        );
        const billed = await client.query(
          `SELECT COALESCE(SUM(amount), 0) AS billed FROM purchasing.supplier_bills
           WHERE po_uuid = $1 AND status <> 'cancelled'`,
          [po.po_uuid],
        );
        return {
          ...bill,
          amount: round2(Number(bill.amount)),
          po_number: po.po_number,
          check: billCheck(receivedValue(po, items.rows), Number(billed.rows[0]?.billed || 0)),
        };
      });
    } catch (error) {
      if (error.code === '23505') throw fail(409, 'এই সরবরাহকারীর এই বিল নম্বর আগেই লেখা আছে');
      throw error;
    }
  }

  async cancel(scope, billUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!isId(billUuid)) throw fail(400, 'অবৈধ বিল আইডি');
    const res = await SafeQuery.execute(
      `UPDATE purchasing.supplier_bills SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND bill_uuid = $3 AND status <> 'cancelled'
       RETURNING bill_uuid, status`,
      [tenantUuid, businessUuid, billUuid],
    );
    if (!res.rows[0]) throw fail(404, 'বিলটি পাওয়া যায়নি বা আগেই বাতিল');
    return res.rows[0];
  }
}

module.exports = new SupplierBillModel();
