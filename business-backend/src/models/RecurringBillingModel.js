const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const { assertScope } = require('../utils/businessScope');
const { todayInDhaka } = require('../warranty/warrantyRules');
const { planRecurringPlan, computeNextBillingDate } = require('../appointments/appointmentRules');

function httpErr(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

class RecurringBillingModel {
  static async listPlans(scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await SafeQuery.execute(
      `SELECT plan_uuid, name, billing_interval, amount, description, is_active, created_at
       FROM recurring.plans WHERE tenant_uuid = $1 AND business_uuid = $2 ORDER BY name`,
      [tenantUuid, businessUuid],
    );
    return res.rows;
  }

  static async createPlan(scope, data = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const plan = planRecurringPlan(data);
    const res = await SafeQuery.execute(
      `INSERT INTO recurring.plans (tenant_uuid, business_uuid, name, billing_interval, amount, description)
       VALUES ($1,$2,$3,$4,$5,$6)
       RETURNING plan_uuid, name, billing_interval, amount, description, is_active`,
      [tenantUuid, businessUuid, plan.name, plan.billingInterval, plan.amount, plan.description],
    );
    return res.rows[0];
  }

  static async listSubscriptions(scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await SafeQuery.execute(
      `SELECT s.subscription_uuid, s.plan_uuid, p.name AS plan_name, p.billing_interval, p.amount,
              s.customer_name, s.customer_phone, s.start_date::text AS start_date,
              s.next_billing_date::text AS next_billing_date, s.status, s.notes
       FROM recurring.subscriptions s
       JOIN recurring.plans p ON p.plan_uuid = s.plan_uuid
       WHERE s.tenant_uuid = $1 AND s.business_uuid = $2
       ORDER BY s.next_billing_date ASC`,
      [tenantUuid, businessUuid],
    );
    return res.rows;
  }

  static async createSubscription(scope, data = {}, userUuid = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(data.plan_uuid)) throw httpErr('প্ল্যান নির্বাচন করুন', 400);
    const customerName = String(data.customer_name || '').trim();
    if (!customerName) throw httpErr('গ্রাহকের নাম দিন', 400);

    const pRes = await SafeQuery.execute(
      `SELECT plan_uuid, billing_interval FROM recurring.plans WHERE tenant_uuid = $1 AND business_uuid = $2 AND plan_uuid = $3 LIMIT 1`,
      [tenantUuid, businessUuid, data.plan_uuid],
    );
    if (!pRes.rows[0]) throw httpErr('প্ল্যান পাওয়া যায়নি', 404);
    const startDate = String(data.start_date || todayInDhaka()).slice(0, 10);
    const nextBilling = String(data.next_billing_date || computeNextBillingDate(startDate, pRes.rows[0].billing_interval)).slice(0, 10);

    const res = await SafeQuery.execute(
      `INSERT INTO recurring.subscriptions
         (tenant_uuid, business_uuid, plan_uuid, customer_name, customer_phone, start_date, next_billing_date, status, notes, created_by_uuid)
       VALUES ($1,$2,$3,$4,$5,$6::date,$7::date,'active',$8,$9)
       RETURNING subscription_uuid, plan_uuid, customer_name, customer_phone,
                 start_date::text AS start_date, next_billing_date::text AS next_billing_date, status`,
      [
        tenantUuid, businessUuid, data.plan_uuid, customerName.slice(0, 150),
        data.customer_phone ? String(data.customer_phone).trim().slice(0, 30) : null,
        startDate, nextBilling, data.notes ? String(data.notes).trim().slice(0, 500) : null, userUuid || null,
      ],
    );
    return res.rows[0];
  }

  static async listInvoices(scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await SafeQuery.execute(
      `SELECT i.invoice_uuid, i.invoice_number, i.subscription_uuid,
              s.customer_name, p.name AS plan_name,
              i.billing_date::text AS billing_date, i.due_date::text AS due_date,
              i.amount, i.status, i.paid_at
       FROM recurring.invoices i
       JOIN recurring.subscriptions s ON s.subscription_uuid = i.subscription_uuid
       JOIN recurring.plans p ON p.plan_uuid = s.plan_uuid
       WHERE i.tenant_uuid = $1 AND i.business_uuid = $2
       ORDER BY i.billing_date DESC, i.created_at DESC LIMIT 100`,
      [tenantUuid, businessUuid],
    );
    return res.rows;
  }

  static async generateInvoice(scope, subscriptionUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(subscriptionUuid)) throw httpErr('অবৈধ সাবস্ক্রিপশন UUID', 400);

    return SafeQuery.transaction(async (client) => {
      const sRes = await client.query(
        `SELECT s.subscription_uuid, s.next_billing_date::text AS next_billing_date, s.status,
                p.billing_interval, p.amount
         FROM recurring.subscriptions s
         JOIN recurring.plans p ON p.plan_uuid = s.plan_uuid
         WHERE s.tenant_uuid = $1 AND s.business_uuid = $2 AND s.subscription_uuid = $3 FOR UPDATE`,
        [tenantUuid, businessUuid, subscriptionUuid],
      );
      const sub = sRes.rows[0];
      if (!sub) throw httpErr('সাবস্ক্রিপশন পাওয়া যায়নি', 404);
      if (sub.status !== 'active') throw httpErr('শুধুমাত্র সক্রিয় সাবস্ক্রিপশনের বিল তৈরি করা যাবে', 409);

      const month = todayInDhaka().slice(0, 7).replace('-', '');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`recurring.invoices:${tenantUuid}:${businessUuid}`]);
      const cnt = await client.query(
        `SELECT COUNT(*) AS cnt FROM recurring.invoices WHERE tenant_uuid = $1 AND business_uuid = $2`,
        [tenantUuid, businessUuid],
      );
      const invNumber = `REC-${month}-${String(Number(cnt.rows[0]?.cnt || 0) + 1).padStart(4, '0')}`;
      const billingDate = sub.next_billing_date || todayInDhaka();
      const nextDate = computeNextBillingDate(billingDate, sub.billing_interval);

      const res = await client.query(
        `INSERT INTO recurring.invoices
           (tenant_uuid, business_uuid, invoice_number, subscription_uuid, billing_date, due_date, amount, status)
         VALUES ($1,$2,$3,$4,$5::date,$5::date,$6,'unpaid')
         RETURNING invoice_uuid, invoice_number, subscription_uuid, billing_date::text AS billing_date,
                   due_date::text AS due_date, amount, status`,
        [tenantUuid, businessUuid, invNumber, sub.subscription_uuid, billingDate, sub.amount],
      );
      await client.query(
        `UPDATE recurring.subscriptions SET next_billing_date = $1::date WHERE subscription_uuid = $2`,
        [nextDate, sub.subscription_uuid],
      );
      return res.rows[0];
    });
  }

  static async markInvoicePaid(scope, invoiceUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(invoiceUuid)) throw httpErr('অবৈধ ইনভয়েস UUID', 400);
    const res = await SafeQuery.execute(
      `UPDATE recurring.invoices
       SET status = 'paid', paid_at = CURRENT_TIMESTAMP
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND invoice_uuid = $3 AND status = 'unpaid'
       RETURNING invoice_uuid, invoice_number, status, paid_at`,
      [tenantUuid, businessUuid, invoiceUuid],
    );
    if (!res.rows[0]) throw httpErr('অপরিশোধিত ইনভয়েস পাওয়া যায়নি', 404);
    return res.rows[0];
  }
}

module.exports = RecurringBillingModel;
