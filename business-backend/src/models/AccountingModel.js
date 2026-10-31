const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');

class AccountingModel {
  // ─── Helpers ────────────────────────────────────────────────────────────────

  static _today() {
    return new Date().toISOString().slice(0, 10).replace(/-/g, '');
  }

  static async _nextSeq(tenantUuid, table, numberCol, prefix) {
    const result = await SafeQuery.execute(
      `SELECT COUNT(*) AS cnt FROM ${table} WHERE tenant_uuid = $1`,
      [tenantUuid],
    );
    const n = Number(result.rows[0]?.cnt || 0) + 1;
    return `${prefix}${this._today()}-${String(n).padStart(4, '0')}`;
  }

  // ─── Chart of Accounts ─────────────────────────────────────────────────────

  static async listAccounts(tenantUuid, { type, isActive, parentUuid } = {}) {
    const params = [tenantUuid];
    const conds = ['a.tenant_uuid = $1'];

    if (type) { params.push(type); conds.push(`a.account_type = $${params.length}`); }
    if (isActive !== undefined) { params.push(isActive); conds.push(`a.is_active = $${params.length}`); }
    if (parentUuid && SecurityUtils.isValidUUID(parentUuid)) {
      params.push(parentUuid); conds.push(`a.parent_account_uuid = $${params.length}`);
    }

    const result = await SafeQuery.execute(
      `SELECT a.account_uuid, a.account_code, a.account_name, a.account_name_bn,
              a.account_type, a.account_category, a.parent_account_uuid,
              a.is_active, a.is_system_account, a.opening_balance, a.current_balance,
              a.description, a.created_at, a.updated_at,
              pa.account_name AS parent_name
       FROM finance.chart_of_accounts a
       LEFT JOIN finance.chart_of_accounts pa ON pa.account_uuid = a.parent_account_uuid
       WHERE ${conds.join(' AND ')}
       ORDER BY a.account_code`,
      params,
    );
    return result.rows;
  }

  static async getAccount(tenantUuid, accountUuid) {
    if (!SecurityUtils.isValidUUID(accountUuid)) {
      const err = new Error('অবৈধ অ্যাকাউন্ট UUID'); err.statusCode = 400; throw err;
    }
    const result = await SafeQuery.execute(
      `SELECT a.account_uuid, a.account_code, a.account_name, a.account_name_bn,
              a.account_type, a.account_category, a.parent_account_uuid,
              a.is_active, a.is_system_account, a.opening_balance, a.current_balance,
              a.description, a.notes, a.created_at, a.updated_at
       FROM finance.chart_of_accounts a
       WHERE a.tenant_uuid = $1 AND a.account_uuid = $2
       LIMIT 1`,
      [tenantUuid, accountUuid],
    );
    return result.rows[0] || null;
  }

  static async createAccount(tenantUuid, data = {}, createdByUuid = null) {
    const name = SecurityUtils.sanitizeString(data.account_name || '', { maxLength: 255 });
    const code = SecurityUtils.sanitizeString(data.account_code || '', { maxLength: 50 });
    if (!name) { const err = new Error('অ্যাকাউন্টের নাম প্রয়োজন'); err.statusCode = 400; throw err; }
    if (!code) { const err = new Error('অ্যাকাউন্ট কোড প্রয়োজন'); err.statusCode = 400; throw err; }

    const validTypes = ['asset', 'liability', 'equity', 'revenue', 'expense'];
    if (!validTypes.includes(data.account_type)) {
      const err = new Error(`অ্যাকাউন্ট ধরন অবৈধ (${validTypes.join('/')})`); err.statusCode = 400; throw err;
    }

    const result = await SafeQuery.execute(
      `INSERT INTO finance.chart_of_accounts
         (tenant_uuid, account_code, account_name, account_name_bn, account_type,
          account_category, parent_account_uuid, opening_balance, description, notes,
          is_active, is_system_account, created_by_uuid)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,false,$12)
       RETURNING account_uuid, account_code, account_name, account_name_bn, account_type,
                 account_category, parent_account_uuid, is_active, opening_balance,
                 current_balance, created_at`,
      [
        tenantUuid, code, name,
        data.account_name_bn ? SecurityUtils.sanitizeString(data.account_name_bn, { maxLength: 255 }) : null,
        data.account_type,
        data.account_category ? SecurityUtils.sanitizeString(data.account_category, { maxLength: 100 }) : null,
        data.parent_account_uuid && SecurityUtils.isValidUUID(data.parent_account_uuid) ? data.parent_account_uuid : null,
        Number(data.opening_balance) || 0,
        data.description ? SecurityUtils.sanitizeString(data.description, { maxLength: 1000 }) : null,
        data.notes ? SecurityUtils.sanitizeString(data.notes, { maxLength: 1000 }) : null,
        data.is_active !== undefined ? Boolean(data.is_active) : true,
        createdByUuid || null,
      ],
    );
    return result.rows[0];
  }

