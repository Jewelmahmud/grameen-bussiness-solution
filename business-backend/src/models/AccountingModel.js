const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const { planExpense, isRealDate } = require('../finance/expenseRules');
const { planJournal, planAccount, MAX_AMOUNT } = require('../finance/journalRules');
const { ensureDefaultChart, ACCOUNT } = require('../finance/defaultChart');
const { reversalEntry } = require('../finance/postingRules');
const { round2 } = require('../purchasing/purchaseRules');
const { applyLinesToLedger } = require('../finance/ledger');
const Bookkeeper = require('../finance/bookkeeper');
const { nextFinanceNumber, ensurePaymentMethod } = require('../finance/financeHelpers');
const { todayInDhaka } = require('../warranty/warrantyRules');
const { assertScope } = require('../utils/businessScope');
const ApprovalModel = require('./ApprovalModel');
const { needsApproval } = require('../approvals/queueRules');

class AccountingModel {
  // ─── Helpers ────────────────────────────────────────────────────────────────

  static _today() {
    return new Date().toISOString().slice(0, 10).replace(/-/g, '');
  }

  static async _nextSeq(scope, table, numberCol, prefix) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const result = await SafeQuery.execute(
      `SELECT COUNT(*) AS cnt FROM ${table} WHERE tenant_uuid = $1 AND business_uuid = $2`,
      [tenantUuid, businessUuid],
    );
    const n = Number(result.rows[0]?.cnt || 0) + 1;
    return `${prefix}${this._today()}-${String(n).padStart(4, '0')}`;
  }

  // ─── Chart of Accounts ─────────────────────────────────────────────────────

  static async listAccounts(scope, { type, isActive, parentUuid } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const conds = ['a.tenant_uuid = $1', 'a.business_uuid = $2'];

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

  static async getAccount(scope, accountUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(accountUuid)) {
      const err = new Error('অবৈধ অ্যাকাউন্ট UUID'); err.statusCode = 400; throw err;
    }
    const result = await SafeQuery.execute(
      `SELECT a.account_uuid, a.account_code, a.account_name, a.account_name_bn,
              a.account_type, a.account_category, a.parent_account_uuid,
              a.is_active, a.is_system_account, a.opening_balance, a.current_balance,
              a.description, a.notes, a.created_at, a.updated_at
       FROM finance.chart_of_accounts a
       WHERE a.tenant_uuid = $1 AND a.business_uuid = $3 AND a.account_uuid = $2
       LIMIT 1`,
      [tenantUuid, accountUuid, businessUuid],
    );
    return result.rows[0] || null;
  }

  static _conflict(message) { const e = new Error(message); e.statusCode = 409; return e; }

  static async createAccount(scope, data = {}, createdByUuid = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const plan = planAccount(data);
    const parent = data.parent_account_uuid || null;
    if (parent && !SecurityUtils.isValidUUID(parent)) { const err = new Error('প্যারেন্ট অ্যাকাউন্ট অবৈধ'); err.statusCode = 400; throw err; }

    try {
      return await SafeQuery.transaction(async (client) => {
        await this._assertOwned(client, scope, 'finance.chart_of_accounts', 'account_uuid', parent, 'প্যারেন্ট অ্যাকাউন্ট');
        const result = await client.query(
          `INSERT INTO finance.chart_of_accounts
             (tenant_uuid, business_uuid, account_code, account_name, account_name_bn, account_type,
              account_category, parent_account_uuid, opening_balance, current_balance, description, notes,
              is_active, is_system_account, created_by_uuid)
           VALUES ($1,$13,$2,$3,$4,$5,$6,$7,$8,$8,$9,$10,$11,false,$12)
           RETURNING account_uuid, account_code, account_name, account_name_bn, account_type,
                     account_category, parent_account_uuid, is_active, opening_balance,
                     current_balance, created_at`,
          [
            tenantUuid, plan.code, plan.name,
            data.account_name_bn ? SecurityUtils.sanitizeString(data.account_name_bn, { maxLength: 255 }) : null,
            plan.type,
            data.account_category ? SecurityUtils.sanitizeString(data.account_category, { maxLength: 100 }) : null,
            parent,
            plan.openingBalance,
            data.description ? SecurityUtils.sanitizeString(data.description, { maxLength: 1000 }) : null,
            data.notes ? SecurityUtils.sanitizeString(data.notes, { maxLength: 1000 }) : null,
            data.is_active !== undefined ? Boolean(data.is_active) : true,
            createdByUuid || null,
            businessUuid,
          ],
        );
        if (plan.openingBalance !== 0) await this._plugEquity(client, scope, plan.type, plan.openingBalance);
        return result.rows[0];
      });
    } catch (err) {
      if (err && err.code === '23505') throw this._conflict('এই কোডে অ্যাকাউন্ট আগেই আছে (account_code)');
      throw err;
    }
  }

  /**
   * The other side of an opening balance goes to Owner's Equity (3000), so the books still balance:
   * an asset opening balance adds to equity, a liability one takes away from it.
   */
  static async _plugEquity(client, scope, accountType, delta) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    await ensureDefaultChart(client, scope);
    const signed = accountType === 'asset' ? delta : -delta;
    await client.query(
      `UPDATE finance.chart_of_accounts
       SET opening_balance = opening_balance + $2, current_balance = current_balance + $2, updated_at = CURRENT_TIMESTAMP
       WHERE tenant_uuid = $1 AND business_uuid = $3 AND account_code = '${ACCOUNT.EQUITY}'`,
      [tenantUuid, signed, businessUuid],
    );
  }

  /** Create any missing default account for the tenant (idempotent) and return the chart. */
  static async seedDefaultAccounts(scope) {
    assertScope(scope);
    await SafeQuery.transaction((client) => ensureDefaultChart(client, scope));
    return this.listAccounts(scope);
  }

  /**
   * Opening balance of an account: what the business already had when its books started. Only
   * until the account has ledger entries; owner's equity takes the other side.
   */
  static async setOpeningBalance(scope, accountUuid, amount) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(accountUuid)) {
      const err = new Error('অবৈধ অ্যাকাউন্ট UUID'); err.statusCode = 400; throw err;
    }
    const n = typeof amount === 'number' || typeof amount === 'string' ? Number(amount) : NaN;
    if (amount === '' || !Number.isFinite(n) || Math.abs(n) > MAX_AMOUNT) {
      const err = new Error('প্রারম্ভিক জের অবৈধ (amount)'); err.statusCode = 400; throw err;
    }
    const opening = round2(n);

    return SafeQuery.transaction(async (client) => {
      const found = await client.query(
        `SELECT account_uuid, account_code, account_type, opening_balance FROM finance.chart_of_accounts WHERE tenant_uuid=$1 AND business_uuid=$3 AND account_uuid=$2 FOR UPDATE`,
        [tenantUuid, accountUuid, businessUuid],
      );
      const account = found.rows[0];
      if (!account) { const err = new Error('অ্যাকাউন্ট পাওয়া যায়নি'); err.statusCode = 404; throw err; }
      if (!['asset', 'liability'].includes(account.account_type)) {
        const err = new Error('প্রারম্ভিক জের শুধু সম্পদ (asset) ও দায় (liability) অ্যাকাউন্টে দেওয়া যায়'); err.statusCode = 400; throw err;
      }
      const used = await client.query(
        `SELECT 1 FROM finance.general_ledger WHERE tenant_uuid=$1 AND business_uuid=$3 AND account_uuid=$2 LIMIT 1`,
        [tenantUuid, accountUuid, businessUuid],
      );
      if (used.rows.length) throw this._conflict('এই অ্যাকাউন্টে লেনদেন শুরু হয়ে গেছে, প্রারম্ভিক জের বদলানো যাবে না');

      const delta = round2(opening - Number(account.opening_balance || 0));
      const updated = await client.query(
        `UPDATE finance.chart_of_accounts SET opening_balance = $3, current_balance = $3, updated_at = CURRENT_TIMESTAMP
         WHERE tenant_uuid = $1 AND business_uuid = $4 AND account_uuid = $2
         RETURNING account_uuid, account_code, account_name, account_type, opening_balance, current_balance`,
        [tenantUuid, accountUuid, opening, businessUuid],
      );
      if (delta !== 0) await this._plugEquity(client, scope, account.account_type, delta);
      return updated.rows[0];
    });
  }

  static async updateAccount(scope, accountUuid, data = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(accountUuid)) {
      const err = new Error('অবৈধ অ্যাকাউন্ট UUID'); err.statusCode = 400; throw err;
    }
    const parent = data.parent_account_uuid;
    if (parent) {
      if (!SecurityUtils.isValidUUID(parent)) { const err = new Error('প্যারেন্ট অ্যাকাউন্ট অবৈধ'); err.statusCode = 400; throw err; }
      if (parent === accountUuid) { const err = new Error('অ্যাকাউন্ট নিজের প্যারেন্ট হতে পারে না'); err.statusCode = 400; throw err; }
    }

    return SafeQuery.transaction(async (client) => {
      const fields = []; const params = []; let idx = 1;
      const push = (col, val) => { fields.push(`${col} = $${idx++}`); params.push(val); };

      if (data.account_name !== undefined) push('account_name', SecurityUtils.sanitizeString(data.account_name, { maxLength: 255 }));
      if (data.account_name_bn !== undefined) push('account_name_bn', data.account_name_bn ? SecurityUtils.sanitizeString(data.account_name_bn, { maxLength: 255 }) : null);
      if (data.account_category !== undefined) push('account_category', data.account_category ? SecurityUtils.sanitizeString(data.account_category, { maxLength: 100 }) : null);
      if (data.description !== undefined) push('description', data.description ? SecurityUtils.sanitizeString(data.description, { maxLength: 1000 }) : null);
      if (data.notes !== undefined) push('notes', data.notes ? SecurityUtils.sanitizeString(data.notes, { maxLength: 1000 }) : null);
      if (data.is_active !== undefined) push('is_active', Boolean(data.is_active));
      if (data.parent_account_uuid !== undefined) {
        await this._assertOwned(client, scope, 'finance.chart_of_accounts', 'account_uuid', parent || null, 'প্যারেন্ট অ্যাকাউন্ট');
        push('parent_account_uuid', parent || null);
      }

      if (fields.length === 0) return this.getAccount(scope, accountUuid);
      fields.push('updated_at = CURRENT_TIMESTAMP');
      params.push(tenantUuid); params.push(accountUuid); params.push(businessUuid);

      const result = await client.query(
        `UPDATE finance.chart_of_accounts SET ${fields.join(', ')}
         WHERE tenant_uuid = $${idx} AND account_uuid = $${idx + 1} AND business_uuid = $${idx + 2}
         RETURNING account_uuid, account_code, account_name, account_name_bn, account_type,
                   account_category, is_active, current_balance, updated_at`,
        params,
      );
      return result.rows[0] || null;
    });
  }

  static async deleteAccount(scope, accountUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(accountUuid)) {
      const err = new Error('অবৈধ অ্যাকাউন্ট UUID'); err.statusCode = 400; throw err;
    }
    const check = await SafeQuery.execute(
      `SELECT is_system_account FROM finance.chart_of_accounts
       WHERE tenant_uuid = $1 AND business_uuid = $3 AND account_uuid = $2 LIMIT 1`,
      [tenantUuid, accountUuid, businessUuid],
    );
    if (!check.rows[0]) { const err = new Error('অ্যাকাউন্ট পাওয়া যায়নি'); err.statusCode = 404; throw err; }
    if (check.rows[0].is_system_account) { const err = new Error('সিস্টেম অ্যাকাউন্ট মুছে ফেলা যাবে না'); err.statusCode = 403; throw err; }

    const used = await SafeQuery.execute(
      `SELECT 1 FROM finance.journal_entry_lines jl
       JOIN finance.journal_entries je ON je.entry_uuid = jl.entry_uuid
       WHERE je.tenant_uuid = $1 AND je.business_uuid = $3 AND jl.account_uuid = $2 LIMIT 1`,
      [tenantUuid, accountUuid, businessUuid],
    );
    if (used.rows.length) throw this._conflict('এই অ্যাকাউন্টে লেনদেন আছে, মুছতে পারবেন না; বন্ধ (নিষ্ক্রিয়) করুন');

    let result;
    try {
      result = await SafeQuery.execute(
        `DELETE FROM finance.chart_of_accounts WHERE tenant_uuid = $1 AND business_uuid = $3 AND account_uuid = $2`,
        [tenantUuid, accountUuid, businessUuid],
      );
    } catch (err) {
      if (err && err.code === '23503') throw this._conflict('এই অ্যাকাউন্টে লেনদেন আছে, মুছতে পারবেন না; বন্ধ (নিষ্ক্রিয়) করুন');
      throw err;
    }
    if (!result.rowCount) { const err = new Error('অ্যাকাউন্ট পাওয়া যায়নি'); err.statusCode = 404; throw err; }
    return true;
  }

  // ─── Journal Entries ───────────────────────────────────────────────────────

  static async listJournalEntries(scope, { status, startDate, endDate, limit = 20, offset = 0 } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const conds = ['je.tenant_uuid = $1', 'je.business_uuid = $2'];

    if (status) { params.push(status); conds.push(`je.status = $${params.length}`); }
    if (startDate) { params.push(startDate); conds.push(`je.entry_date >= $${params.length}::date`); }
    if (endDate) { params.push(endDate); conds.push(`je.entry_date <= $${params.length}::date`); }

    params.push(Math.min(Number(limit) || 20, 200));
    params.push(Number(offset) || 0);

    const result = await SafeQuery.execute(
      `SELECT je.entry_uuid, je.entry_number, je.entry_date::text AS entry_date, je.description,
              je.reference_type, je.reference_number, je.total_debit, je.total_credit,
              je.status, je.posted_at, je.created_at,
              EXISTS (
                SELECT 1 FROM finance.journal_entries rev
                WHERE rev.tenant_uuid = je.tenant_uuid
                  AND rev.business_uuid = je.business_uuid
                  AND rev.reference_type = 'reversal'
                  AND rev.reference_uuid = je.entry_uuid
              ) AS is_reversed
       FROM finance.journal_entries je
       WHERE ${conds.join(' AND ')}
       ORDER BY je.entry_date DESC, je.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return result.rows;
  }

  static async getJournalEntry(scope, entryUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(entryUuid)) {
      const err = new Error('অবৈধ জার্নাল এন্ট্রি UUID'); err.statusCode = 400; throw err;
    }

    const [entryRes, linesRes] = await Promise.all([
      SafeQuery.execute(
        `SELECT je.entry_uuid, je.entry_number, je.entry_date::text AS entry_date, je.description, je.reference_type,
                je.reference_uuid, je.reference_number, je.total_debit, je.total_credit,
                je.status, je.posted_at, je.posted_by_uuid, je.created_by_uuid, je.created_at, je.updated_at,
                EXISTS (
                  SELECT 1 FROM finance.journal_entries rev
                  WHERE rev.tenant_uuid = je.tenant_uuid
                    AND rev.business_uuid = je.business_uuid
                    AND rev.reference_type = 'reversal'
                    AND rev.reference_uuid = je.entry_uuid
                ) AS is_reversed
         FROM finance.journal_entries je
         WHERE je.tenant_uuid = $1 AND je.business_uuid = $3 AND je.entry_uuid = $2 LIMIT 1`,
        [tenantUuid, entryUuid, businessUuid],
      ),
      SafeQuery.execute(
        `SELECT jl.line_number, jl.account_uuid, jl.description,
                jl.debit_amount, jl.credit_amount,
                a.account_code, a.account_name, a.account_name_bn
         FROM finance.journal_entry_lines jl
         LEFT JOIN finance.chart_of_accounts a ON a.account_uuid = jl.account_uuid AND a.tenant_uuid = $2 AND a.business_uuid = $3
         WHERE jl.entry_uuid = $1
         ORDER BY jl.line_number`,
        [entryUuid, tenantUuid, businessUuid],
      ),
    ]);

    const entry = entryRes.rows[0];
    if (!entry) return null;
    entry.lines = linesRes.rows;
    return entry;
  }

  static async createJournalEntry(scope, data = {}, createdByUuid = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const plan = planJournal(data, { today: todayInDhaka() });
    const accountIds = [...new Set(plan.lines.map((l) => l.accountUuid))];
    const referenceUuid = data.reference_uuid && SecurityUtils.isValidUUID(data.reference_uuid) ? data.reference_uuid : null;

    return SafeQuery.transaction(async (client) => {
      // every account must be this business's and active
      const found = await client.query(
        `SELECT account_uuid, is_active FROM finance.chart_of_accounts WHERE tenant_uuid=$1 AND business_uuid=$2 AND account_uuid = ANY($3::uuid[])`,
        [tenantUuid, businessUuid, accountIds],
      );
      const usable = new Set(found.rows.filter((r) => r.is_active).map((r) => r.account_uuid));
      if (accountIds.some((id) => !usable.has(id))) {
        const err = new Error('এন্ট্রিতে এমন অ্যাকাউন্ট আছে যা পাওয়া যায়নি বা বন্ধ'); err.statusCode = 400; throw err;
      }

      const entryNumber = await nextFinanceNumber(client, scope, 'journal_entries', 'JE');
      const entryRes = await client.query(
        `INSERT INTO finance.journal_entries
           (tenant_uuid, business_uuid, entry_number, entry_date, description, reference_type,
            reference_uuid, reference_number, total_debit, total_credit, status, created_by_uuid)
         VALUES ($1,$11,$2,$3::date,$4,$5,$6,$7,$8,$9,'draft',$10)
         RETURNING entry_uuid, entry_number, entry_date::text AS entry_date, description, total_debit, total_credit, status, created_at`,
        [
          tenantUuid, entryNumber, plan.date, plan.description,
          data.reference_type ? SecurityUtils.sanitizeString(data.reference_type, { maxLength: 50 }) : null,
          referenceUuid,
          data.reference_number ? SecurityUtils.sanitizeString(data.reference_number, { maxLength: 100 }) : null,
          plan.totalDebit, plan.totalCredit,
          createdByUuid || null,
          businessUuid,
        ],
      );
      const entry = entryRes.rows[0];

      for (let i = 0; i < plan.lines.length; i++) {
        const line = plan.lines[i];
        await client.query(
          `INSERT INTO finance.journal_entry_lines
             (entry_uuid, account_uuid, line_number, description, debit_amount, credit_amount)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [entry.entry_uuid, line.accountUuid, i + 1, line.description, line.debit, line.credit],
        );
      }

      entry.lines = plan.lines.map((l, i) => ({
        line_number: i + 1, account_uuid: l.accountUuid, description: l.description, debit_amount: l.debit, credit_amount: l.credit,
      }));
      return entry;
    });
  }

  static async postJournalEntry(scope, entryUuid, postedByUuid = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(entryUuid)) {
      const err = new Error('অবৈধ জার্নাল এন্ট্রি UUID'); err.statusCode = 400; throw err;
    }

    return SafeQuery.transaction(async (client) => {
      const entryRes = await client.query(
        `SELECT entry_uuid, entry_date::text AS entry_date, status
         FROM finance.journal_entries
         WHERE tenant_uuid = $1 AND business_uuid = $3 AND entry_uuid = $2 FOR UPDATE`,
        [tenantUuid, entryUuid, businessUuid],
      );
      const entry = entryRes.rows[0];
      if (!entry) { const err = new Error('জার্নাল এন্ট্রি পাওয়া যায়নি'); err.statusCode = 404; throw err; }
      if (entry.status !== 'draft') { const err = new Error('শুধুমাত্র ড্রাফট এন্ট্রি পোস্ট করা যাবে'); err.statusCode = 409; throw err; }

      // accounts are looked up for THIS tenant only; a line whose account is missing, foreign or inactive stops the post.
      // Fixed order by account so two postings lock accounts in the same sequence.
      const linesRes = await client.query(
        `SELECT jl.account_uuid, jl.debit_amount, jl.credit_amount, jl.description,
                a.account_type, a.is_active
         FROM finance.journal_entry_lines jl
         LEFT JOIN finance.chart_of_accounts a ON a.account_uuid = jl.account_uuid AND a.tenant_uuid = $2 AND a.business_uuid = $3
         WHERE jl.entry_uuid = $1
         ORDER BY jl.account_uuid`,
        [entryUuid, tenantUuid, businessUuid],
      );
      const lines = linesRes.rows;
      if (lines.length < 2 || lines.some((l) => !l.account_type || !l.is_active)) {
        const err = new Error('এন্ট্রির কোনো অ্যাকাউন্ট পাওয়া যায়নি বা বন্ধ, পোস্ট করা যাবে না'); err.statusCode = 400; throw err;
      }
      const debit = round2(lines.reduce((s, l) => s + Number(l.debit_amount), 0));
      const credit = round2(lines.reduce((s, l) => s + Number(l.credit_amount), 0));
      if (debit !== credit) { const err = new Error('ডেবিট এবং ক্রেডিট সমান নয়, পোস্ট করা যাবে না'); err.statusCode = 400; throw err; }

      await applyLinesToLedger(client, { scope, entryUuid, date: entry.entry_date, lines });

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

  // ─── Inter-Account Transfers ────────────────────────────────────────────────

  static async createAccountTransfer(scope, data = {}, userUuid = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const fromUuid = data.from_account_uuid;
    const toUuid = data.to_account_uuid;
    if (!SecurityUtils.isValidUUID(fromUuid) || !SecurityUtils.isValidUUID(toUuid)) {
      const err = new Error('উৎস ও গন্তব্য অ্যাকাউন্ট UUID প্রয়োজন'); err.statusCode = 400; throw err;
    }
    if (fromUuid === toUuid) {
      const err = new Error('উৎস ও গন্তব্য অ্যাকাউন্ট একই হতে পারবে না'); err.statusCode = 400; throw err;
    }

    const rawAmount = Number(data.amount);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > MAX_AMOUNT) {
      const err = new Error('ট্রান্সফারের পরিমাণ শূন্যের চেয়ে বেশি হতে হবে'); err.statusCode = 400; throw err;
    }
    const amount = round2(rawAmount);

    const transferDate = data.transfer_date || todayInDhaka();
    if (!isRealDate(transferDate)) {
      const err = new Error('ট্রান্সফারের তারিখ অবৈধ'); err.statusCode = 400; throw err;
    }

    const note = data.description ? SecurityUtils.sanitizeString(data.description, { maxLength: 500 }) : '';
    const refNumber = data.reference ? SecurityUtils.sanitizeString(data.reference, { maxLength: 100 }) : null;

    return SafeQuery.transaction(async (client) => {
      const found = await client.query(
        `SELECT account_uuid, account_code, account_name, account_name_bn, account_type, is_active, current_balance
         FROM finance.chart_of_accounts
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND account_uuid = ANY($3::uuid[])`,
        [tenantUuid, businessUuid, [fromUuid, toUuid]],
      );
      const byId = new Map(found.rows.map((r) => [r.account_uuid, r]));
      const fromAcc = byId.get(fromUuid);
      const toAcc = byId.get(toUuid);

      if (!fromAcc || !toAcc) {
        const err = new Error('উৎস বা গন্তব্য অ্যাকাউন্ট পাওয়া যায়নি'); err.statusCode = 404; throw err;
      }
      if (!fromAcc.is_active || !toAcc.is_active) {
        const err = new Error('নিষ্ক্রিয় অ্যাকাউন্টে ট্রান্সফার করা যাবে না'); err.statusCode = 400; throw err;
      }
      if (fromAcc.account_type !== 'asset' || toAcc.account_type !== 'asset') {
        const err = new Error('শুধুমাত্র সম্পদ (নগদ/ব্যাংক) অ্যাকাউন্টের মধ্যে ট্রান্সফার করা যায়'); err.statusCode = 400; throw err;
      }

      const fromLabel = fromAcc.account_name_bn || fromAcc.account_name;
      const toLabel = toAcc.account_name_bn || toAcc.account_name;
      const fullDesc = note || `অ্যাকাউন্ট ট্রান্সফার: ${fromLabel} → ${toLabel}`;
      const entryNumber = await nextFinanceNumber(client, scope, 'journal_entries', 'TRF');

      const entryRes = await client.query(
        `INSERT INTO finance.journal_entries
           (tenant_uuid, business_uuid, entry_number, entry_date, description, reference_type,
            reference_number, total_debit, total_credit, status, posted_at, posted_by_uuid, created_by_uuid)
         VALUES ($1,$2,$3,$4::date,$5,'account_transfer',$6,$7,$7,'posted',CURRENT_TIMESTAMP,$8,$8)
         RETURNING entry_uuid, entry_number, entry_date::text AS entry_date, description, reference_number, total_debit, status`,
        [tenantUuid, businessUuid, entryNumber, transferDate, fullDesc, refNumber, amount, userUuid || null],
      );
      const entry = entryRes.rows[0];

      const rawLines = [
        {
          lineNumber: 1,
          account_uuid: toUuid,
          debit_amount: amount,
          credit_amount: 0,
          description: `${fullDesc} (জমা)`,
          account_type: toAcc.account_type,
        },
        {
          lineNumber: 2,
          account_uuid: fromUuid,
          debit_amount: 0,
          credit_amount: amount,
          description: `${fullDesc} (উত্তোলন)`,
          account_type: fromAcc.account_type,
        },
      ];

      for (const l of rawLines) {
        await client.query(
          `INSERT INTO finance.journal_entry_lines
             (entry_uuid, account_uuid, line_number, description, debit_amount, credit_amount)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [entry.entry_uuid, l.account_uuid, l.lineNumber, l.description, l.debit_amount, l.credit_amount],
        );
      }

      const orderedLines = [...rawLines].sort((a, b) => a.account_uuid.localeCompare(b.account_uuid));
      await applyLinesToLedger(client, { scope, entryUuid: entry.entry_uuid, date: transferDate, lines: orderedLines });

      return {
        entry_uuid: entry.entry_uuid,
        entry_number: entry.entry_number,
        transfer_date: entry.entry_date,
        amount,
        description: entry.description,
        reference: entry.reference_number || null,
        from_account: {
          account_uuid: fromAcc.account_uuid,
          account_code: fromAcc.account_code,
          account_name: fromLabel,
        },
        to_account: {
          account_uuid: toAcc.account_uuid,
          account_code: toAcc.account_code,
          account_name: toLabel,
        },
      };
    });
  }

  static async listAccountTransfers(scope, { startDate, endDate, limit = 50, offset = 0 } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (startDate && !isRealDate(startDate)) { const err = new Error('শুরুর তারিখ অবৈধ'); err.statusCode = 400; throw err; }
    if (endDate && !isRealDate(endDate)) { const err = new Error('শেষ তারিখ অবৈধ'); err.statusCode = 400; throw err; }

    const params = [tenantUuid, businessUuid];
    const conds = [
      'je.tenant_uuid = $1',
      'je.business_uuid = $2',
      "je.reference_type = 'account_transfer'",
      "je.status = 'posted'",
    ];
    if (startDate) { params.push(startDate); conds.push(`je.entry_date >= $${params.length}::date`); }
    if (endDate) { params.push(endDate); conds.push(`je.entry_date <= $${params.length}::date`); }

    params.push(Math.min(Number(limit) || 50, 200));
    params.push(Number(offset) || 0);

    const result = await SafeQuery.execute(
      `SELECT je.entry_uuid, je.entry_number, je.entry_date::text AS transfer_date,
              je.description, je.reference_number AS reference, je.total_debit AS amount, je.created_at,
              MAX(CASE WHEN jl.credit_amount > 0 THEN jl.account_uuid::text END) AS from_account_uuid,
              MAX(CASE WHEN jl.credit_amount > 0 THEN COALESCE(NULLIF(a.account_name_bn, ''), a.account_name) END) AS from_account_name,
              MAX(CASE WHEN jl.credit_amount > 0 THEN a.account_code END) AS from_account_code,
              MAX(CASE WHEN jl.debit_amount > 0 THEN jl.account_uuid::text END) AS to_account_uuid,
              MAX(CASE WHEN jl.debit_amount > 0 THEN COALESCE(NULLIF(a.account_name_bn, ''), a.account_name) END) AS to_account_name,
              MAX(CASE WHEN jl.debit_amount > 0 THEN a.account_code END) AS to_account_code
       FROM finance.journal_entries je
       LEFT JOIN finance.journal_entry_lines jl ON jl.entry_uuid = je.entry_uuid
       LEFT JOIN finance.chart_of_accounts a
         ON a.account_uuid = jl.account_uuid
        AND a.tenant_uuid = je.tenant_uuid
        AND a.business_uuid = je.business_uuid
       WHERE ${conds.join(' AND ')}
       GROUP BY je.entry_uuid, je.entry_number, je.entry_date, je.description, je.reference_number, je.total_debit, je.created_at
       ORDER BY je.entry_date DESC, je.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return result.rows.map((r) => ({ ...r, amount: round2(r.amount) }));
  }

  static async cancelJournalEntry(scope, entryUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(entryUuid)) {
      const err = new Error('অবৈধ জার্নাল এন্ট্রি UUID'); err.statusCode = 400; throw err;
    }
    const result = await SafeQuery.execute(
      `UPDATE finance.journal_entries
       SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
       WHERE tenant_uuid = $1 AND business_uuid = $3 AND entry_uuid = $2 AND status = 'draft'
       RETURNING entry_uuid, status`,
      [tenantUuid, entryUuid, businessUuid],
    );
    if (!result.rowCount) {
      const err = new Error('শুধুমাত্র ড্রাফট এন্ট্রি বাতিল করা যাবে'); err.statusCode = 409; throw err;
    }
    return result.rows[0];
  }

  /**
   * Reverse a posted journal entry by posting a mirrored entry that swaps debit and credit.
   * Rejects drafts, already-reversed entries, reversals themselves (409), or dates before the original (400).
   */
  static async reverseJournalEntry(scope, entryUuid, data = {}, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(entryUuid)) {
      const err = new Error('অবৈধ জার্নাল এন্ট্রি UUID'); err.statusCode = 400; throw err;
    }
    const revDate = data.entry_date || data.date || todayInDhaka();
    if (!isRealDate(revDate)) {
      const err = new Error('রিভার্সের তারিখ অবৈধ (entry_date)'); err.statusCode = 400; throw err;
    }
    const reason = data.reason ? SecurityUtils.sanitizeString(String(data.reason), { maxLength: 500 }) : '';

    return SafeQuery.transaction(async (client) => {
      const entryRes = await client.query(
        `SELECT entry_uuid, entry_number, entry_date::text AS entry_date, description, reference_type, status
         FROM finance.journal_entries
         WHERE tenant_uuid = $1 AND business_uuid = $3 AND entry_uuid = $2 FOR UPDATE`,
        [tenantUuid, entryUuid, businessUuid],
      );
      const original = entryRes.rows[0];
      if (!original) { const err = new Error('জার্নাল এন্ট্রি পাওয়া যায়নি'); err.statusCode = 404; throw err; }
      if (original.status !== 'posted') {
        const err = new Error('শুধুমাত্র পোস্ট হওয়া এন্ট্রি রিভার্স করা যাবে'); err.statusCode = 409; throw err;
      }
      if (original.reference_type === 'reversal') {
        const err = new Error('রিভার্সাল এন্ট্রি পুনরায় রিভার্স করা যাবে না'); err.statusCode = 409; throw err;
      }

      const existingRev = await client.query(
        `SELECT 1 FROM finance.journal_entries WHERE tenant_uuid=$1 AND business_uuid=$2 AND reference_type='reversal' AND reference_uuid=$3 LIMIT 1`,
        [tenantUuid, businessUuid, entryUuid],
      );
      if (existingRev.rows.length) {
        const err = new Error('এই এন্ট্রি আগেই রিভার্স করা হয়েছে'); err.statusCode = 409; throw err;
      }
      if (revDate < original.entry_date) {
        const err = new Error('রিভার্সের তারিখ মূল এন্ট্রির তারিখের আগে হতে পারবে না'); err.statusCode = 400; throw err;
      }

      const linesRes = await client.query(
        `SELECT jl.account_uuid, jl.debit_amount, jl.credit_amount, jl.description,
                a.account_type, a.is_active
         FROM finance.journal_entry_lines jl
         LEFT JOIN finance.chart_of_accounts a ON a.account_uuid = jl.account_uuid AND a.tenant_uuid = $2 AND a.business_uuid = $3
         WHERE jl.entry_uuid = $1
         ORDER BY jl.account_uuid`,
        [entryUuid, tenantUuid, businessUuid],
      );
      const origLines = linesRes.rows;
      if (origLines.length < 2 || origLines.some((l) => !l.account_type || !l.is_active)) {
        const err = new Error('মূল এন্ট্রির কোনো অ্যাকাউন্ট পাওয়া যায়নি বা বন্ধ, রিভার্স করা যাবে না'); err.statusCode = 400; throw err;
      }

      const plan = reversalEntry({
        original: { ...original, lines: origLines },
        date: revDate,
        reason,
      });
      const totalDebit = round2(plan.lines.reduce((s, l) => s + l.debit, 0));
      const totalCredit = round2(plan.lines.reduce((s, l) => s + l.credit, 0));
      const entryNumber = await nextFinanceNumber(client, scope, 'journal_entries', 'JE');

      const insRes = await client.query(
        `INSERT INTO finance.journal_entries
           (tenant_uuid, business_uuid, entry_number, entry_date, description, reference_type, reference_uuid, reference_number,
            total_debit, total_credit, status, posted_at, posted_by_uuid, created_by_uuid)
         VALUES ($1,$2,$3,$4::date,$5,'reversal',$6,$7,$8,$9,'posted',CURRENT_TIMESTAMP,$10,$10)
         RETURNING entry_uuid, entry_number, entry_date::text AS entry_date, description, reference_type, reference_uuid, reference_number, total_debit, total_credit, status, posted_at`,
        [tenantUuid, businessUuid, entryNumber, plan.date, plan.description, entryUuid, original.entry_number, totalDebit, totalCredit, userId || null],
      );
      const revEntry = insRes.rows[0];

      const acctTypeMap = Object.fromEntries(origLines.map((l) => [l.account_uuid, l.account_type]));
      const ledgerRows = [];
      for (let i = 0; i < plan.lines.length; i += 1) {
        const l = plan.lines[i];
        // eslint-disable-next-line no-await-in-loop
        await client.query(
          `INSERT INTO finance.journal_entry_lines
             (entry_uuid, account_uuid, line_number, description, debit_amount, credit_amount)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [revEntry.entry_uuid, l.accountUuid, i + 1, l.description, l.debit, l.credit],
        );
        ledgerRows.push({
          account_uuid: l.accountUuid,
          account_type: acctTypeMap[l.accountUuid],
          debit_amount: l.debit,
          credit_amount: l.credit,
          description: l.description,
        });
      }
      ledgerRows.sort((a, b) => (a.account_uuid < b.account_uuid ? -1 : a.account_uuid > b.account_uuid ? 1 : 0));
      await applyLinesToLedger(client, { scope, entryUuid: revEntry.entry_uuid, date: plan.date, lines: ledgerRows });

      revEntry.lines = plan.lines.map((l, i) => ({
        line_number: i + 1,
        account_uuid: l.accountUuid,
        description: l.description,
        debit_amount: l.debit,
        credit_amount: l.credit,
      }));
      return revEntry;
    });
  }

  // ─── Expense Categories ────────────────────────────────────────────────────

  static async listExpenseCategories(scope, { isActive } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const conds = ['tenant_uuid = $1', 'business_uuid = $2'];
    if (isActive !== undefined) { params.push(isActive); conds.push(`is_active = $${params.length}`); }

    const result = await SafeQuery.execute(
      `SELECT category_uuid, name, description, is_active, created_at
       FROM finance.expense_categories WHERE ${conds.join(' AND ')} ORDER BY name`,
      params,
    );
    return result.rows;
  }

  /** A category name is unique per tenant: say so plainly instead of leaking the database error. */
  static _categoryNameTaken(err) {
    if (err && err.code === '23505') {
      const e = new Error('এই নামে ক্যাটাগরি আগেই আছে'); e.statusCode = 409; return e;
    }
    return err;
  }

  static async createExpenseCategory(scope, data = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const name = SecurityUtils.sanitizeString(data.name || '', { maxLength: 255 });
    if (!name) { const err = new Error('ক্যাটাগরির নাম প্রয়োজন'); err.statusCode = 400; throw err; }

    try {
      const result = await SafeQuery.execute(
        `INSERT INTO finance.expense_categories (tenant_uuid, business_uuid, name, description, is_active)
         VALUES ($1,$2,$3,$4,$5)
         RETURNING category_uuid, name, description, is_active, created_at`,
        [tenantUuid, businessUuid, name, data.description ? SecurityUtils.sanitizeString(data.description, { maxLength: 500 }) : null, data.is_active !== undefined ? Boolean(data.is_active) : true],
      );
      return result.rows[0];
    } catch (err) {
      throw this._categoryNameTaken(err);
    }
  }

  static async updateExpenseCategory(scope, categoryUuid, data = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(categoryUuid)) {
      const err = new Error('অবৈধ ক্যাটাগরি UUID'); err.statusCode = 400; throw err;
    }
    const fields = []; const params = []; let idx = 1;
    if (data.name !== undefined) { fields.push(`name = $${idx++}`); params.push(SecurityUtils.sanitizeString(data.name, { maxLength: 255 })); }
    if (data.description !== undefined) { fields.push(`description = $${idx++}`); params.push(data.description ? SecurityUtils.sanitizeString(data.description, { maxLength: 500 }) : null); }
    if (data.is_active !== undefined) { fields.push(`is_active = $${idx++}`); params.push(Boolean(data.is_active)); }

    if (!fields.length) return null;
    params.push(tenantUuid); params.push(categoryUuid); params.push(businessUuid);
    try {
      const result = await SafeQuery.execute(
        `UPDATE finance.expense_categories SET ${fields.join(', ')}
         WHERE tenant_uuid = $${idx} AND category_uuid = $${idx + 1} AND business_uuid = $${idx + 2}
         RETURNING category_uuid, name, description, is_active`,
        params,
      );
      return result.rows[0] || null;
    } catch (err) {
      throw this._categoryNameTaken(err);
    }
  }

  static async deleteExpenseCategory(scope, categoryUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(categoryUuid)) {
      const err = new Error('অবৈধ ক্যাটাগরি UUID'); err.statusCode = 400; throw err;
    }
    const result = await SafeQuery.execute(
      `DELETE FROM finance.expense_categories WHERE tenant_uuid = $1 AND business_uuid = $3 AND category_uuid = $2`,
      [tenantUuid, categoryUuid, businessUuid],
    );
    if (!result.rowCount) { const err = new Error('ক্যাটাগরি পাওয়া যায়নি'); err.statusCode = 404; throw err; }
    return true;
  }

  // ─── Expenses ───────────────────────────────────────────────────────────────

  static async listExpenses(scope, { categoryUuid, startDate, endDate, limit = 20, offset = 0 } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const conds = ['e.tenant_uuid = $1', 'e.business_uuid = $2'];

    if (categoryUuid && SecurityUtils.isValidUUID(categoryUuid)) {
      params.push(categoryUuid); conds.push(`e.category_uuid = $${params.length}`);
    }
    if (startDate) { params.push(startDate); conds.push(`e.expense_date >= $${params.length}::date`); }
    if (endDate) { params.push(endDate); conds.push(`e.expense_date <= $${params.length}::date`); }

    params.push(Math.min(Number(limit) || 20, 200));
    params.push(Number(offset) || 0);

    const result = await SafeQuery.execute(
      `SELECT e.expense_uuid, e.expense_number, e.category_uuid, e.warehouse_uuid,
              e.expense_date::text AS expense_date, e.amount, e.payment_method_uuid, e.description,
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

  static async getExpense(scope, expenseUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(expenseUuid)) {
      const err = new Error('অবৈধ খরচ UUID'); err.statusCode = 400; throw err;
    }
    const result = await SafeQuery.execute(
      `SELECT e.expense_uuid, e.expense_number, e.category_uuid, e.warehouse_uuid,
              e.expense_date::text AS expense_date, e.amount, e.payment_method_uuid, e.description,
              e.receipt_url, e.approved_by_uuid, e.created_by_uuid, e.created_at, e.updated_at,
              ec.name AS category_name, pm.name AS payment_method_name
       FROM finance.expenses e
       LEFT JOIN finance.expense_categories ec ON ec.category_uuid = e.category_uuid
       LEFT JOIN finance.payment_methods pm ON pm.payment_method_uuid = e.payment_method_uuid
       WHERE e.tenant_uuid = $1 AND e.business_uuid = $3 AND e.expense_uuid = $2 LIMIT 1`,
      [tenantUuid, expenseUuid, businessUuid],
    );
    return result.rows[0] || null;
  }

  /** The row must exist and belong to the active business, else 400 (another business is treated like another tenant). */
  static async _assertOwned(client, scope, table, column, value, label) {
    if (value === undefined || value === null || value === '') return null;
    if (!SecurityUtils.isValidUUID(value)) { const err = new Error(`${label} অবৈধ`); err.statusCode = 400; throw err; }
    const { tenantUuid, businessUuid } = assertScope(scope);
    const r = await client.query(`SELECT 1 FROM ${table} WHERE tenant_uuid=$1 AND business_uuid=$2 AND ${column}=$3`, [tenantUuid, businessUuid, value]);
    if (!r.rows.length) { const err = new Error(`${label} পাওয়া যায়নি`); err.statusCode = 400; throw err; }
    return value;
  }

  /**
   * @param actor the staff member recording it (null for the owner). At or above the business's limit
   *   nothing is recorded: the request waits in the approval queue and the result is { queued, approval }.
   */
  static async createExpense(scope, data = {}, createdByUuid = null, { actor = null } = {}) {
    assertScope(scope);
    planExpense(data, { today: todayInDhaka() }); // a bad request never opens a transaction
    return SafeQuery.transaction((client) => this.createExpenseIn(client, scope, data, createdByUuid, null, actor));
  }

  /** The expense on the caller's transaction (also used when an approval records it). */
  static async createExpenseIn(client, scope, data = {}, createdByUuid = null, approvedByUuid = null, actor = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const plan = planExpense(data, { today: todayInDhaka() });
    const receipt = data.receipt_url ? SecurityUtils.sanitizeURL(data.receipt_url) : null;

    const accountUuid = data.account_uuid || null;
    if (accountUuid && !SecurityUtils.isValidUUID(accountUuid)) {
      const err = new Error('অবৈধ খরচের অ্যাকাউন্ট UUID'); err.statusCode = 400; throw err;
    }

    const category = await this._assertOwned(client, scope, 'finance.expense_categories', 'category_uuid', data.category_uuid, 'ক্যাটাগরি');
    const warehouse = await this._assertOwned(client, scope, 'inventory.warehouses', 'warehouse_uuid', data.warehouse_uuid, 'গুদাম');
    if (accountUuid) {
      const accRes = await client.query(
        `SELECT account_type, is_active FROM finance.chart_of_accounts WHERE tenant_uuid=$1 AND business_uuid=$2 AND account_uuid=$3 LIMIT 1`,
        [tenantUuid, businessUuid, accountUuid],
      );
      const acc = accRes.rows[0];
      if (!acc || !acc.is_active || acc.account_type !== 'expense') {
        const err = new Error('খরচের অ্যাকাউন্টটি বৈধ বা সক্রিয় ব্যয় (expense) অ্যাকাউন্ট নয়'); err.statusCode = 400; throw err;
      }
    }

    const waiting = await ApprovalModel.queueIn(client, scope, {
      kind: 'expense', actor, amount: plan.amount, userId: createdByUuid, summary: plan.description,
      payload: {
        amount: plan.amount, method: plan.method, expense_date: plan.date, description: plan.description,
        category_uuid: category, warehouse_uuid: warehouse, account_uuid: accountUuid, receipt_url: receipt,
      },
    });
    if (waiting) return waiting;

    const methodUuid = await ensurePaymentMethod(client, scope, plan.method);
    const expenseNumber = await nextFinanceNumber(client, scope, 'expenses', 'EXP');

    const result = await client.query(
      `INSERT INTO finance.expenses
         (tenant_uuid, business_uuid, expense_number, category_uuid, warehouse_uuid, expense_date,
          amount, payment_method_uuid, description, receipt_url, created_by_uuid, approved_by_uuid)
       VALUES ($1,$2,$3,$4,$5,$6::date,$7,$8,$9,$10,$11,$12)
       RETURNING expense_uuid, expense_number, category_uuid, warehouse_uuid, expense_date::text AS expense_date,
                 amount, payment_method_uuid, description, created_at`,
      [tenantUuid, businessUuid, expenseNumber, category, warehouse, plan.date, plan.amount, methodUuid, plan.description,
        receipt, createdByUuid || null, approvedByUuid],
    );
    const expense = result.rows[0];

    // The expense goes into the books in the same transaction (only for tenants with accounting).
    await Bookkeeper.recordExpense(client, scope, {
      expenseUuid: expense.expense_uuid, number: expenseNumber, amount: plan.amount, method: plan.method, date: plan.date, accountUuid, userId: createdByUuid || null,
    });
    return expense;
  }

  static async updateExpense(scope, expenseUuid, data = {}, { actor = null } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(expenseUuid)) {
      const err = new Error('অবৈধ খরচ UUID'); err.statusCode = 400; throw err;
    }
    // Reuse the creation rules for whatever is being changed.
    const checked = planExpense({
      amount: data.amount !== undefined ? data.amount : 1,
      expense_date: data.expense_date,
      method: data.method,
      description: data.description,
    }, { today: todayInDhaka() });

    return SafeQuery.transaction(async (client) => {
      const fields = []; const params = []; let idx = 1;
      const push = (col, val) => { fields.push(`${col} = $${idx++}`); params.push(val); };

      // A staff member may not move an amount across or above the approval limit by editing.
      if (actor && data.amount !== undefined) {
        const found = await client.query(
          `SELECT amount FROM finance.expenses WHERE tenant_uuid = $1 AND business_uuid = $2 AND expense_uuid = $3 FOR UPDATE`,
          [tenantUuid, businessUuid, expenseUuid],
        );
        const before = Number(found.rows[0]?.amount || 0);
        if (before !== checked.amount) {
          const rule = await ApprovalModel.ruleIn(client, scope, 'expense');
          if (needsApproval(rule, actor, Math.max(before, checked.amount))) {
            const err = new Error('অনুমোদন সীমার টাকা বদলাতে মালিকের অনুমোদন লাগবে (amount needs approval)');
            err.statusCode = 409; throw err;
          }
        }
      }

      if (data.category_uuid !== undefined) {
        push('category_uuid', await this._assertOwned(client, scope, 'finance.expense_categories', 'category_uuid', data.category_uuid, 'ক্যাটাগরি'));
      }
      if (data.warehouse_uuid !== undefined) {
        push('warehouse_uuid', await this._assertOwned(client, scope, 'inventory.warehouses', 'warehouse_uuid', data.warehouse_uuid, 'গুদাম'));
      }
      if (data.expense_date !== undefined) push('expense_date', checked.date);
      if (data.amount !== undefined) push('amount', checked.amount);
      if (data.method !== undefined) push('payment_method_uuid', await ensurePaymentMethod(client, scope, checked.method));
      if (data.description !== undefined) push('description', checked.description);

      if (!fields.length) return this.getExpense(scope, expenseUuid);
      fields.push('updated_at = CURRENT_TIMESTAMP');
      params.push(tenantUuid); params.push(expenseUuid); params.push(businessUuid);

      const result = await client.query(
        `UPDATE finance.expenses SET ${fields.join(', ')}
         WHERE tenant_uuid = $${idx} AND expense_uuid = $${idx + 1} AND business_uuid = $${idx + 2}
         RETURNING expense_uuid, expense_number, expense_date::text AS expense_date, amount, updated_at`,
        params,
      );
      return result.rows[0] || null;
    });
  }

  static async deleteExpense(scope, expenseUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(expenseUuid)) {
      const err = new Error('অবৈধ খরচ UUID'); err.statusCode = 400; throw err;
    }
    const result = await SafeQuery.execute(
      `DELETE FROM finance.expenses WHERE tenant_uuid = $1 AND business_uuid = $3 AND expense_uuid = $2`,
      [tenantUuid, expenseUuid, businessUuid],
    );
    if (!result.rowCount) { const err = new Error('খরচ পাওয়া যায়নি'); err.statusCode = 404; throw err; }
    return true;
  }

  // ─── Payment Methods ───────────────────────────────────────────────────────

  static async listPaymentMethods(scope, { isActive } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const conds = ['tenant_uuid = $1', 'business_uuid = $2'];
    if (isActive !== undefined) { params.push(isActive); conds.push(`is_active = $${params.length}`); }

    const result = await SafeQuery.execute(
      `SELECT payment_method_uuid, name, type, is_active, created_at
       FROM finance.payment_methods WHERE ${conds.join(' AND ')} ORDER BY name`,
      params,
    );
    return result.rows;
  }

  static async createPaymentMethod(scope, data = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const name = SecurityUtils.sanitizeString(data.name || '', { maxLength: 100 });
    if (!name) { const err = new Error('পেমেন্ট পদ্ধতির নাম প্রয়োজন'); err.statusCode = 400; throw err; }

    const result = await SafeQuery.execute(
      `INSERT INTO finance.payment_methods (tenant_uuid, business_uuid, name, type, is_active)
       VALUES ($1,$2,$3,$4::finance.payment_method_type,$5)
       RETURNING payment_method_uuid, name, type, is_active, created_at`,
      [tenantUuid, businessUuid, name, data.type || 'cash', data.is_active !== undefined ? Boolean(data.is_active) : true],
    );
    return result.rows[0];
  }

  static async updatePaymentMethod(scope, methodUuid, data = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(methodUuid)) {
      const err = new Error('অবৈধ পেমেন্ট পদ্ধতি UUID'); err.statusCode = 400; throw err;
    }
    const fields = []; const params = []; let idx = 1;
    if (data.name !== undefined) { fields.push(`name = $${idx++}`); params.push(SecurityUtils.sanitizeString(data.name, { maxLength: 100 })); }
    if (data.is_active !== undefined) { fields.push(`is_active = $${idx++}`); params.push(Boolean(data.is_active)); }

    if (!fields.length) return null;
    params.push(tenantUuid); params.push(methodUuid); params.push(businessUuid);
    const result = await SafeQuery.execute(
      `UPDATE finance.payment_methods SET ${fields.join(', ')}
       WHERE tenant_uuid = $${idx} AND payment_method_uuid = $${idx + 1} AND business_uuid = $${idx + 2}
       RETURNING payment_method_uuid, name, type, is_active`,
      params,
    );
    return result.rows[0] || null;
  }

  // ─── Payments ───────────────────────────────────────────────────────────────

  static async listPayments(scope, { referenceType, startDate, endDate, limit = 20, offset = 0 } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const conds = ['p.tenant_uuid = $1', 'p.business_uuid = $2'];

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

  static async getPayment(scope, paymentUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(paymentUuid)) {
      const err = new Error('অবৈধ পেমেন্ট UUID'); err.statusCode = 400; throw err;
    }
    const result = await SafeQuery.execute(
      `SELECT p.*, pm.name AS payment_method_name
       FROM finance.payments p
       LEFT JOIN finance.payment_methods pm ON pm.payment_method_uuid = p.payment_method_uuid
       WHERE p.tenant_uuid = $1 AND p.business_uuid = $3 AND p.payment_uuid = $2 LIMIT 1`,
      [tenantUuid, paymentUuid, businessUuid],
    );
    return result.rows[0] || null;
  }

  static async createPayment(scope, data = {}, createdByUuid = null, { actor = null } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const amount = Number(data.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      const err = new Error('পরিমাণ ইতিবাচক সংখ্যা হতে হবে'); err.statusCode = 400; throw err;
    }
    // Money paid to a supplier above the approval limit goes through the purchase order, where it waits.
    if (actor && data.payment_type === 'paid') {
      const found = await SafeQuery.execute(
        `SELECT enabled, threshold, manager_can_approve FROM core.approval_rules
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND kind = 'supplier_payment'`,
        [tenantUuid, businessUuid],
      );
      if (needsApproval(found.rows[0], actor, amount)) {
        const err = new Error('অনুমোদন লাগবে: ক্রয় আদেশ থেকে পেমেন্ট করুন'); err.statusCode = 403; throw err;
      }
    }
    if (!data.payment_method_uuid || !SecurityUtils.isValidUUID(data.payment_method_uuid)) {
      const err = new Error('পেমেন্ট পদ্ধতি UUID প্রয়োজন'); err.statusCode = 400; throw err;
    }

    const method = await SafeQuery.execute(
      'SELECT 1 FROM finance.payment_methods WHERE tenant_uuid=$1 AND business_uuid=$2 AND payment_method_uuid=$3',
      [tenantUuid, businessUuid, data.payment_method_uuid],
    );
    if (!method.rows.length) { const err = new Error('পেমেন্ট পদ্ধতি পাওয়া যায়নি'); err.statusCode = 400; throw err; }
    const paymentNumber = await this._nextSeq(scope, 'finance.payments', 'payment_number', 'PAY-');

    const result = await SafeQuery.execute(
      `INSERT INTO finance.payments
         (tenant_uuid, business_uuid, payment_number, payment_type, reference_type, reference_uuid,
          user_uuid, supplier_uuid, payment_date, amount, payment_method_uuid,
          transaction_id, mobile_banking_number, bank_name, cheque_number, notes, created_by_uuid)
       VALUES ($1,$17,$2,$3,$4,$5,$6,$7,$8::date,$9,$10,$11,$12,$13,$14,$15,$16)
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
        businessUuid,
      ],
    );
    return result.rows[0];
  }


}

module.exports = AccountingModel;
