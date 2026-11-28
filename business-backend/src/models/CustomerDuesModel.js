const { isSaleSql } = require('../sales/salesDocRules');
const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const { nextFinanceNumber, ensurePaymentMethod } = require('../finance/financeHelpers');
const Bookkeeper = require('../finance/bookkeeper');
const { planCollection, planWriteOff, buildDueStatement } = require('../sales/customerDues');
const { computeFifoAgeing, aggregateAgeingReport } = require('../finance/ageingRules');
const { isRealDate } = require('../finance/expenseRules');
const { planRange } = require('../finance/ledgerReports');
const { todayInDhaka } = require('../warranty/warrantyRules');
const { assertScope } = require('../utils/businessScope');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const num = (v) => Number(v || 0);
const NAME = `NULLIF(concat_ws(' ', uc.first_name, uc.last_name), '')`;

/**
 * Customer dues (halkhata / baki). Nothing is stored: a due is read from the rows behind it
 * (opening due, credit sales, refunds on them, collections), so it can never drift.
 * Works on every plan with `khata`; tenants with accounting also get the collection in their books.
 */
class CustomerDuesModel {
  /** SQL for the due of the customer row aliased `tc` (sales.tenant_customers). */
  dueExpression(tc = 'tc') {
    return `(${tc}.opening_due
      + COALESCE((SELECT SUM(o.due_amount) FROM sales.orders o
                  WHERE o.tenant_uuid = ${tc}.tenant_uuid AND o.business_uuid = ${tc}.business_uuid
                    AND o.customer_uuid = ${tc}.user_uuid AND o.status <> 'cancelled' AND ${isSaleSql('o')}), 0)
      - COALESCE((SELECT SUM(r.refund_amount) FROM sales.returns r
                  JOIN sales.orders o ON o.order_uuid = r.order_uuid AND o.tenant_uuid = r.tenant_uuid
                  WHERE r.tenant_uuid = ${tc}.tenant_uuid AND r.business_uuid = ${tc}.business_uuid
                    AND o.customer_uuid = ${tc}.user_uuid AND r.status = 'approved' AND o.due_amount > 0), 0)
      - COALESCE((SELECT SUM(p.amount) FROM finance.payments p
                  WHERE p.tenant_uuid = ${tc}.tenant_uuid AND p.business_uuid = ${tc}.business_uuid
                    AND p.reference_type = 'customer_due' AND p.reference_uuid = ${tc}.user_uuid), 0))`;
  }

  /**
   * Lock the customer's link to this tenant and read their due, inside the caller's transaction.
   * The lock makes two credit sales / collections for the same customer run one after the other.
   * @returns {{due:number, creditLimit:number, termDays:number|null}|null} null when the customer is not this tenant's
   */
  async lockedDue(client, scope, customerUuid, { withDue = true } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const link = await client.query(
      'SELECT 1 FROM sales.tenant_customers WHERE tenant_uuid = $1 AND business_uuid = $2 AND user_uuid = $3 FOR UPDATE',
      [tenantUuid, businessUuid, customerUuid],
    );
    if (!link.rows.length) return null;
    if (!withDue) return { due: null, creditLimit: null, termDays: null };
    const res = await client.query(
      `SELECT ${this.dueExpression('tc')} AS due, tc.credit_limit, tc.payment_terms_days
       FROM sales.tenant_customers tc WHERE tc.tenant_uuid = $1 AND tc.business_uuid = $3 AND tc.user_uuid = $2`,
      [tenantUuid, customerUuid, businessUuid],
    );
    const row = res.rows[0] || {};
    return { due: num(row.due), creditLimit: num(row.credit_limit), termDays: row.payment_terms_days ?? null };
  }