  static async updateAccount(tenantUuid, accountUuid, data = {}) {
    if (!SecurityUtils.isValidUUID(accountUuid)) {
      const err = new Error('অবৈধ অ্যাকাউন্ট UUID'); err.statusCode = 400; throw err;
    }

    const fields = []; const params = []; let idx = 1;
    const push = (col, val) => { fields.push(`${col} = $${idx++}`); params.push(val); };

    if (data.account_name !== undefined) push('account_name', SecurityUtils.sanitizeString(data.account_name, { maxLength: 255 }));
    if (data.account_name_bn !== undefined) push('account_name_bn', data.account_name_bn ? SecurityUtils.sanitizeString(data.account_name_bn, { maxLength: 255 }) : null);
    if (data.account_category !== undefined) push('account_category', data.account_category ? SecurityUtils.sanitizeString(data.account_category, { maxLength: 100 }) : null);
    if (data.description !== undefined) push('description', data.description ? SecurityUtils.sanitizeString(data.description, { maxLength: 1000 }) : null);
    if (data.notes !== undefined) push('notes', data.notes ? SecurityUtils.sanitizeString(data.notes, { maxLength: 1000 }) : null);
    if (data.is_active !== undefined) push('is_active', Boolean(data.is_active));
    if (data.parent_account_uuid !== undefined) push('parent_account_uuid', data.parent_account_uuid && SecurityUtils.isValidUUID(data.parent_account_uuid) ? data.parent_account_uuid : null);

    if (fields.length === 0) return this.getAccount(tenantUuid, accountUuid);
    fields.push('updated_at = CURRENT_TIMESTAMP');
    params.push(tenantUuid); params.push(accountUuid);

    const result = await SafeQuery.execute(
      `UPDATE finance.chart_of_accounts SET ${fields.join(', ')}
       WHERE tenant_uuid = $${idx} AND account_uuid = $${idx + 1}
       RETURNING account_uuid, account_code, account_name, account_name_bn, account_type,
                 account_category, is_active, current_balance, updated_at`,
      params,
    );
    return result.rows[0] || null;
  }

  static async deleteAccount(tenantUuid, accountUuid) {
    if (!SecurityUtils.isValidUUID(accountUuid)) {
      const err = new Error('অবৈধ অ্যাকাউন্ট UUID'); err.statusCode = 400; throw err;
    }
    const check = await SafeQuery.execute(
      `SELECT is_system_account FROM finance.chart_of_accounts
       WHERE tenant_uuid = $1 AND account_uuid = $2 LIMIT 1`,
      [tenantUuid, accountUuid],
    );
    if (!check.rows[0]) { const err = new Error('অ্যাকাউন্ট পাওয়া যায়নি'); err.statusCode = 404; throw err; }
    if (check.rows[0].is_system_account) { const err = new Error('সিস্টেম অ্যাকাউন্ট মুছে ফেলা যাবে না'); err.statusCode = 403; throw err; }

    const result = await SafeQuery.execute(
      `DELETE FROM finance.chart_of_accounts WHERE tenant_uuid = $1 AND account_uuid = $2`,
      [tenantUuid, accountUuid],
    );
    if (!result.rowCount) { const err = new Error('অ্যাকাউন্ট পাওয়া যায়নি'); err.statusCode = 404; throw err; }
    return true;
  }

  // ─── Journal Entries ───────────────────────────────────────────────────────

  static async listJournalEntries(tenantUuid, { status, startDate, endDate, limit = 20, offset = 0 } = {}) {
    const params = [tenantUuid];
    const conds = ['je.tenant_uuid = $1'];

    if (status) { params.push(status); conds.push(`je.status = $${params.length}`); }
    if (startDate) { params.push(startDate); conds.push(`je.entry_date >= $${params.length}::date`); }
    if (endDate) { params.push(endDate); conds.push(`je.entry_date <= $${params.length}::date`); }

    params.push(Math.min(Number(limit) || 20, 200));
    params.push(Number(offset) || 0);

    const result = await SafeQuery.execute(
      `SELECT je.entry_uuid, je.entry_number, je.entry_date, je.description,
              je.reference_type, je.reference_number, je.total_debit, je.total_credit,
              je.status, je.posted_at, je.created_at
       FROM finance.journal_entries je
       WHERE ${conds.join(' AND ')}
       ORDER BY je.entry_date DESC, je.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return result.rows;
  }

  static async getJournalEntry(tenantUuid, entryUuid) {
    if (!SecurityUtils.isValidUUID(entryUuid)) {
      const err = new Error('অবৈধ জার্নাল এন্ট্রি UUID'); err.statusCode = 400; throw err;
    }

    const [entryRes, linesRes] = await Promise.all([
      SafeQuery.execute(
        `SELECT entry_uuid, entry_number, entry_date, description, reference_type,
                reference_uuid, reference_number, total_debit, total_credit,
                status, posted_at, posted_by_uuid, created_by_uuid, created_at, updated_at
         FROM finance.journal_entries
         WHERE tenant_uuid = $1 AND entry_uuid = $2 LIMIT 1`,
        [tenantUuid, entryUuid],
      ),
      SafeQuery.execute(
        `SELECT jl.line_number, jl.account_uuid, jl.description,
                jl.debit_amount, jl.credit_amount,
                a.account_code, a.account_name
         FROM finance.journal_entry_lines jl
         LEFT JOIN finance.chart_of_accounts a ON a.account_uuid = jl.account_uuid
         WHERE jl.entry_uuid = $1
         ORDER BY jl.line_number`,
        [entryUuid],
      ),
    ]);

    const entry = entryRes.rows[0];
    if (!entry) return null;
    entry.lines = linesRes.rows;
    return entry;
  }

  static async createJournalEntry(tenantUuid, data = {}, createdByUuid = null) {
    const lines = Array.isArray(data.lines) ? data.lines : [];
    if (lines.length < 2) {
      const err = new Error('কমপক্ষে দুটি এন্ট্রি লাইন প্রয়োজন'); err.statusCode = 400; throw err;
    }

    const totalDebit = lines.reduce((s, l) => s + (Number(l.debit_amount) || 0), 0);
    const totalCredit = lines.reduce((s, l) => s + (Number(l.credit_amount) || 0), 0);
    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      const err = new Error('ডেবিট এবং ক্রেডিট সমান হতে হবে'); err.statusCode = 400; throw err;
    }

    return SafeQuery.transaction(async (client) => {
      const entryNumber = await this._nextSeq(tenantUuid, 'finance.journal_entries', 'entry_number', 'JE-');

      const entryRes = await client.query(
        `INSERT INTO finance.journal_entries
           (tenant_uuid, entry_number, entry_date, description, reference_type,
            reference_uuid, reference_number, total_debit, total_credit, status, created_by_uuid)
         VALUES ($1,$2,$3::date,$4,$5,$6,$7,$8,$9,'draft',$10)
         RETURNING entry_uuid, entry_number, entry_date, description, total_debit, total_credit, status, created_at`,
        [
          tenantUuid, entryNumber,
          data.entry_date || new Date().toISOString().slice(0, 10),
          SecurityUtils.sanitizeString(data.description || '', { maxLength: 1000 }),
          data.reference_type ? SecurityUtils.sanitizeString(data.reference_type, { maxLength: 50 }) : null,
          data.reference_uuid && SecurityUtils.isValidUUID(data.reference_uuid) ? data.reference_uuid : null,
          data.reference_number ? SecurityUtils.sanitizeString(data.reference_number, { maxLength: 100 }) : null,
          totalDebit, totalCredit,
          createdByUuid || null,
        ],
      );

      const entry = entryRes.rows[0];

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!line.account_uuid || !SecurityUtils.isValidUUID(line.account_uuid)) continue;
        await client.query(
          `INSERT INTO finance.journal_entry_lines
             (entry_uuid, account_uuid, line_number, description, debit_amount, credit_amount)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [
            entry.entry_uuid, line.account_uuid, i + 1,
            line.description ? SecurityUtils.sanitizeString(line.description, { maxLength: 500 }) : null,
            Number(line.debit_amount) || 0,
            Number(line.credit_amount) || 0,
          ],
        );
      }

