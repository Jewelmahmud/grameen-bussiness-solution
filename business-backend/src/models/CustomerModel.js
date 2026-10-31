const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');

class CustomerModel {
  static async listCustomers(tenantUuid, { search, customerType, isActive, limit = 50, offset = 0 } = {}) {
    const params = [tenantUuid];
    const conds = ['tc.tenant_uuid = $1'];

    if (search) {
      params.push(`%${search}%`);
      const n = params.length;
      conds.push(`(uc.full_name ILIKE $${n} OR uc.phone ILIKE $${n} OR c.customer_code ILIKE $${n})`);
    }
    if (customerType) {
      params.push(customerType); conds.push(`c.customer_type = $${params.length}`);
    }
    if (isActive !== undefined) {
      params.push(isActive); conds.push(`c.is_active = $${params.length}`);
    }

    params.push(Math.min(Number(limit) || 50, 500));
    params.push(Number(offset) || 0);

    const result = await SafeQuery.execute(
      `SELECT c.user_uuid, c.customer_code, c.customer_type,
              c.opening_balance, c.current_balance, c.credit_limit,
              c.loyalty_points, c.notes, c.is_active,
              uc.full_name AS name, uc.email, uc.phone, uc.avatar_url
       FROM sales.tenant_customers tc
       JOIN sales.customers c ON c.user_uuid = tc.user_uuid
       LEFT JOIN core.user_cache uc ON uc.uuid = c.user_uuid
       WHERE ${conds.join(' AND ')}
       ORDER BY uc.full_name
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return result.rows;
  }

  static async countCustomers(tenantUuid, { search, customerType, isActive } = {}) {
    const params = [tenantUuid];
    const conds = ['tc.tenant_uuid = $1'];

    if (search) {
      params.push(`%${search}%`);
      const n = params.length;
      conds.push(`(uc.full_name ILIKE $${n} OR uc.phone ILIKE $${n} OR c.customer_code ILIKE $${n})`);
    }
    if (customerType) { params.push(customerType); conds.push(`c.customer_type = $${params.length}`); }
    if (isActive !== undefined) { params.push(isActive); conds.push(`c.is_active = $${params.length}`); }

    const result = await SafeQuery.execute(
      `SELECT COUNT(*) AS total
       FROM sales.tenant_customers tc
       JOIN sales.customers c ON c.user_uuid = tc.user_uuid
       LEFT JOIN core.user_cache uc ON uc.uuid = c.user_uuid
       WHERE ${conds.join(' AND ')}`,
      params,
    );
    return Number(result.rows[0]?.total || 0);
  }

  static async getCustomer(tenantUuid, userUuid) {
    if (!SecurityUtils.isValidUUID(userUuid)) {
      const err = new Error('অবৈধ কাস্টমার UUID'); err.statusCode = 400; throw err;
    }
    const result = await SafeQuery.execute(
      `SELECT c.user_uuid, c.customer_code, c.customer_type,
              c.opening_balance, c.current_balance, c.credit_limit,
              c.loyalty_points, c.notes, c.is_active,
              uc.full_name AS name, uc.email, uc.phone, uc.avatar_url
       FROM sales.tenant_customers tc
       JOIN sales.customers c ON c.user_uuid = tc.user_uuid
       LEFT JOIN core.user_cache uc ON uc.uuid = c.user_uuid
       WHERE tc.tenant_uuid = $1 AND c.user_uuid = $2
       LIMIT 1`,
      [tenantUuid, userUuid],
    );
    return result.rows[0] || null;
  }

  static async _generateCustomerCode(tenantUuid) {
    const result = await SafeQuery.execute(
      `SELECT COUNT(*) AS cnt
       FROM sales.tenant_customers WHERE tenant_uuid = $1`,
      [tenantUuid],
    );
    const n = Number(result.rows[0]?.cnt || 0) + 1;
    return `CUS-${String(n).padStart(5, '0')}`;
  }

  static async createCustomer(tenantUuid, data = {}) {
    const name = SecurityUtils.sanitizeString(data.name || '', { maxLength: 255 });
    if (!name) { const err = new Error('কাস্টমারের নাম প্রয়োজন'); err.statusCode = 400; throw err; }

    return SafeQuery.transaction(async (client) => {
      // Determine user_uuid: use provided one or generate a new local UUID
      let userUuid = data.user_uuid && SecurityUtils.isValidUUID(data.user_uuid)
        ? data.user_uuid
        : null;

      if (!userUuid) {
        // Create a minimal user_cache entry for a local customer
        const newUuidRes = await client.query(`SELECT gen_random_uuid() AS uuid`);
        userUuid = newUuidRes.rows[0].uuid;
      }

      // Upsert into core.user_cache
      const email = data.email ? SecurityUtils.sanitizeEmail(data.email) : null;
      const phone = data.phone ? SecurityUtils.sanitizePhone(data.phone) : null;
      await client.query(
        `INSERT INTO core.user_cache (uuid, full_name, email, phone)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (uuid) DO UPDATE
         SET full_name = COALESCE(EXCLUDED.full_name, core.user_cache.full_name),
             email = COALESCE(EXCLUDED.email, core.user_cache.email),
             phone = COALESCE(EXCLUDED.phone, core.user_cache.phone),
             updated_at = CURRENT_TIMESTAMP`,
        [userUuid, name, email, phone],
      );

      const customerCode = data.customer_code
        ? SecurityUtils.sanitizeString(data.customer_code, { maxLength: 50 })
        : await this._generateCustomerCode(tenantUuid);

      // Insert into sales.customers (upsert in case user already exists as customer globally)
      await client.query(
        `INSERT INTO sales.customers
           (user_uuid, customer_code, customer_type, opening_balance, credit_limit, notes, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (user_uuid) DO NOTHING`,
        [
          userUuid,
          customerCode,
          data.customer_type || 'retail',
          Number(data.opening_balance) || 0,
          Number(data.credit_limit) || 0,
          data.notes ? SecurityUtils.sanitizeString(data.notes, { maxLength: 1000 }) : null,
          data.is_active !== undefined ? Boolean(data.is_active) : true,
        ],
      );

      // Link to this tenant
      await client.query(
        `INSERT INTO sales.tenant_customers (tenant_uuid, user_uuid)
         VALUES ($1, $2)
         ON CONFLICT (tenant_uuid, user_uuid) DO NOTHING`,
        [tenantUuid, userUuid],
      );

      const finalRes = await client.query(
        `SELECT c.user_uuid, c.customer_code, c.customer_type,
                c.opening_balance, c.current_balance, c.credit_limit,
                c.loyalty_points, c.notes, c.is_active,
                uc.full_name AS name, uc.email, uc.phone
         FROM sales.customers c
         LEFT JOIN core.user_cache uc ON uc.uuid = c.user_uuid
         WHERE c.user_uuid = $1 LIMIT 1`,
        [userUuid],
      );
      return finalRes.rows[0];
    });
  }

  static async updateCustomer(tenantUuid, userUuid, data = {}) {
    if (!SecurityUtils.isValidUUID(userUuid)) {
      const err = new Error('অবৈধ কাস্টমার UUID'); err.statusCode = 400; throw err;
    }

    return SafeQuery.transaction(async (client) => {
      // Verify customer belongs to this tenant
      const check = await client.query(
        `SELECT 1 FROM sales.tenant_customers WHERE tenant_uuid = $1 AND user_uuid = $2`,
        [tenantUuid, userUuid],
      );
      if (!check.rowCount) { const err = new Error('কাস্টমার পাওয়া যায়নি'); err.statusCode = 404; throw err; }

      // Update user_cache if name/email/phone provided
      if (data.name || data.email || data.phone) {
        const ucFields = []; const ucParams = [userUuid]; let ucIdx = 2;
        if (data.name) { ucFields.push(`full_name = $${ucIdx++}`); ucParams.push(SecurityUtils.sanitizeString(data.name, { maxLength: 255 })); }
        if (data.email) { ucFields.push(`email = $${ucIdx++}`); ucParams.push(SecurityUtils.sanitizeEmail(data.email)); }
        if (data.phone) { ucFields.push(`phone = $${ucIdx++}`); ucParams.push(SecurityUtils.sanitizePhone(data.phone)); }
        if (ucFields.length) {
          ucFields.push('updated_at = CURRENT_TIMESTAMP');
          await client.query(
            `UPDATE core.user_cache SET ${ucFields.join(', ')} WHERE uuid = $1`,
            ucParams,
          );
        }
      }

      // Update sales.customers
      const cFields = []; const cParams = []; let cIdx = 1;
      const cpush = (col, val) => { cFields.push(`${col} = $${cIdx++}`); cParams.push(val); };

      if (data.customer_code !== undefined) cpush('customer_code', SecurityUtils.sanitizeString(data.customer_code, { maxLength: 50 }));
      if (data.customer_type !== undefined) cpush('customer_type', data.customer_type);
      if (data.opening_balance !== undefined) cpush('opening_balance', Number(data.opening_balance) || 0);
      if (data.credit_limit !== undefined) cpush('credit_limit', Number(data.credit_limit) || 0);
      if (data.notes !== undefined) cpush('notes', data.notes ? SecurityUtils.sanitizeString(data.notes, { maxLength: 1000 }) : null);
      if (data.is_active !== undefined) cpush('is_active', Boolean(data.is_active));

      if (cFields.length) {
        cParams.push(userUuid);
        await client.query(
          `UPDATE sales.customers SET ${cFields.join(', ')} WHERE user_uuid = $${cIdx}`,
          cParams,
        );
      }

      const finalRes = await client.query(
        `SELECT c.user_uuid, c.customer_code, c.customer_type,
                c.opening_balance, c.current_balance, c.credit_limit,
                c.loyalty_points, c.notes, c.is_active,
                uc.full_name AS name, uc.email, uc.phone
         FROM sales.customers c
         LEFT JOIN core.user_cache uc ON uc.uuid = c.user_uuid
         WHERE c.user_uuid = $1 LIMIT 1`,
        [userUuid],
      );
      return finalRes.rows[0] || null;
    });
  }

  static async getPurchaseHistory(tenantUuid, userUuid, { limit = 20, offset = 0 } = {}) {
    if (!SecurityUtils.isValidUUID(userUuid)) {
      const err = new Error('অবৈধ কাস্টমার UUID'); err.statusCode = 400; throw err;
    }
    const result = await SafeQuery.execute(
      `SELECT o.order_uuid, o.order_number, o.order_date, o.sale_type,
              o.subtotal, o.discount_amount, o.tax_amount, o.total_amount,
              o.paid_amount, o.due_amount, o.status, o.payment_status,
              o.created_at,
              COUNT(oi.id) AS item_count
       FROM sales.orders o
       LEFT JOIN sales.order_items oi ON oi.order_uuid = o.order_uuid
       WHERE o.tenant_uuid = $1 AND o.user_uuid = $2
       GROUP BY o.order_uuid, o.order_number, o.order_date, o.sale_type,
                o.subtotal, o.discount_amount, o.tax_amount, o.total_amount,
                o.paid_amount, o.due_amount, o.status, o.payment_status, o.created_at
       ORDER BY o.created_at DESC
       LIMIT $3 OFFSET $4`,
      [tenantUuid, userUuid, Math.min(Number(limit) || 20, 200), Number(offset) || 0],
    );
    return result.rows;
  }

  static async getCustomerBalance(tenantUuid, userUuid) {
    if (!SecurityUtils.isValidUUID(userUuid)) {
      const err = new Error('অবৈধ কাস্টমার UUID'); err.statusCode = 400; throw err;
    }
    // Get balance from both current_balance in customers table and general_ledger via AR account
    const result = await SafeQuery.execute(
      `SELECT c.current_balance,
              COALESCE(
                (SELECT SUM(gl.debit_amount) - SUM(gl.credit_amount)
                 FROM finance.customer_account_mapping cam
                 JOIN finance.general_ledger gl ON gl.account_uuid = cam.account_receivable_uuid
                 WHERE cam.tenant_uuid = $1 AND cam.user_uuid = $2 AND cam.is_active = true),
                c.current_balance
              ) AS ledger_balance
       FROM sales.customers c
       WHERE c.user_uuid = $2
       LIMIT 1`,
      [tenantUuid, userUuid],
    );
    return result.rows[0] || { current_balance: 0, ledger_balance: 0 };
  }
}

module.exports = CustomerModel;