  /**
   * Customers of the tenant with what they owe, biggest due first. `advance: true` lists instead
   * those whose money the shop holds (balance below zero), biggest advance first.
   */
  async list(scope, { search, minDue = 0.01, limit = 200, advance = false } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, advance ? -0.01 : Number(minDue) || 0, Math.min(Number(limit) || 200, 500), businessUuid];
    let filter = '';
    const term = search ? String(search).trim() : '';
    if (term) {
      params.push(`%${term}%`);
      const digits = term.replace(/\D/g, '');
      const n = params.length;
      filter = `AND (${NAME} ILIKE $${n} OR c.customer_code ILIKE $${n}`;
      if (digits.length >= 3) { params.push(`%${digits}%`); filter += ` OR regexp_replace(COALESCE(uc.phone, ''), '\\D', '', 'g') LIKE $${params.length}`; }
      filter += ')';
    }
    const result = await SafeQuery.execute(
      `SELECT * FROM (
         SELECT tc.user_uuid, ${NAME} AS name, uc.phone, c.customer_code, tc.credit_limit,
                ${this.dueExpression('tc')} AS due,
                (SELECT MAX(p.payment_date)::text FROM finance.payments p
                 WHERE p.tenant_uuid = tc.tenant_uuid AND p.business_uuid = tc.business_uuid
                   AND p.reference_type = 'customer_due' AND p.reference_uuid = tc.user_uuid) AS last_payment
         FROM sales.tenant_customers tc
         JOIN sales.customers c ON c.user_uuid = tc.user_uuid
         LEFT JOIN core.user_cache uc ON uc.user_uuid = tc.user_uuid
         WHERE tc.tenant_uuid = $1 AND tc.business_uuid = $4 ${filter}
       ) x
       WHERE ${advance ? 'x.due <= $2' : 'x.due >= $2'}
       ORDER BY ${advance ? 'due ASC' : 'due DESC'}, name
       LIMIT $3`,
      params,
    );
    return result.rows.map((r) => ({
      customer_uuid: r.user_uuid, name: r.name, phone: r.phone, customer_code: r.customer_code,
      due: num(r.due), credit_limit: num(r.credit_limit), last_payment: r.last_payment || null,
    }));
  }

  /** A customer pays off (part of) their due: a received payment, never more than owed unless an advance. */
  async collect(scope, body = {}, userId = null) {
    assertScope(scope);
    if (!SecurityUtils.isValidUUID(body.customer_uuid || body.customerUuid || body.user_uuid)) {
      throw fail(400, 'গ্রাহক অবৈধ (customer_uuid)');
    }
    return SafeQuery.transaction((client) => this.collectIn(client, scope, body, userId));
  }

  /** The same collection inside the caller's transaction (e.g. money taken at a halkhata). */
  async collectIn(client, scope, body = {}, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const customerUuid = body.customer_uuid || body.customerUuid || body.user_uuid;
    if (!SecurityUtils.isValidUUID(customerUuid)) throw fail(400, 'গ্রাহক অবৈধ (customer_uuid)');

    const current = await this.lockedDue(client, scope, customerUuid);
    if (!current) throw fail(404, 'গ্রাহক পাওয়া যায়নি');
    const plan = planCollection(body, { due: current.due, today: todayInDhaka() });

    const methodUuid = await ensurePaymentMethod(client, scope, plan.method);
    const number = await nextFinanceNumber(client, scope, 'payments', 'PAY');
    const note = body.notes || body.note;
    const res = await client.query(
      `INSERT INTO finance.payments
         (tenant_uuid, business_uuid, payment_number, payment_type, reference_type, reference_uuid, user_uuid,
          payment_date, amount, payment_method_uuid, transaction_id, notes, created_by_uuid)
       VALUES ($1, $10, $2, 'received', 'customer_due', $3, $3, $4::date, $5, $6, $7, $8, $9)
       RETURNING payment_uuid, payment_number, payment_date::text AS payment_date, amount`,
      [
        tenantUuid, number, customerUuid, plan.date, plan.amount, methodUuid,
        body.transaction_id ? SecurityUtils.sanitizeString(String(body.transaction_id), { maxLength: 100 }) : null,
        note ? SecurityUtils.sanitizeString(String(note), { maxLength: 1000 }) : null,
        userId || null,
        businessUuid,
      ],
    );
    const payment = res.rows[0];
    await Bookkeeper.recordCustomerCollection(client, scope, {
      paymentUuid: payment.payment_uuid, number, amount: plan.amount, method: plan.method, date: plan.date, userId,
    });
    return {
      payment_uuid: payment.payment_uuid,
      payment_number: payment.payment_number,
      payment_date: plan.date,
      customer_uuid: customerUuid,
      amount: plan.amount,
      method: plan.method,
      previous_due: current.due,
      new_due: Math.round((current.due - plan.amount) * 100) / 100,
      advance_balance: Math.max(0, Math.round((plan.amount - current.due) * 100) / 100),
    };
  }

  /** Write off (part of) an uncollectable customer due as bad debt. Moves no cash; posts Dr Bad Debt / Cr Receivable. */
  async writeOff(scope, body = {}, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const customerUuid = body.customer_uuid || body.customerUuid || body.user_uuid;
    if (!SecurityUtils.isValidUUID(customerUuid)) {
      throw fail(400, 'গ্রাহক অবৈধ (customer_uuid)');
    }
    return SafeQuery.transaction(async (client) => {
      const current = await this.lockedDue(client, scope, customerUuid);
      if (!current) throw fail(404, 'গ্রাহক পাওয়া যায়নি');
      const plan = planWriteOff(body, { due: current.due, today: todayInDhaka() });

      const methodUuid = await ensurePaymentMethod(client, scope, 'cash');
      const number = await nextFinanceNumber(client, scope, 'payments', 'PAY');
      const cleanReason = SecurityUtils.sanitizeString(plan.reason, { maxLength: 1000 });
      const res = await client.query(
        `INSERT INTO finance.payments
           (tenant_uuid, business_uuid, payment_number, payment_type, reference_type, reference_uuid, user_uuid,
            payment_date, amount, payment_method_uuid, notes, created_by_uuid)
         VALUES ($1, $9, $2, 'writeoff', 'customer_due', $3, $3, $4::date, $5, $6, $7, $8)
         RETURNING payment_uuid, payment_number, payment_date::text AS payment_date, amount`,
        [tenantUuid, number, customerUuid, plan.date, plan.amount, methodUuid, cleanReason, userId || null, businessUuid],
      );
      const payment = res.rows[0];
      await Bookkeeper.recordCustomerWriteOff(client, scope, {
        paymentUuid: payment.payment_uuid, number, amount: plan.amount, date: plan.date, reason: cleanReason, userId,
      });
      return {
        payment_uuid: payment.payment_uuid,
        payment_number: payment.payment_number,
        payment_date: plan.date,
        customer_uuid: customerUuid,
        amount: plan.amount,
        reason: cleanReason,
        previous_due: current.due,
        new_due: Math.round((current.due - plan.amount) * 100) / 100,
      };
    });
  }

  /** One customer's dues for a period: opening, every credit sale / return / collection, closing. */
  async statement(scope, customerUuid, range = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(customerUuid)) throw fail(400, 'গ্রাহক অবৈধ');
    const { start, end } = planRange(range, todayInDhaka());

    const who = await SafeQuery.execute(
      `SELECT tc.user_uuid, ${NAME} AS name, uc.phone, c.customer_code, tc.opening_due, tc.credit_limit
       FROM sales.tenant_customers tc
       JOIN sales.customers c ON c.user_uuid = tc.user_uuid
       LEFT JOIN core.user_cache uc ON uc.user_uuid = tc.user_uuid
       WHERE tc.tenant_uuid = $1 AND tc.business_uuid = $3 AND tc.user_uuid = $2`,
      [tenantUuid, customerUuid, businessUuid],
    );
    const customer = who.rows[0];
    if (!customer) throw fail(404, 'গ্রাহক পাওয়া যায়নি');

    const events = await SafeQuery.execute(
      `SELECT o.order_date::text AS date, 'credit_sale' AS kind, o.due_amount AS amount, o.order_number AS ref, o.created_at,
              o.due_date::text AS due_date
       FROM sales.orders o
       WHERE o.tenant_uuid = $1 AND o.business_uuid = $4 AND o.customer_uuid = $2 AND o.status <> 'cancelled' AND o.due_amount > 0
         AND ${isSaleSql('o')}
         AND o.order_date <= $3::date
       UNION ALL
       SELECT r.return_date::text, 'sale_return', r.refund_amount, r.return_number, r.created_at, NULL::text
       FROM sales.returns r
       JOIN sales.orders o ON o.order_uuid = r.order_uuid AND o.tenant_uuid = r.tenant_uuid
       WHERE r.tenant_uuid = $1 AND r.business_uuid = $4 AND o.customer_uuid = $2 AND r.status = 'approved' AND o.due_amount > 0
         AND r.refund_amount > 0 AND r.return_date <= $3::date
       UNION ALL
       SELECT p.payment_date::text,
              CASE WHEN p.payment_type = 'writeoff' THEN 'writeoff' ELSE 'collection' END,
              p.amount, p.payment_number, p.created_at, NULL::text
       FROM finance.payments p
       WHERE p.tenant_uuid = $1 AND p.business_uuid = $4 AND p.reference_type = 'customer_due' AND p.reference_uuid = $2
         AND p.payment_date <= $3::date`,
      [tenantUuid, customerUuid, end, businessUuid],
    );

    const st = buildDueStatement({
      openingDue: num(customer.opening_due),
      events: events.rows.map((e) => ({ ...e, amount: num(e.amount) })),
      start, end,
    });
    return {
      customer: {
        customer_uuid: customer.user_uuid, name: customer.name, phone: customer.phone,
        customer_code: customer.customer_code, credit_limit: num(customer.credit_limit), opening_due: num(customer.opening_due),
      },
      ...st,
    };
  }

  /** Receivable ageing per customer as of `asOfDate`: 0-30, 31-60, 61-90, 90+ days, and what is late. */
  async ageingReport(scope, { asOfDate } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const cutoff = asOfDate ? String(asOfDate).trim() : todayInDhaka();
    if (!isRealDate(cutoff)) throw fail(400, 'তারিখ অবৈধ (as_of_date)');

    const [customersRes, ordersRes, returnsRes, paymentsRes] = await Promise.all([
      SafeQuery.execute(
        `SELECT tc.user_uuid, ${NAME} AS name, uc.phone, c.customer_code,
                tc.opening_due, tc.created_at::text AS created_at
         FROM sales.tenant_customers tc
         JOIN sales.customers c ON c.user_uuid = tc.user_uuid
         LEFT JOIN core.user_cache uc ON uc.user_uuid = tc.user_uuid
         WHERE tc.tenant_uuid = $1 AND tc.business_uuid = $2`,
        [tenantUuid, businessUuid],
      ),
      SafeQuery.execute(
        `SELECT o.customer_uuid, o.order_uuid, o.order_date::text AS date, o.due_date::text AS due_date,
                o.due_amount AS amount
         FROM sales.orders o
         WHERE o.tenant_uuid = $1 AND o.business_uuid = $2
           AND o.customer_uuid IS NOT NULL AND o.status <> 'cancelled'
           AND ${isSaleSql('o')}
           AND o.due_amount > 0 AND o.order_date <= $3::date
         ORDER BY o.order_date ASC, o.id ASC`,
        [tenantUuid, businessUuid, cutoff],
      ),
      SafeQuery.execute(
        `SELECT o.customer_uuid, o.order_uuid, COALESCE(SUM(r.refund_amount), 0) AS refund_amount
         FROM sales.returns r
         JOIN sales.orders o ON o.order_uuid = r.order_uuid AND o.tenant_uuid = r.tenant_uuid
         WHERE r.tenant_uuid = $1 AND r.business_uuid = $2
           AND o.customer_uuid IS NOT NULL AND r.status = 'approved'
           AND o.due_amount > 0 AND r.return_date <= $3::date
         GROUP BY o.customer_uuid, o.order_uuid`,
        [tenantUuid, businessUuid, cutoff],
      ),
      SafeQuery.execute(
        `SELECT p.reference_uuid AS customer_uuid, COALESCE(SUM(p.amount), 0) AS paid_amount
         FROM finance.payments p
         WHERE p.tenant_uuid = $1 AND p.business_uuid = $2
           AND p.reference_type = 'customer_due' AND p.payment_date <= $3::date
         GROUP BY p.reference_uuid`,
        [tenantUuid, businessUuid, cutoff],
      ),
    ]);

    const chargesByCustomer = new Map();
    (ordersRes.rows || []).forEach((o) => {
      if (!chargesByCustomer.has(o.customer_uuid)) chargesByCustomer.set(o.customer_uuid, []);
      chargesByCustomer.get(o.customer_uuid).push({
        id: o.order_uuid, date: o.date, dueDate: o.due_date, amount: num(o.amount),
      });
    });

    // A return belongs to its sale; a collection is not tied to one.
    const returnsByCustomer = new Map();
    (returnsRes.rows || []).forEach((r) => {
      if (!returnsByCustomer.has(r.customer_uuid)) returnsByCustomer.set(r.customer_uuid, []);
      returnsByCustomer.get(r.customer_uuid).push({ chargeId: r.order_uuid, amount: num(r.refund_amount) });
    });
    const collectedByCustomer = new Map();
    (paymentsRes.rows || []).forEach((p) => {
      collectedByCustomer.set(p.customer_uuid, (collectedByCustomer.get(p.customer_uuid) || 0) + num(p.paid_amount));
    });

    const rows = (customersRes.rows || []).map((c) => {
      const ageing = computeFifoAgeing({
        openingDue: num(c.opening_due),
        openingDate: c.created_at,
        charges: chargesByCustomer.get(c.user_uuid) || [],
        credits: returnsByCustomer.get(c.user_uuid) || [],
        totalCredits: collectedByCustomer.get(c.user_uuid) || 0,
        asOfDate: cutoff,
      });
      return {
        customer_uuid: c.user_uuid,
        name: c.name || 'নাম নেই',
        phone: c.phone || '',
        customer_code: c.customer_code,
        total: ageing.total,
        current: ageing.current,
        days_31_60: ageing.days_31_60,
        days_61_90: ageing.days_61_90,
        over_90: ageing.over_90,
        oldest_unpaid_date: ageing.oldestUnpaidDate,
        overdue: ageing.overdue,
        oldest_due_date: ageing.oldestDueDate,
      };
    });

    return {
      as_of_date: cutoff,
      ...aggregateAgeingReport(rows),
    };
  }
}

module.exports = new CustomerDuesModel();