      entry.lines = lines;
      return entry;
    });
  }

  static async postJournalEntry(tenantUuid, entryUuid, postedByUuid = null) {
    if (!SecurityUtils.isValidUUID(entryUuid)) {
      const err = new Error('অবৈধ জার্নাল এন্ট্রি UUID'); err.statusCode = 400; throw err;
    }

    return SafeQuery.transaction(async (client) => {
      const entryRes = await client.query(
        `SELECT entry_uuid, entry_date, status
         FROM finance.journal_entries
         WHERE tenant_uuid = $1 AND entry_uuid = $2 FOR UPDATE`,
        [tenantUuid, entryUuid],
      );
      const entry = entryRes.rows[0];
      if (!entry) { const err = new Error('জার্নাল এন্ট্রি পাওয়া যায়নি'); err.statusCode = 404; throw err; }
      if (entry.status !== 'draft') { const err = new Error('শুধুমাত্র ড্রাফট এন্ট্রি পোস্ট করা যাবে'); err.statusCode = 409; throw err; }

      const linesRes = await client.query(
        `SELECT jl.account_uuid, jl.debit_amount, jl.credit_amount, jl.description,
                a.account_type
         FROM finance.journal_entry_lines jl
         JOIN finance.chart_of_accounts a ON a.account_uuid = jl.account_uuid
         WHERE jl.entry_uuid = $1`,
        [entryUuid],
      );

      for (const line of linesRes.rows) {
        // Get current running balance for this account
        const balRes = await client.query(
          `SELECT COALESCE(current_balance, 0) AS balance
           FROM finance.chart_of_accounts WHERE account_uuid = $1 FOR UPDATE`,
          [line.account_uuid],
        );
        const currentBalance = Number(balRes.rows[0]?.balance || 0);

        // Calculate new balance: asset/expense = debit increases; liability/equity/revenue = credit increases
        const normalDebit = ['asset', 'expense'].includes(line.account_type);
        const newBalance = normalDebit
          ? currentBalance + Number(line.debit_amount) - Number(line.credit_amount)
          : currentBalance + Number(line.credit_amount) - Number(line.debit_amount);

        // Insert general ledger entry
        await client.query(
          `INSERT INTO finance.general_ledger
             (tenant_uuid, account_uuid, transaction_date, entry_uuid,
              debit_amount, credit_amount, running_balance, description)
           VALUES ($1,$2,$3::date,$4,$5,$6,$7,$8)`,
          [
            tenantUuid, line.account_uuid, entry.entry_date, entryUuid,
            Number(line.debit_amount), Number(line.credit_amount),
            newBalance, line.description,
          ],
        );

        // Update account current balance
        await client.query(
          `UPDATE finance.chart_of_accounts
           SET current_balance = $1, updated_at = CURRENT_TIMESTAMP
           WHERE account_uuid = $2`,
          [newBalance, line.account_uuid],
        );
      }

      // Mark entry as posted
      const updRes = await client.query(
        `UPDATE finance.journal_entries
         SET status = 'posted', posted_at = CURRENT_TIMESTAMP, posted_by_uuid = $1,
             updated_at = CURRENT_TIMESTAMP
         WHERE entry_uuid = $2
         RETURNING entry_uuid, status, posted_at`,
        [postedByUuid || null, entryUuid],
      );
      return updRes.rows[0];
    });
  }

  static async cancelJournalEntry(tenantUuid, entryUuid) {
    if (!SecurityUtils.isValidUUID(entryUuid)) {
      const err = new Error('অবৈধ জার্নাল এন্ট্রি UUID'); err.statusCode = 400; throw err;
    }
    const result = await SafeQuery.execute(
      `UPDATE finance.journal_entries
       SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
       WHERE tenant_uuid = $1 AND entry_uuid = $2 AND status = 'draft'
       RETURNING entry_uuid, status`,
      [tenantUuid, entryUuid],
    );
    if (!result.rowCount) {
      const err = new Error('শুধুমাত্র ড্রাফট এন্ট্রি বাতিল করা যাবে'); err.statusCode = 409; throw err;
    }
    return result.rows[0];
  }

  // ─── Expense Categories ────────────────────────────────────────────────────

  static async listExpenseCategories(tenantUuid, { isActive } = {}) {
    const params = [tenantUuid];
    const conds = ['tenant_uuid = $1'];
    if (isActive !== undefined) { params.push(isActive); conds.push(`is_active = $${params.length}`); }

    const result = await SafeQuery.execute(
      `SELECT category_uuid, name, description, is_active, created_at
       FROM finance.expense_categories WHERE ${conds.join(' AND ')} ORDER BY name`,
      params,
    );
    return result.rows;
  }

  static async createExpenseCategory(tenantUuid, data = {}) {
    const name = SecurityUtils.sanitizeString(data.name || '', { maxLength: 255 });
    if (!name) { const err = new Error('ক্যাটাগরির নাম প্রয়োজন'); err.statusCode = 400; throw err; }

    const result = await SafeQuery.execute(
      `INSERT INTO finance.expense_categories (tenant_uuid, name, description, is_active)
       VALUES ($1,$2,$3,$4)
       RETURNING category_uuid, name, description, is_active, created_at`,
      [tenantUuid, name, data.description ? SecurityUtils.sanitizeString(data.description, { maxLength: 500 }) : null, data.is_active !== undefined ? Boolean(data.is_active) : true],
    );
    return result.rows[0];
  }

  static async updateExpenseCategory(tenantUuid, categoryUuid, data = {}) {
    if (!SecurityUtils.isValidUUID(categoryUuid)) {
      const err = new Error('অবৈধ ক্যাটাগরি UUID'); err.statusCode = 400; throw err;
    }
    const fields = []; const params = []; let idx = 1;
    if (data.name !== undefined) { fields.push(`name = $${idx++}`); params.push(SecurityUtils.sanitizeString(data.name, { maxLength: 255 })); }
    if (data.description !== undefined) { fields.push(`description = $${idx++}`); params.push(data.description ? SecurityUtils.sanitizeString(data.description, { maxLength: 500 }) : null); }
    if (data.is_active !== undefined) { fields.push(`is_active = $${idx++}`); params.push(Boolean(data.is_active)); }

    if (!fields.length) return null;
    params.push(tenantUuid); params.push(categoryUuid);
    const result = await SafeQuery.execute(
      `UPDATE finance.expense_categories SET ${fields.join(', ')}
       WHERE tenant_uuid = $${idx} AND category_uuid = $${idx + 1}
       RETURNING category_uuid, name, description, is_active`,
      params,
    );
    return result.rows[0] || null;
  }

  static async deleteExpenseCategory(tenantUuid, categoryUuid) {
    if (!SecurityUtils.isValidUUID(categoryUuid)) {
      const err = new Error('অবৈধ ক্যাটাগরি UUID'); err.statusCode = 400; throw err;
    }
    const result = await SafeQuery.execute(
      `DELETE FROM finance.expense_categories WHERE tenant_uuid = $1 AND category_uuid = $2`,
      [tenantUuid, categoryUuid],
    );
    if (!result.rowCount) { const err = new Error('ক্যাটাগরি পাওয়া যায়নি'); err.statusCode = 404; throw err; }
    return true;
  }

  // ─── Expenses ───────────────────────────────────────────────────────────────

  static async listExpenses(tenantUuid, { categoryUuid, startDate, endDate, limit = 20, offset = 0 } = {}) {
    const params = [tenantUuid];
    const conds = ['e.tenant_uuid = $1'];

    if (categoryUuid && SecurityUtils.isValidUUID(categoryUuid)) {
      params.push(categoryUuid); conds.push(`e.category_uuid = $${params.length}`);
    }
    if (startDate) { params.push(startDate); conds.push(`e.expense_date >= $${params.length}::date`); }
    if (endDate) { params.push(endDate); conds.push(`e.expense_date <= $${params.length}::date`); }

    params.push(Math.min(Number(limit) || 20, 200));
    params.push(Number(offset) || 0);

    const result = await SafeQuery.execute(
      `SELECT e.expense_uuid, e.expense_number, e.category_uuid, e.warehouse_uuid,
              e.expense_date, e.amount, e.payment_method_uuid, e.description,
              e.receipt_url, e.approved_by_uuid, e.created_by_uuid, e.created_at,
              ec.name AS category_name,
              pm.name AS payment_method_name
       FROM finance.expenses e
       LEFT JOIN finance.expense_categories ec ON ec.category_uuid = e.category_uuid
       LEFT JOIN finance.payment_methods pm ON pm.payment_method_uuid = e.payment_method_uuid
       WHERE ${conds.join(' AND ')}
       ORDER BY e.expense_date DESC, e.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return result.rows;
  }

  static async getExpense(tenantUuid, expenseUuid) {
    if (!SecurityUtils.isValidUUID(expenseUuid)) {
      const err = new Error('অবৈধ খরচ UUID'); err.statusCode = 400; throw err;
    }
    const result = await SafeQuery.execute(
      `SELECT e.expense_uuid, e.expense_number, e.category_uuid, e.warehouse_uuid,
              e.expense_date, e.amount, e.payment_method_uuid, e.description,
              e.receipt_url, e.approved_by_uuid, e.created_by_uuid, e.created_at, e.updated_at,
              ec.name AS category_name, pm.name AS payment_method_name
       FROM finance.expenses e
       LEFT JOIN finance.expense_categories ec ON ec.category_uuid = e.category_uuid
       LEFT JOIN finance.payment_methods pm ON pm.payment_method_uuid = e.payment_method_uuid
       WHERE e.tenant_uuid = $1 AND e.expense_uuid = $2 LIMIT 1`,
      [tenantUuid, expenseUuid],
    );
    return result.rows[0] || null;
  }

  static async createExpense(tenantUuid, data = {}, createdByUuid = null) {
    const amount = Number(data.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      const err = new Error('পরিমাণ ইতিবাচক সংখ্যা হতে হবে'); err.statusCode = 400; throw err;
    }

    const expenseNumber = await this._nextSeq(tenantUuid, 'finance.expenses', 'expense_number', 'EXP-');

    const result = await SafeQuery.execute(
      `INSERT INTO finance.expenses
         (tenant_uuid, expense_number, category_uuid, warehouse_uuid, expense_date,
          amount, payment_method_uuid, description, receipt_url, created_by_uuid)
       VALUES ($1,$2,$3,$4,$5::date,$6,$7,$8,$9,$10)
       RETURNING expense_uuid, expense_number, category_uuid, expense_date, amount,
                 payment_method_uuid, description, created_at`,
      [
        tenantUuid, expenseNumber,
        data.category_uuid && SecurityUtils.isValidUUID(data.category_uuid) ? data.category_uuid : null,
        data.warehouse_uuid && SecurityUtils.isValidUUID(data.warehouse_uuid) ? data.warehouse_uuid : null,
        data.expense_date || new Date().toISOString().slice(0, 10),
        amount,
        data.payment_method_uuid && SecurityUtils.isValidUUID(data.payment_method_uuid) ? data.payment_method_uuid : null,
        data.description ? SecurityUtils.sanitizeString(data.description, { maxLength: 1000 }) : null,
        data.receipt_url ? SecurityUtils.sanitizeURL(data.receipt_url) : null,
        createdByUuid || null,
      ],
    );
    return result.rows[0];
  }

  static async updateExpense(tenantUuid, expenseUuid, data = {}) {
    if (!SecurityUtils.isValidUUID(expenseUuid)) {
      const err = new Error('অবৈধ খরচ UUID'); err.statusCode = 400; throw err;
    }
    const fields = []; const params = []; let idx = 1;
    const push = (col, val) => { fields.push(`${col} = $${idx++}`); params.push(val); };

    if (data.category_uuid !== undefined) push('category_uuid', data.category_uuid && SecurityUtils.isValidUUID(data.category_uuid) ? data.category_uuid : null);
    if (data.expense_date !== undefined) push('expense_date', data.expense_date);
    if (data.amount !== undefined) push('amount', Number(data.amount) || 0);
    if (data.payment_method_uuid !== undefined) push('payment_method_uuid', data.payment_method_uuid && SecurityUtils.isValidUUID(data.payment_method_uuid) ? data.payment_method_uuid : null);
    if (data.description !== undefined) push('description', data.description ? SecurityUtils.sanitizeString(data.description, { maxLength: 1000 }) : null);

    if (!fields.length) return this.getExpense(tenantUuid, expenseUuid);
    fields.push('updated_at = CURRENT_TIMESTAMP');
    params.push(tenantUuid); params.push(expenseUuid);

    const result = await SafeQuery.execute(
      `UPDATE finance.expenses SET ${fields.join(', ')}
       WHERE tenant_uuid = $${idx} AND expense_uuid = $${idx + 1}
       RETURNING expense_uuid, expense_number, expense_date, amount, updated_at`,
      params,
    );
    return result.rows[0] || null;
  }

  static async deleteExpense(tenantUuid, expenseUuid) {
    if (!SecurityUtils.isValidUUID(expenseUuid)) {
      const err = new Error('অবৈধ খরচ UUID'); err.statusCode = 400; throw err;
    }
    const result = await SafeQuery.execute(
      `DELETE FROM finance.expenses WHERE tenant_uuid = $1 AND expense_uuid = $2`,
      [tenantUuid, expenseUuid],
    );
    if (!result.rowCount) { const err = new Error('খরচ পাওয়া যায়নি'); err.statusCode = 404; throw err; }
    return true;
  }

  // ─── Payment Methods ───────────────────────────────────────────────────────

  static async listPaymentMethods(tenantUuid, { isActive } = {}) {
    const params = [tenantUuid];
    const conds = ['tenant_uuid = $1'];
    if (isActive !== undefined) { params.push(isActive); conds.push(`is_active = $${params.length}`); }

    const result = await SafeQuery.execute(
      `SELECT payment_method_uuid, name, type, is_active, created_at
       FROM finance.payment_methods WHERE ${conds.join(' AND ')} ORDER BY name`,
      params,
    );
    return result.rows;
  }

  static async createPaymentMethod(tenantUuid, data = {}) {
    const name = SecurityUtils.sanitizeString(data.name || '', { maxLength: 100 });
    if (!name) { const err = new Error('পেমেন্ট পদ্ধতির নাম প্রয়োজন'); err.statusCode = 400; throw err; }

    const result = await SafeQuery.execute(
      `INSERT INTO finance.payment_methods (tenant_uuid, name, type, is_active)
       VALUES ($1,$2,$3::finance.payment_method_type,$4)
       RETURNING payment_method_uuid, name, type, is_active, created_at`,
      [tenantUuid, name, data.type || 'cash', data.is_active !== undefined ? Boolean(data.is_active) : true],
    );
    return result.rows[0];
  }

  static async updatePaymentMethod(tenantUuid, methodUuid, data = {}) {
    if (!SecurityUtils.isValidUUID(methodUuid)) {
      const err = new Error('অবৈধ পেমেন্ট পদ্ধতি UUID'); err.statusCode = 400; throw err;
    }
    const fields = []; const params = []; let idx = 1;
    if (data.name !== undefined) { fields.push(`name = $${idx++}`); params.push(SecurityUtils.sanitizeString(data.name, { maxLength: 100 })); }
    if (data.is_active !== undefined) { fields.push(`is_active = $${idx++}`); params.push(Boolean(data.is_active)); }

    if (!fields.length) return null;
    params.push(tenantUuid); params.push(methodUuid);
    const result = await SafeQuery.execute(
      `UPDATE finance.payment_methods SET ${fields.join(', ')}
       WHERE tenant_uuid = $${idx} AND payment_method_uuid = $${idx + 1}
       RETURNING payment_method_uuid, name, type, is_active`,
      params,
    );
    return result.rows[0] || null;
  }

  // ─── Payments ───────────────────────────────────────────────────────────────

  static async listPayments(tenantUuid, { referenceType, startDate, endDate, limit = 20, offset = 0 } = {}) {
    const params = [tenantUuid];
    const conds = ['p.tenant_uuid = $1'];

    if (referenceType) { params.push(referenceType); conds.push(`p.reference_type = $${params.length}`); }
    if (startDate) { params.push(startDate); conds.push(`p.payment_date >= $${params.length}::date`); }
    if (endDate) { params.push(endDate); conds.push(`p.payment_date <= $${params.length}::date`); }

    params.push(Math.min(Number(limit) || 20, 200));
    params.push(Number(offset) || 0);

    const result = await SafeQuery.execute(
      `SELECT p.payment_uuid, p.payment_number, p.payment_type, p.reference_type,
              p.reference_uuid, p.user_uuid, p.payment_date, p.amount,
              p.payment_method_uuid, p.transaction_id, p.bank_name, p.notes, p.created_at,
              pm.name AS payment_method_name
       FROM finance.payments p
       LEFT JOIN finance.payment_methods pm ON pm.payment_method_uuid = p.payment_method_uuid
       WHERE ${conds.join(' AND ')}
       ORDER BY p.payment_date DESC, p.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return result.rows;
  }

  static async getPayment(tenantUuid, paymentUuid) {
    if (!SecurityUtils.isValidUUID(paymentUuid)) {
      const err = new Error('অবৈধ পেমেন্ট UUID'); err.statusCode = 400; throw err;
    }
    const result = await SafeQuery.execute(
      `SELECT p.*, pm.name AS payment_method_name
       FROM finance.payments p
       LEFT JOIN finance.payment_methods pm ON pm.payment_method_uuid = p.payment_method_uuid
       WHERE p.tenant_uuid = $1 AND p.payment_uuid = $2 LIMIT 1`,
      [tenantUuid, paymentUuid],
    );
    return result.rows[0] || null;
  }

  static async createPayment(tenantUuid, data = {}, createdByUuid = null) {
    const amount = Number(data.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      const err = new Error('পরিমাণ ইতিবাচক সংখ্যা হতে হবে'); err.statusCode = 400; throw err;
    }
    if (!data.payment_method_uuid || !SecurityUtils.isValidUUID(data.payment_method_uuid)) {
      const err = new Error('পেমেন্ট পদ্ধতি UUID প্রয়োজন'); err.statusCode = 400; throw err;
    }

    const paymentNumber = await this._nextSeq(tenantUuid, 'finance.payments', 'payment_number', 'PAY-');

    const result = await SafeQuery.execute(
      `INSERT INTO finance.payments
         (tenant_uuid, payment_number, payment_type, reference_type, reference_uuid,
          user_uuid, supplier_uuid, payment_date, amount, payment_method_uuid,
          transaction_id, mobile_banking_number, bank_name, cheque_number, notes, created_by_uuid)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date,$9,$10,$11,$12,$13,$14,$15,$16)
       RETURNING payment_uuid, payment_number, payment_type, amount, payment_date, created_at`,
      [
        tenantUuid, paymentNumber,
        data.payment_type ? SecurityUtils.sanitizeString(data.payment_type, { maxLength: 50 }) : 'received',
        data.reference_type ? SecurityUtils.sanitizeString(data.reference_type, { maxLength: 50 }) : null,
        data.reference_uuid && SecurityUtils.isValidUUID(data.reference_uuid) ? data.reference_uuid : null,
        data.user_uuid && SecurityUtils.isValidUUID(data.user_uuid) ? data.user_uuid : null,
        data.supplier_uuid && SecurityUtils.isValidUUID(data.supplier_uuid) ? data.supplier_uuid : null,
        data.payment_date || new Date().toISOString().slice(0, 10),
        amount,
        data.payment_method_uuid,
        data.transaction_id ? SecurityUtils.sanitizeString(data.transaction_id, { maxLength: 100 }) : null,
        data.mobile_banking_number ? SecurityUtils.sanitizePhone(data.mobile_banking_number) : null,
        data.bank_name ? SecurityUtils.sanitizeString(data.bank_name, { maxLength: 100 }) : null,
        data.cheque_number ? SecurityUtils.sanitizeString(data.cheque_number, { maxLength: 50 }) : null,
        data.notes ? SecurityUtils.sanitizeString(data.notes, { maxLength: 1000 }) : null,
        createdByUuid || null,
      ],
    );
    return result.rows[0];
  }

  // ─── Halkhata Events ────────────────────────────────────────────────────────

  static async listHalkhataEvents(tenantUuid, { status, limit = 20, offset = 0 } = {}) {
    const params = [tenantUuid];
    const conds = ['e.tenant_uuid = $1'];
    if (status) { params.push(status); conds.push(`e.status = $${params.length}`); }
    params.push(Math.min(Number(limit) || 20, 100));
    params.push(Number(offset) || 0);

    const result = await SafeQuery.execute(
      `SELECT event_uuid, event_name, event_name_bn, event_date, event_time, venue,
              treat_budget, total_invitations_sent, total_customers_attended,
              total_collected, status, is_active, created_at
       FROM finance.halkhata_events e
       WHERE ${conds.join(' AND ')}
       ORDER BY e.event_date DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return result.rows;
  }

  static async getHalkhataEvent(tenantUuid, eventUuid) {
    if (!SecurityUtils.isValidUUID(eventUuid)) {
      const err = new Error('অবৈধ হালখাতা ইভেন্ট UUID'); err.statusCode = 400; throw err;
    }

    const [evtRes, invRes] = await Promise.all([
      SafeQuery.execute(
        `SELECT * FROM finance.halkhata_events
         WHERE tenant_uuid = $1 AND event_uuid = $2 LIMIT 1`,
        [tenantUuid, eventUuid],
      ),
      SafeQuery.execute(
        `SELECT hi.invitation_uuid, hi.user_uuid, hi.invitation_code,
                hi.outstanding_balance, hi.status, hi.amount_paid,
                hi.sent_at, hi.attended_at, hi.treat_received,
                uc.full_name AS customer_name, uc.phone AS customer_phone
         FROM finance.halkhata_invitations hi
         LEFT JOIN core.user_cache uc ON uc.uuid = hi.user_uuid
         WHERE hi.tenant_uuid = $1 AND hi.event_uuid = $2
         ORDER BY hi.outstanding_balance DESC`,
        [tenantUuid, eventUuid],
      ),
    ]);

    const evt = evtRes.rows[0];
    if (!evt) return null;
    evt.invitations = invRes.rows;
    return evt;
  }

  static async createHalkhataEvent(tenantUuid, data = {}, createdByUuid = null) {
    const name = SecurityUtils.sanitizeString(data.event_name || '', { maxLength: 255 });
    if (!name) { const err = new Error('হালখাতা ইভেন্টের নাম প্রয়োজন'); err.statusCode = 400; throw err; }
    if (!data.event_date) { const err = new Error('হালখাতার তারিখ প্রয়োজন'); err.statusCode = 400; throw err; }

    const result = await SafeQuery.execute(
      `INSERT INTO finance.halkhata_events
         (tenant_uuid, event_name, event_name_bn, event_date, event_time, venue,
          description, invitation_message, invitation_message_bn,
          treat_budget, status, created_by_uuid)
       VALUES ($1,$2,$3,$4::date,$5::time,$6,$7,$8,$9,$10,'planned',$11)
       RETURNING event_uuid, event_name, event_date, status, created_at`,
      [
        tenantUuid, name,
        data.event_name_bn ? SecurityUtils.sanitizeString(data.event_name_bn, { maxLength: 255 }) : null,
        data.event_date,
        data.event_time || null,
        data.venue ? SecurityUtils.sanitizeString(data.venue, { maxLength: 255 }) : null,
        data.description ? SecurityUtils.sanitizeString(data.description, { maxLength: 2000 }) : null,
        data.invitation_message ? SecurityUtils.sanitizeString(data.invitation_message, { maxLength: 2000 }) : null,
        data.invitation_message_bn ? SecurityUtils.sanitizeString(data.invitation_message_bn, { maxLength: 2000 }) : null,
        Number(data.treat_budget) || 0,
        createdByUuid || null,
      ],
    );
    return result.rows[0];
  }

  static async updateHalkhataEvent(tenantUuid, eventUuid, data = {}) {
    if (!SecurityUtils.isValidUUID(eventUuid)) {
      const err = new Error('অবৈধ হালখাতা ইভেন্ট UUID'); err.statusCode = 400; throw err;
    }
    const fields = []; const params = []; let idx = 1;
    const push = (col, val) => { fields.push(`${col} = $${idx++}`); params.push(val); };

    if (data.event_name !== undefined) push('event_name', SecurityUtils.sanitizeString(data.event_name, { maxLength: 255 }));
    if (data.event_name_bn !== undefined) push('event_name_bn', data.event_name_bn ? SecurityUtils.sanitizeString(data.event_name_bn, { maxLength: 255 }) : null);
    if (data.event_date !== undefined) push('event_date', data.event_date);
    if (data.venue !== undefined) push('venue', data.venue ? SecurityUtils.sanitizeString(data.venue, { maxLength: 255 }) : null);
    if (data.status !== undefined && ['planned', 'active', 'completed', 'cancelled'].includes(data.status)) push('status', data.status);
    if (data.treat_budget !== undefined) push('treat_budget', Number(data.treat_budget) || 0);

    if (!fields.length) return this.getHalkhataEvent(tenantUuid, eventUuid);
    fields.push('updated_at = CURRENT_TIMESTAMP');
    params.push(tenantUuid); params.push(eventUuid);

    const result = await SafeQuery.execute(
      `UPDATE finance.halkhata_events SET ${fields.join(', ')}
       WHERE tenant_uuid = $${idx} AND event_uuid = $${idx + 1}
       RETURNING event_uuid, event_name, event_date, status, updated_at`,
      params,
    );
    return result.rows[0] || null;
  }

  static async sendHalkhataInvitations(tenantUuid, eventUuid, customerUuids = [], createdByUuid = null) {
    if (!SecurityUtils.isValidUUID(eventUuid)) {
      const err = new Error('অবৈধ হালখাতা ইভেন্ট UUID'); err.statusCode = 400; throw err;
    }

    return SafeQuery.transaction(async (client) => {
      const created = [];
      for (const userUuid of customerUuids) {
        if (!SecurityUtils.isValidUUID(userUuid)) continue;

        // Get outstanding balance from halkhata view
        const balRes = await client.query(
          `SELECT COALESCE(outstanding_balance, 0) AS balance
           FROM finance.api_halkhata_customer_balances
           WHERE tenant_uuid = $1 AND customer_uuid = $2 LIMIT 1`,
          [tenantUuid, userUuid],
        );
        const balance = Number(balRes.rows[0]?.balance || 0);

        const code = `HK${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
        const invRes = await client.query(
          `INSERT INTO finance.halkhata_invitations
             (tenant_uuid, event_uuid, user_uuid, invitation_code, outstanding_balance, status, created_by_uuid)
           VALUES ($1,$2,$3,$4,$5,'pending',$6)
           ON CONFLICT (tenant_uuid, invitation_code) DO NOTHING
           RETURNING invitation_uuid, user_uuid, invitation_code, outstanding_balance, status`,
          [tenantUuid, eventUuid, userUuid, code, balance, createdByUuid || null],
        );
        if (invRes.rows[0]) created.push(invRes.rows[0]);
      }

      // Update event invitation count
      await client.query(
        `UPDATE finance.halkhata_events
         SET total_invitations_sent = total_invitations_sent + $1, updated_at = CURRENT_TIMESTAMP
         WHERE event_uuid = $2`,
        [created.length, eventUuid],
      );

      return created;
    });
  }

  static async recordHalkhataAttendance(tenantUuid, invitationUuid, data = {}, recordedByUuid = null) {
    if (!SecurityUtils.isValidUUID(invitationUuid)) {
      const err = new Error('অবৈধ আমন্ত্রণ UUID'); err.statusCode = 400; throw err;
    }
    const amountPaid = Number(data.amount_paid) || 0;

    return SafeQuery.transaction(async (client) => {
      const invRes = await client.query(
        `SELECT invitation_uuid, event_uuid, user_uuid, outstanding_balance, status
         FROM finance.halkhata_invitations
         WHERE tenant_uuid = $1 AND invitation_uuid = $2 FOR UPDATE`,
        [tenantUuid, invitationUuid],
      );
      const inv = invRes.rows[0];
      if (!inv) { const err = new Error('আমন্ত্রণ পাওয়া যায়নি'); err.statusCode = 404; throw err; }

      await client.query(
        `UPDATE finance.halkhata_invitations
         SET status = 'attended', attended_at = CURRENT_TIMESTAMP,
             amount_paid = $1, treat_received = $2, updated_at = CURRENT_TIMESTAMP
         WHERE invitation_uuid = $3`,
        [
          amountPaid,
          data.treat_received ? SecurityUtils.sanitizeString(data.treat_received, { maxLength: 255 }) : null,
          invitationUuid,
        ],
      );

      // Update event totals
      await client.query(
        `UPDATE finance.halkhata_events
         SET total_customers_attended = total_customers_attended + 1,
             total_collected = total_collected + $1,
             updated_at = CURRENT_TIMESTAMP
         WHERE event_uuid = $2`,
        [amountPaid, inv.event_uuid],
      );

      return { invitation_uuid: invitationUuid, amount_paid: amountPaid, status: 'attended' };
    });
  }
}

module.exports = AccountingModel;
