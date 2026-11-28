const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const { assertScope } = require('../utils/businessScope');
const { todayInDhaka } = require('../warranty/warrantyRules');
const { round2 } = require('../purchasing/purchaseRules');
const { planTerritory, planSalesRep, planDealer, computeDealerOrder } = require('../distribution/distributionRules');

function httpErr(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

class DistributionModel {
  static async listTerritories(scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await SafeQuery.execute(
      `SELECT territory_uuid, code, name, region, is_active, created_at
       FROM distribution.territories WHERE tenant_uuid = $1 AND business_uuid = $2 ORDER BY name`,
      [tenantUuid, businessUuid],
    );
    return res.rows;
  }

  static async createTerritory(scope, data = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const plan = planTerritory(data);
    try {
      const res = await SafeQuery.execute(
        `INSERT INTO distribution.territories (tenant_uuid, business_uuid, code, name, region)
         VALUES ($1,$2,$3,$4,$5)
         RETURNING territory_uuid, code, name, region, is_active, created_at`,
        [tenantUuid, businessUuid, plan.code, plan.name, plan.region],
      );
      return res.rows[0];
    } catch (e) {
      if (e && e.code === '23505') throw httpErr('এই টেরিটরি কোডটি আগেই আছে', 409);
      throw e;
    }
  }

  static async listReps(scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await SafeQuery.execute(
      `SELECT r.rep_uuid, r.territory_uuid, t.name AS territory_name,
              r.name, r.phone, r.monthly_target, r.commission_rate, r.is_active, r.created_at
       FROM distribution.sales_reps r
       LEFT JOIN distribution.territories t ON t.territory_uuid = r.territory_uuid
       WHERE r.tenant_uuid = $1 AND r.business_uuid = $2 ORDER BY r.name`,
      [tenantUuid, businessUuid],
    );
    return res.rows;
  }

  static async createRep(scope, data = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const plan = planSalesRep(data);
    try {
      const res = await SafeQuery.execute(
        `INSERT INTO distribution.sales_reps (tenant_uuid, business_uuid, territory_uuid, name, phone, monthly_target, commission_rate)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         RETURNING rep_uuid, territory_uuid, name, phone, monthly_target, commission_rate, is_active, created_at`,
        [
          tenantUuid, businessUuid,
          plan.territoryUuid && SecurityUtils.isValidUUID(plan.territoryUuid) ? plan.territoryUuid : null,
          plan.name, plan.phone, plan.monthlyTarget, plan.commissionRate,
        ],
      );
      return res.rows[0];
    } catch (e) {
      if (e && e.code === '23505') throw httpErr('এই ফোন নম্বরে প্রতিনিধি আগেই যোগ করা আছে', 409);
      throw e;
    }
  }

  static async listDealers(scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await SafeQuery.execute(
      `SELECT d.dealer_uuid, d.dealer_code, d.name, d.phone, d.address,
              d.territory_uuid, t.name AS territory_name,
              d.rep_uuid, r.name AS rep_name,
              d.credit_limit, d.current_due, d.commission_rate, d.is_active, d.created_at
       FROM distribution.dealers d
       LEFT JOIN distribution.territories t ON t.territory_uuid = d.territory_uuid
       LEFT JOIN distribution.sales_reps r ON r.rep_uuid = d.rep_uuid
       WHERE d.tenant_uuid = $1 AND d.business_uuid = $2 ORDER BY d.name`,
      [tenantUuid, businessUuid],
    );
    return res.rows;
  }

  static async createDealer(scope, data = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const plan = planDealer(data);
    try {
      const res = await SafeQuery.execute(
        `INSERT INTO distribution.dealers
           (tenant_uuid, business_uuid, territory_uuid, rep_uuid, dealer_code, name, phone, address, credit_limit, commission_rate)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         RETURNING dealer_uuid, dealer_code, name, phone, address, credit_limit, current_due, commission_rate, is_active`,
        [
          tenantUuid, businessUuid,
          plan.territoryUuid && SecurityUtils.isValidUUID(plan.territoryUuid) ? plan.territoryUuid : null,
          plan.repUuid && SecurityUtils.isValidUUID(plan.repUuid) ? plan.repUuid : null,
          plan.dealerCode, plan.name, plan.phone, plan.address, plan.creditLimit, plan.commissionRate,
        ],
      );
      return res.rows[0];
    } catch (e) {
      if (e && e.code === '23505') throw httpErr('এই ডিলার কোডটি আগেই আছে', 409);
      throw e;
    }
  }

  static async listOrders(scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await SafeQuery.execute(
      `SELECT o.order_uuid, o.order_number, o.dealer_uuid, d.name AS dealer_name,
              o.rep_uuid, r.name AS rep_name, o.order_date::text AS order_date,
              o.subtotal, o.commission_amount, o.net_amount, o.paid_amount, o.status, o.notes, o.created_at
       FROM distribution.dealer_orders o
       JOIN distribution.dealers d ON d.dealer_uuid = o.dealer_uuid
       LEFT JOIN distribution.sales_reps r ON r.rep_uuid = o.rep_uuid
       WHERE o.tenant_uuid = $1 AND o.business_uuid = $2
       ORDER BY o.order_date DESC, o.created_at DESC LIMIT 100`,
      [tenantUuid, businessUuid],
    );
    return res.rows;
  }

  static async createOrder(scope, data = {}, userUuid = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(data.dealer_uuid)) throw httpErr('ডিলার নির্বাচন করুন', 400);

    return SafeQuery.transaction(async (client) => {
      const dRes = await client.query(
        `SELECT dealer_uuid, rep_uuid, credit_limit, current_due, commission_rate
         FROM distribution.dealers
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND dealer_uuid = $3 FOR UPDATE`,
        [tenantUuid, businessUuid, data.dealer_uuid],
      );
      const dealer = dRes.rows[0];
      if (!dealer) throw httpErr('ডিলার পাওয়া যায়নি', 404);

      const calc = computeDealerOrder({
        subtotal: data.subtotal,
        commissionRate: data.commission_rate ?? dealer.commission_rate,
        paidAmount: data.paid_amount ?? 0,
        currentDue: dealer.current_due,
        creditLimit: dealer.credit_limit,
      });

      const month = todayInDhaka().slice(0, 7).replace('-', '');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`distribution.orders:${tenantUuid}:${businessUuid}`]);
      const cnt = await client.query(
        `SELECT COUNT(*) AS cnt FROM distribution.dealer_orders WHERE tenant_uuid = $1 AND business_uuid = $2`,
        [tenantUuid, businessUuid],
      );
      const orderNumber = `DLR-${month}-${String(Number(cnt.rows[0]?.cnt || 0) + 1).padStart(4, '0')}`;
      const orderDate = String(data.order_date || todayInDhaka()).slice(0, 10);

      const res = await client.query(
        `INSERT INTO distribution.dealer_orders
           (tenant_uuid, business_uuid, order_number, dealer_uuid, rep_uuid, order_date,
            subtotal, commission_amount, net_amount, paid_amount, status, notes, created_by_uuid)
         VALUES ($1,$2,$3,$4,$5,$6::date,$7,$8,$9,$10,'approved',$11,$12)
         RETURNING order_uuid, order_number, dealer_uuid, order_date::text AS order_date,
                   subtotal, commission_amount, net_amount, paid_amount, status`,
        [
          tenantUuid, businessUuid, orderNumber, dealer.dealer_uuid,
          data.rep_uuid && SecurityUtils.isValidUUID(data.rep_uuid) ? data.rep_uuid : dealer.rep_uuid,
          orderDate, calc.subtotal, calc.commissionAmount, calc.netAmount, calc.paidAmount,
          data.notes ? String(data.notes).trim().slice(0, 500) : null, userUuid || null,
        ],
      );

      if (calc.dueAdded > 0) {
        await client.query(
          `UPDATE distribution.dealers SET current_due = current_due + $1 WHERE dealer_uuid = $2`,
          [calc.dueAdded, dealer.dealer_uuid],
        );
      }
      return res.rows[0];
    });
  }

  static async createCollection(scope, data = {}, userUuid = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(data.dealer_uuid)) throw httpErr('ডিলার নির্বাচন করুন', 400);
    const amount = round2(Number(data.amount || 0));
    if (!Number.isFinite(amount) || amount <= 0) throw httpErr('আদায়ের পরিমাণ শূন্যের বেশি হতে হবে', 400);

    return SafeQuery.transaction(async (client) => {
      const dRes = await client.query(
        `SELECT dealer_uuid, rep_uuid, current_due FROM distribution.dealers
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND dealer_uuid = $3 FOR UPDATE`,
        [tenantUuid, businessUuid, data.dealer_uuid],
      );
      const dealer = dRes.rows[0];
      if (!dealer) throw httpErr('ডিলার পাওয়া যায়নি', 404);

      const month = todayInDhaka().slice(0, 7).replace('-', '');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`distribution.collections:${tenantUuid}:${businessUuid}`]);
      const cnt = await client.query(
        `SELECT COUNT(*) AS cnt FROM distribution.dealer_collections WHERE tenant_uuid = $1 AND business_uuid = $2`,
        [tenantUuid, businessUuid],
      );
      const receiptNumber = `DCOL-${month}-${String(Number(cnt.rows[0]?.cnt || 0) + 1).padStart(4, '0')}`;
      const colDate = String(data.collection_date || todayInDhaka()).slice(0, 10);

      const res = await client.query(
        `INSERT INTO distribution.dealer_collections
           (tenant_uuid, business_uuid, receipt_number, dealer_uuid, rep_uuid, collection_date, amount, method, reference, notes, created_by_uuid)
         VALUES ($1,$2,$3,$4,$5,$6::date,$7,$8,$9,$10,$11)
         RETURNING collection_uuid, receipt_number, dealer_uuid, collection_date::text AS collection_date, amount, method, reference`,
        [
          tenantUuid, businessUuid, receiptNumber, dealer.dealer_uuid, dealer.rep_uuid, colDate,
          amount, String(data.method || 'cash').slice(0, 30),
          data.reference ? String(data.reference).trim().slice(0, 100) : null,
          data.notes ? String(data.notes).trim().slice(0, 500) : null, userUuid || null,
        ],
      );
      await client.query(
        `UPDATE distribution.dealers SET current_due = GREATEST(0, current_due - $1) WHERE dealer_uuid = $2`,
        [amount, dealer.dealer_uuid],
      );
      return res.rows[0];
    });
  }
}

module.exports = DistributionModel;
