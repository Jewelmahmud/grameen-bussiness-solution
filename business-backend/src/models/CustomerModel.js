const crypto = require('crypto');
const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const Bookkeeper = require('../finance/bookkeeper');
const { normalizePhone } = require('../warranty/warrantyRules');
const CustomerDuesModel = require('./CustomerDuesModel');
const { parseTermDays } = require('../finance/paymentTerms');
const { assertScope } = require('../utils/businessScope');

/**
 * Customers of a shop. Identity lives in core.user_cache (user_uuid, first_name, last_name, phone,
 * email optional since migration 008); sales.customers is the global customer row; the per-shop
 * link sales.tenant_customers holds the money settings (credit_limit, opening_due, payment_terms_days).
 * A shop customer without a Grameen login gets a generated user_uuid and no email.
 */
const NAME = `NULLIF(concat_ws(' ', uc.first_name, uc.last_name), '')`;
const PHONE_DIGITS = `RIGHT(regexp_replace(COALESCE(uc.phone, ''), '\\D', '', 'g'), 10)`;
const SELECT_ROW = `SELECT c.user_uuid, c.customer_code, c.customer_type, c.notes, c.is_active, c.loyalty_points,
              tc.credit_limit, tc.opening_due, tc.payment_terms_days,
              ${NAME} AS name, uc.email, uc.phone`;
const FROM = `FROM sales.tenant_customers tc
       JOIN sales.customers c ON c.user_uuid = tc.user_uuid
       LEFT JOIN core.user_cache uc ON uc.user_uuid = c.user_uuid`;

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });

/** Money setting from a request: absent → undefined, otherwise a number >= 0. */
function money(value, label) {
  if (value === undefined || value === null || value === '') return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 999999999) throw fail(400, `${label} অবৈধ`);
  return Math.round(n * 100) / 100;
}

const { isSaleSql } = require('../sales/salesDocRules');

/** What a customer has bought from this business. Quotations and proformas are not sales. */
const SOLD = `FROM sales.orders o
                WHERE o.tenant_uuid = tc.tenant_uuid AND o.business_uuid = tc.business_uuid
                  AND o.customer_uuid = tc.user_uuid AND o.status <> 'cancelled'
                  AND ${isSaleSql('o')}`;
const TOTALS = `(SELECT COUNT(*) ${SOLD}) AS total_orders,
              (SELECT COALESCE(SUM(o.total_amount), 0) ${SOLD}) AS total_amount`;

class CustomerModel {
  static _filters(scope, { search, phone, customerType, isActive } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const conds = ['tc.tenant_uuid = $1', 'tc.business_uuid = $2'];
    if (search) {
      params.push(`%${search}%`);
      const n = params.length;
      conds.push(`(${NAME} ILIKE $${n} OR uc.phone ILIKE $${n} OR c.customer_code ILIKE $${n})`);
    }
    const digits = phone ? normalizePhone(phone) : null;
    if (phone) {
      params.push(digits || String(phone).replace(/\D/g, ''));
      conds.push(`${PHONE_DIGITS} = $${params.length}`);
    }
    if (customerType) { params.push(customerType); conds.push(`c.customer_type = $${params.length}`); }
    if (isActive !== undefined) { params.push(isActive); conds.push(`c.is_active = $${params.length}`); }
    return { params, where: conds.join(' AND ') };
  }

  static async listCustomers(scope, { search, phone, customerType, isActive, limit = 50, offset = 0 } = {}) {
    const { params, where } = this._filters(scope, { search, phone, customerType, isActive });
    params.push(Math.min(Number(limit) || 50, 500));
    params.push(Number(offset) || 0);
    const result = await SafeQuery.execute(
      `${SELECT_ROW},
              ${TOTALS}
       ${FROM}
       WHERE ${where}
       ORDER BY name NULLS LAST
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return result.rows.map((r) => ({ ...r, total_orders: Number(r.total_orders || 0), total_amount: Number(r.total_amount || 0) }));
  }

  static async countCustomers(scope, filters = {}) {
    const { params, where } = this._filters(scope, filters);
    const result = await SafeQuery.execute(`SELECT COUNT(*) AS total ${FROM} WHERE ${where}`, params);
    return Number(result.rows[0]?.total || 0);
  }

  static async getCustomer(scope, userUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(userUuid)) throw fail(400, 'অবৈধ কাস্টমার UUID');
    const result = await SafeQuery.execute(
      `${SELECT_ROW}, ${CustomerDuesModel.dueExpression('tc')} AS due
       ${FROM}
       WHERE tc.tenant_uuid = $1 AND tc.business_uuid = $3 AND tc.user_uuid = $2
       LIMIT 1`,
      [tenantUuid, userUuid, businessUuid],
    );
    return result.rows[0] || null;
  }

  static async createCustomer(scope, data = {}, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const name = SecurityUtils.sanitizeString(String(data.name || '').trim(), { maxLength: 255 });
    if (!name) throw fail(400, 'কাস্টমারের নাম প্রয়োজন');
    const creditLimit = money(data.credit_limit, 'বাকির সীমা (credit_limit)') || 0;
    const openingDue = money(data.opening_due ?? data.opening_balance, 'আগের বাকি (opening_due)') || 0;
    const termDays = parseTermDays(data.payment_terms_days) ?? null;
    const phone = data.phone ? SecurityUtils.sanitizePhone(String(data.phone)) : null;
    const phoneDigits = phone ? normalizePhone(phone) : null;
    const email = data.email ? SecurityUtils.sanitizeEmail(data.email) : null;

    return SafeQuery.transaction(async (client) => {
      // One customer number and one phone per business: serialise customer creation for the business.
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`sales.tenant_customers:${tenantUuid}:${businessUuid}`]);

      let known = null; // the same person already a customer of another business of this owner
      if (phoneDigits) {
        const dupe = await client.query(
          `SELECT tc.user_uuid FROM sales.tenant_customers tc
           JOIN core.user_cache uc ON uc.user_uuid = tc.user_uuid
           WHERE tc.tenant_uuid = $1 AND ${PHONE_DIGITS} = $2 AND tc.business_uuid = $3 LIMIT 1`,
          [tenantUuid, phoneDigits, businessUuid],
        );
        if (dupe.rows.length) throw fail(409, 'এই ফোন নম্বরে এই দোকানে আগেই একজন গ্রাহক আছে');
        const person = await client.query(
          `SELECT tc.user_uuid FROM sales.tenant_customers tc
           JOIN core.user_cache uc ON uc.user_uuid = tc.user_uuid
           WHERE tc.tenant_uuid = $1 AND ${PHONE_DIGITS} = $2 LIMIT 1`,
          [tenantUuid, phoneDigits],
        );
        known = person.rows[0] ? person.rows[0].user_uuid : null;
      }

      const userUuid = known
        || (data.user_uuid && SecurityUtils.isValidUUID(data.user_uuid) ? data.user_uuid : crypto.randomUUID());

      // A known person keeps their own name/email; a new shop customer is created with what the shop typed.
      if (!known) {
        await client.query(
          `INSERT INTO core.user_cache (user_uuid, email, first_name, phone)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (user_uuid) DO NOTHING`,
          [userUuid, email, name, phone],
        );
      }

      const count = await client.query(
        'SELECT COUNT(*) AS cnt FROM sales.tenant_customers WHERE tenant_uuid = $1 AND business_uuid = $2',
        [tenantUuid, businessUuid],
      );
      const customerCode = data.customer_code
        ? SecurityUtils.sanitizeString(String(data.customer_code), { maxLength: 50 })
        : `CUS-${String(Number(count.rows[0]?.cnt || 0) + 1).padStart(5, '0')}`;

      await client.query(
        `INSERT INTO sales.customers (user_uuid, customer_code, customer_type, notes, is_active)
         VALUES ($1, $2, $3, $4, true)
         ON CONFLICT (user_uuid) DO NOTHING`,
        [
          userUuid, customerCode, data.customer_type || 'retail',
          data.notes ? SecurityUtils.sanitizeString(String(data.notes), { maxLength: 1000 }) : null,
        ],
      );

      const link = await client.query(
        `INSERT INTO sales.tenant_customers (tenant_uuid, business_uuid, user_uuid, credit_limit, opening_due, payment_terms_days)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (tenant_uuid, business_uuid, user_uuid) DO NOTHING`,
        [tenantUuid, businessUuid, userUuid, creditLimit, openingDue, termDays],
      );
      // What they already owed goes into the books with them (only for tenants with accounting).
      if (openingDue > 0 && link.rowCount) {
        await Bookkeeper.recordCustomerOpeningDue(client, scope, {
          customerUuid: userUuid, name, amount: openingDue, userId,
        });
      }

      const final = await client.query(
        `${SELECT_ROW}
         ${FROM}
         WHERE tc.tenant_uuid = $1 AND tc.business_uuid = $3 AND c.user_uuid = $2 LIMIT 1`,
        [tenantUuid, userUuid, businessUuid],
      );
      return final.rows[0];
    });
  }

  static async updateCustomer(scope, userUuid, data = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(userUuid)) throw fail(400, 'অবৈধ কাস্টমার UUID');
    const creditLimit = money(data.credit_limit, 'বাকির সীমা (credit_limit)');
    const termDays = parseTermDays(data.payment_terms_days); // undefined = keep, null = no term

    return SafeQuery.transaction(async (client) => {
      const check = await client.query(
        'SELECT 1 FROM sales.tenant_customers WHERE tenant_uuid = $1 AND business_uuid = $3 AND user_uuid = $2',
        [tenantUuid, userUuid, businessUuid],
      );
      if (!check.rowCount) throw fail(404, 'কাস্টমার পাওয়া যায়নি');

      // Name / phone belong to the person: a shop may only edit a shop-only customer (no email / Grameen login).
      const fields = []; const params = [userUuid];
      if (data.name) { params.push(SecurityUtils.sanitizeString(String(data.name).trim(), { maxLength: 255 })); fields.push(`first_name = $${params.length}`, 'last_name = NULL'); }
      if (data.phone) { params.push(SecurityUtils.sanitizePhone(String(data.phone))); fields.push(`phone = $${params.length}`); }
      if (fields.length) {
        await client.query(
          `UPDATE core.user_cache SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP
           WHERE user_uuid = $1 AND email IS NULL`,
          params,
        );
      }

      if (creditLimit !== undefined) {
        await client.query(
          `UPDATE sales.tenant_customers SET credit_limit = $1, updated_at = CURRENT_TIMESTAMP
           WHERE tenant_uuid = $2 AND business_uuid = $4 AND user_uuid = $3`,
          [creditLimit, tenantUuid, userUuid, businessUuid],
        );
      }

      if (termDays !== undefined) {
        await client.query(
          `UPDATE sales.tenant_customers SET payment_terms_days = $1, updated_at = CURRENT_TIMESTAMP
           WHERE tenant_uuid = $2 AND business_uuid = $4 AND user_uuid = $3`,
          [termDays, tenantUuid, userUuid, businessUuid],
        );
      }

      const cFields = []; const cParams = [];
      const cpush = (col, val) => { cParams.push(val); cFields.push(`${col} = $${cParams.length}`); };
      if (data.customer_type !== undefined) cpush('customer_type', String(data.customer_type).slice(0, 50));
      if (data.notes !== undefined) cpush('notes', data.notes ? SecurityUtils.sanitizeString(String(data.notes), { maxLength: 1000 }) : null);
      if (cFields.length) {
        cParams.push(userUuid);
        await client.query(`UPDATE sales.customers SET ${cFields.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE user_uuid = $${cParams.length}`, cParams);
      }

      const final = await client.query(
        `${SELECT_ROW}
         ${FROM}
         WHERE tc.tenant_uuid = $1 AND tc.business_uuid = $3 AND c.user_uuid = $2 LIMIT 1`,
        [tenantUuid, userUuid, businessUuid],
      );
      return final.rows[0] || null;
    });
  }

  static async getPurchaseHistory(scope, userUuid, { limit = 20, offset = 0 } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(userUuid)) throw fail(400, 'অবৈধ কাস্টমার UUID');
    const result = await SafeQuery.execute(
      `SELECT o.order_uuid, o.order_number, o.order_date::text AS order_date, o.sale_type,
              o.subtotal, o.discount_amount, o.tax_amount, o.total_amount,
              o.paid_amount, o.due_amount, o.status, o.payment_status, o.payment_method,
              o.created_at,
              (SELECT COUNT(oi.id)::int FROM sales.order_items oi WHERE oi.order_uuid = o.order_uuid) AS item_count
       FROM sales.orders o
       WHERE o.tenant_uuid = $1 AND o.business_uuid = $5 AND o.customer_uuid = $2 AND ${isSaleSql('o')}
       ORDER BY o.created_at DESC
       LIMIT $3 OFFSET $4`,
      [tenantUuid, userUuid, Math.min(Number(limit) || 20, 200), Number(offset) || 0, businessUuid],
    );
    return result.rows;
  }

  /** What the customer owes this shop (same figure as halkhata). */
  static async getCustomerBalance(scope, userUuid) {
    const customer = await this.getCustomer(scope, userUuid);
    if (!customer) throw fail(404, 'কাস্টমার পাওয়া যায়নি');
    const due = Number(customer.due || 0);
    return { due, current_balance: due, credit_limit: Number(customer.credit_limit || 0) };
  }
}

module.exports = CustomerModel;
