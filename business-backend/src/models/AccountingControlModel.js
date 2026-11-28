const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const { assertScope } = require('../utils/businessScope');
const { ensureDefaultChart, ACCOUNT } = require('../finance/defaultChart');
const { applyLinesToLedger } = require('../finance/ledger');
const { nextFinanceNumber } = require('../finance/financeHelpers');
const { todayInDhaka } = require('../warranty/warrantyRules');
const { round2 } = require('../purchasing/purchaseRules');
const {
  planFiscalPeriod,
  buildYearEndClosingLines,
  planBankAccount,
  computeReconciliationSummary,
  planCheque,
  validateChequeTransition,
  planPettyCashVoucher,
} = require('../finance/accountingControlRules');

function httpErr(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

class AccountingControlModel {
  static async _findAccountByCode(client, scope, code) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await client.query(
      `SELECT account_uuid, account_code, account_name, account_type
       FROM finance.chart_of_accounts
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND account_code = $3
       LIMIT 1`,
      [tenantUuid, businessUuid, code],
    );
    return res.rows[0] || null;
  }

  static async _assertAccountOwned(client, scope, accountUuid, label = 'অ্যাকাউন্ট') {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(accountUuid)) throw httpErr(`${label} UUID অবৈধ`, 400);
    const res = await client.query(
      `SELECT account_uuid, account_code, account_name, account_type, opening_balance, current_balance, is_active
       FROM finance.chart_of_accounts
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND account_uuid = $3
       LIMIT 1`,
      [tenantUuid, businessUuid, accountUuid],
    );
    const row = res.rows[0];
    if (!row || !row.is_active) throw httpErr(`${label} পাওয়া যায়নি বা বন্ধ আছে`, 400);
    return row;
  }

  static async _postAutoJournal(client, scope, { date, description, referenceType, referenceUuid, referenceNumber, lines, userUuid }) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const totalDebit = round2(lines.reduce((s, l) => s + Number(l.debit_amount || 0), 0));
    const totalCredit = round2(lines.reduce((s, l) => s + Number(l.credit_amount || 0), 0));
    if (lines.length < 2 || totalDebit <= 0 || totalDebit !== totalCredit) {
      throw httpErr('স্বয়ংক্রিয় জার্নাল এন্ট্রি সমান নয়', 400);
    }

    const entryNumber = await nextFinanceNumber(client, scope, 'journal_entries', 'JE');
    const jeRes = await client.query(
      `INSERT INTO finance.journal_entries
         (tenant_uuid, business_uuid, entry_number, entry_date, description, reference_type,
          reference_uuid, reference_number, total_debit, total_credit, status,
          posted_at, posted_by_uuid, created_by_uuid)
       VALUES ($1,$2,$3,$4::date,$5,$6,$7,$8,$9,$10,'posted',CURRENT_TIMESTAMP,$11,$11)
       RETURNING entry_uuid, entry_number, entry_date::text AS entry_date`,
      [
        tenantUuid, businessUuid, entryNumber, date, description,
        referenceType || null, referenceUuid || null, referenceNumber || null,
        totalDebit, totalCredit, userUuid || null,
      ],
    );
    const entry = jeRes.rows[0];

    const sorted = [...lines].sort((a, b) => String(a.account_uuid).localeCompare(String(b.account_uuid)));
    for (let i = 0; i < sorted.length; i += 1) {
      const l = sorted[i];
      await client.query(
        `INSERT INTO finance.journal_entry_lines
           (entry_uuid, account_uuid, line_number, description, debit_amount, credit_amount)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [entry.entry_uuid, l.account_uuid, i + 1, l.description || description, l.debit_amount, l.credit_amount],
      );
    }

    await applyLinesToLedger(client, { scope, entryUuid: entry.entry_uuid, date, lines: sorted });
    return entry;
  }

  /**
   * Throws 409 if the given date falls inside any closed fiscal period for this business.
   * Gracefully skips if migration 021 is not present (e.g. legacy tests).
   */
  static async assertDateNotInClosedPeriod(client, scope, dateStr) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!dateStr) return;
    try {
      const res = await client.query(
        `SELECT name, start_date::text AS start_date, end_date::text AS end_date
         FROM finance.fiscal_periods
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND status = 'closed'
           AND $3::date BETWEEN start_date AND end_date
         LIMIT 1`,
        [tenantUuid, businessUuid, dateStr],
      );
      if (res.rows[0]) {
        throw httpErr(`"${res.rows[0].name}" মেয়াদটি বন্ধ (Closed) করা হয়েছে; এই তারিখে এন্ট্রি দেওয়া যাবে না`, 409);
      }
    } catch (err) {
      if (err && err.code === '42P01') return;
      throw err;
    }
  }

  // ─── Fiscal Periods & Year Close ────────────────────────────────────────────

  static async listFiscalPeriods(scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await SafeQuery.execute(
      `SELECT period_uuid, name, period_type, start_date::text AS start_date, end_date::text AS end_date,
              status, closing_entry_uuid, net_income, closed_at, notes, created_at
       FROM finance.fiscal_periods
       WHERE tenant_uuid = $1 AND business_uuid = $2
       ORDER BY end_date DESC, created_at DESC`,
      [tenantUuid, businessUuid],
    );
    return res.rows;
  }

  static async createFiscalPeriod(scope, data = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const plan = planFiscalPeriod(data);
    const res = await SafeQuery.execute(
      `INSERT INTO finance.fiscal_periods
         (tenant_uuid, business_uuid, name, period_type, start_date, end_date, status, notes)
       VALUES ($1,$2,$3,$4,$5::date,$6::date,'open',$7)
       RETURNING period_uuid, name, period_type, start_date::text AS start_date, end_date::text AS end_date,
                 status, closing_entry_uuid, net_income, notes, created_at`,
      [tenantUuid, businessUuid, plan.name, plan.periodType, plan.startDate, plan.endDate, plan.notes],
    );
    return res.rows[0];
  }

  static async closeFiscalPeriod(scope, periodUuid, { postClosingEntry = true, userUuid = null } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(periodUuid)) throw httpErr('অবৈধ মেয়াদ UUID', 400);

    return SafeQuery.transaction(async (client) => {
      const pRes = await client.query(
        `SELECT period_uuid, name, period_type, start_date::text AS start_date, end_date::text AS end_date, status
         FROM finance.fiscal_periods
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND period_uuid = $3
         FOR UPDATE`,
        [tenantUuid, businessUuid, periodUuid],
      );
      const period = pRes.rows[0];
      if (!period) throw httpErr('অর্থবছর বা মেয়াদ পাওয়া যায়নি', 404);
      if (period.status === 'closed') throw httpErr('এই মেয়াদটি ইতিমধ্যেই বন্ধ করা হয়েছে', 409);

      await ensureDefaultChart(client, scope);
      const equityAcc = await this._findAccountByCode(client, scope, ACCOUNT.EQUITY);

      const glRes = await client.query(
        `SELECT a.account_uuid, a.account_type, COALESCE(a.account_name_bn, a.account_name) AS account_name,
                COALESCE(SUM(gl.debit_amount), 0) AS net_debit,
                COALESCE(SUM(gl.credit_amount), 0) AS net_credit
         FROM finance.chart_of_accounts a
         JOIN finance.general_ledger gl ON gl.account_uuid = a.account_uuid
           AND gl.tenant_uuid = a.tenant_uuid AND gl.business_uuid = a.business_uuid
         WHERE a.tenant_uuid = $1 AND a.business_uuid = $2
           AND a.account_type IN ('revenue', 'expense')
           AND gl.transaction_date BETWEEN $3::date AND $4::date
         GROUP BY a.account_uuid, a.account_type, a.account_name_bn, a.account_name`,
        [tenantUuid, businessUuid, period.start_date, period.end_date],
      );

      const closingPlan = buildYearEndClosingLines({
        accounts: glRes.rows,
        equityAccountUuid: equityAcc.account_uuid,
      });

      let closingEntryUuid = null;
      if (postClosingEntry && closingPlan.lines.length >= 2) {
        const entry = await this._postAutoJournal(client, scope, {
          date: period.end_date,
          description: `মেয়াদ সমাপনী এন্ট্রি — ${period.name}`,
          referenceType: 'period_close',
          referenceUuid: period.period_uuid,
          referenceNumber: period.name,
          lines: closingPlan.lines,
          userUuid,
        });
        closingEntryUuid = entry.entry_uuid;
      }

      const upd = await client.query(
        `UPDATE finance.fiscal_periods
         SET status = 'closed', closing_entry_uuid = $1, net_income = $2,
             closed_at = CURRENT_TIMESTAMP, closed_by_uuid = $3, updated_at = CURRENT_TIMESTAMP
         WHERE period_uuid = $4
         RETURNING period_uuid, name, period_type, start_date::text AS start_date, end_date::text AS end_date,
                   status, closing_entry_uuid, net_income, closed_at, notes`,
        [closingEntryUuid, closingPlan.netIncome, userUuid || null, periodUuid],
      );
      return upd.rows[0];
    });
  }

  // ─── Bank Accounts, Bank Book & Reconciliation ──────────────────────────────

  static async listBankAccounts(scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await SafeQuery.execute(
      `SELECT b.bank_account_uuid, b.account_uuid, b.bank_name, b.branch_name,
              b.account_number, b.account_holder, b.routing_number, b.account_type, b.is_active,
              a.account_code, COALESCE(a.account_name_bn, a.account_name) AS ledger_account_name,
              COALESCE(a.opening_balance, 0) AS opening_balance,
              COALESCE(a.current_balance, 0) AS current_balance
       FROM finance.bank_accounts b
       JOIN finance.chart_of_accounts a ON a.account_uuid = b.account_uuid
       WHERE b.tenant_uuid = $1 AND b.business_uuid = $2
       ORDER BY b.created_at DESC`,
      [tenantUuid, businessUuid],
    );
    return res.rows;
  }

  static async createBankAccount(scope, data = {}, userUuid = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const plan = planBankAccount(data);

    try {
      return await SafeQuery.transaction(async (client) => {
        await ensureDefaultChart(client, scope);
        let accountUuid = plan.accountUuid;
        if (accountUuid) {
          await this._assertAccountOwned(client, scope, accountUuid, 'ব্যাংক লেজার অ্যাকাউন্ট');
        } else {
          const bankAcc = await this._findAccountByCode(client, scope, ACCOUNT.BANK);
          accountUuid = bankAcc.account_uuid;
        }
        const res = await client.query(
          `INSERT INTO finance.bank_accounts
             (tenant_uuid, business_uuid, account_uuid, bank_name, branch_name, account_number,
              account_holder, routing_number, account_type, created_by_uuid)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           RETURNING bank_account_uuid, account_uuid, bank_name, branch_name, account_number,
                     account_holder, routing_number, account_type, is_active, created_at`,
          [
            tenantUuid, businessUuid, accountUuid, plan.bankName, plan.branchName,
            plan.accountNumber, plan.accountHolder, plan.routingNumber, plan.accountType,
            userUuid || null,
          ],
        );
        return res.rows[0];
      });
    } catch (err) {
      if (err && err.code === '23505') throw httpErr('এই ব্যাংক অ্যাকাউন্ট নম্বরটি ইতিমধ্যেই যোগ করা আছে', 409);
      throw err;
    }
  }

  static async getBankBook(scope, bankAccountUuid, { startDate, endDate } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(bankAccountUuid)) throw httpErr('অবৈধ ব্যাংক অ্যাকাউন্ট UUID', 400);

    const bankRes = await SafeQuery.execute(
      `SELECT b.bank_account_uuid, b.account_uuid, b.bank_name, b.branch_name, b.account_number,
              a.account_code, COALESCE(a.opening_balance, 0) AS opening_balance,
              COALESCE(a.current_balance, 0) AS current_balance
       FROM finance.bank_accounts b
       JOIN finance.chart_of_accounts a ON a.account_uuid = b.account_uuid
       WHERE b.tenant_uuid = $1 AND b.business_uuid = $2 AND b.bank_account_uuid = $3
       LIMIT 1`,
      [tenantUuid, businessUuid, bankAccountUuid],
    );
    const bankAccount = bankRes.rows[0];
    if (!bankAccount) throw httpErr('ব্যাংক অ্যাকাউন্ট পাওয়া যায়নি', 404);

    const params = [tenantUuid, businessUuid, bankAccount.account_uuid];
    const conds = ['gl.tenant_uuid = $1', 'gl.business_uuid = $2', 'gl.account_uuid = $3'];
    if (startDate) { params.push(startDate); conds.push(`gl.transaction_date >= $${params.length}::date`); }
    if (endDate) { params.push(endDate); conds.push(`gl.transaction_date <= $${params.length}::date`); }

    const [entriesRes, recRes] = await Promise.all([
      SafeQuery.execute(
        `SELECT gl.ledger_uuid, gl.transaction_date::text AS transaction_date,
                gl.debit_amount, gl.credit_amount, gl.running_balance, gl.description,
                je.entry_number, je.reference_type, je.reference_number
         FROM finance.general_ledger gl
         LEFT JOIN finance.journal_entries je ON je.entry_uuid = gl.entry_uuid
         WHERE ${conds.join(' AND ')}
         ORDER BY gl.transaction_date ASC, gl.id ASC`,
        params,
      ),
      SafeQuery.execute(
        `SELECT reconciliation_uuid, statement_date::text AS statement_date,
                statement_balance, book_balance, cleared_balance, difference, cleared_ledger_uuids, created_at
         FROM finance.bank_reconciliations
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND bank_account_uuid = $3
         ORDER BY statement_date DESC, created_at DESC
         LIMIT 10`,
        [tenantUuid, businessUuid, bankAccountUuid],
      ),
    ]);

    const clearedIds = new Set();
    for (const r of recRes.rows) {
      if (Array.isArray(r.cleared_ledger_uuids)) {
        r.cleared_ledger_uuids.forEach((id) => clearedIds.add(String(id)));
      }
    }

    return {
      bankAccount,
      openingBalance: Number(bankAccount.opening_balance || 0),
      closingBalance: Number(bankAccount.current_balance || 0),
      entries: entriesRes.rows.map((e) => ({ ...e, is_cleared: clearedIds.has(String(e.ledger_uuid)) })),
      reconciliations: recRes.rows,
    };
  }

  static async reconcileBankAccount(scope, bankAccountUuid, data = {}, userUuid = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(bankAccountUuid)) throw httpErr('অবৈধ ব্যাংক অ্যাকাউন্ট UUID', 400);
    const statementDate = String(data.statement_date || todayInDhaka()).slice(0, 10);
    const statementBalance = Number(data.statement_balance);
    if (!Number.isFinite(statementBalance)) throw httpErr('ব্যাংক স্টেটমেন্ট ব্যালেন্স সঠিক সংখ্যা দিন', 400);
    const clearedLedgerUuids = Array.isArray(data.cleared_ledger_uuids)
      ? data.cleared_ledger_uuids.filter((id) => SecurityUtils.isValidUUID(id))
      : [];

    const book = await this.getBankBook(scope, bankAccountUuid, { endDate: statementDate });
    const summary = computeReconciliationSummary({
      openingBalance: book.openingBalance,
      statementBalance,
      entries: book.entries,
      clearedIds: clearedLedgerUuids,
    });

    const res = await SafeQuery.execute(
      `INSERT INTO finance.bank_reconciliations
         (tenant_uuid, business_uuid, bank_account_uuid, statement_date, statement_balance,
          book_balance, cleared_balance, difference, cleared_ledger_uuids, status, notes, reconciled_by_uuid)
       VALUES ($1,$2,$3,$4::date,$5,$6,$7,$8,$9::jsonb,'completed',$10,$11)
       RETURNING reconciliation_uuid, bank_account_uuid, statement_date::text AS statement_date,
                 statement_balance, book_balance, cleared_balance, difference, cleared_ledger_uuids, status, notes, created_at`,
      [
        tenantUuid, businessUuid, bankAccountUuid, statementDate, summary.statementBalance,
        summary.bookBalance, summary.clearedBalance, summary.difference,
        JSON.stringify(clearedLedgerUuids),
        data.notes ? String(data.notes).trim().slice(0, 500) : null,
        userUuid || null,
      ],
    );
    return { ...res.rows[0], summary };
  }

  // ─── Cheques & Post-Dated Cheques (PDC) ─────────────────────────────────────

  static async listCheques(scope, { status, direction } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const conds = ['c.tenant_uuid = $1', 'c.business_uuid = $2'];
    if (status) { params.push(status); conds.push(`c.status = $${params.length}`); }
    if (direction) { params.push(direction); conds.push(`c.direction = $${params.length}`); }

    const res = await SafeQuery.execute(
      `SELECT c.cheque_uuid, c.cheque_number, c.direction, c.bank_account_uuid, c.bank_name,
              c.party_name, c.issue_date::text AS issue_date, c.maturity_date::text AS maturity_date,
              c.amount, c.status, c.cleared_date::text AS cleared_date, c.journal_entry_uuid,
              c.notes, c.created_at
       FROM finance.cheques c
       WHERE ${conds.join(' AND ')}
       ORDER BY c.maturity_date ASC, c.created_at DESC`,
      params,
    );
    return res.rows;
  }

  static async createCheque(scope, data = {}, userUuid = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const plan = planCheque(data, { today: todayInDhaka() });

    try {
      const res = await SafeQuery.execute(
        `INSERT INTO finance.cheques
           (tenant_uuid, business_uuid, cheque_number, direction, bank_account_uuid, bank_name,
            party_name, issue_date, maturity_date, amount, status, notes, created_by_uuid)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date,$9::date,$10,'pending',$11,$12)
         RETURNING cheque_uuid, cheque_number, direction, bank_account_uuid, bank_name, party_name,
                   issue_date::text AS issue_date, maturity_date::text AS maturity_date,
                   amount, status, notes, created_at`,
        [
          tenantUuid, businessUuid, plan.chequeNumber, plan.direction,
          plan.bankAccountUuid && SecurityUtils.isValidUUID(plan.bankAccountUuid) ? plan.bankAccountUuid : null,
          plan.bankName, plan.partyName, plan.issueDate, plan.maturityDate,
          plan.amount, plan.notes, userUuid || null,
        ],
      );
      return res.rows[0];
    } catch (err) {
      if (err && err.code === '23505') throw httpErr('এই চেক নম্বরটি ইতিমধ্যেই লিপিবদ্ধ আছে', 409);
      throw err;
    }
  }

  static async updateChequeStatus(scope, chequeUuid, { status, clearedDate, notes } = {}, userUuid = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(chequeUuid)) throw httpErr('অবৈধ চেক UUID', 400);

    return SafeQuery.transaction(async (client) => {
      const cRes = await client.query(
        `SELECT cheque_uuid, cheque_number, direction, bank_account_uuid, bank_name, party_name,
                amount, status, journal_entry_uuid
         FROM finance.cheques
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND cheque_uuid = $3
         FOR UPDATE`,
        [tenantUuid, businessUuid, chequeUuid],
      );
      const cheque = cRes.rows[0];
      if (!cheque) throw httpErr('চেক পাওয়া যায়নি', 404);
      validateChequeTransition(cheque.status, status);

      let journalEntryUuid = cheque.journal_entry_uuid;
      const effClearedDate = status === 'cleared' ? String(clearedDate || todayInDhaka()).slice(0, 10) : null;

      if (status === 'cleared' && !journalEntryUuid) {
        await ensureDefaultChart(client, scope);
        let bankAccUuid = null;
        if (cheque.bank_account_uuid) {
          const bRow = await client.query(
            `SELECT account_uuid FROM finance.bank_accounts WHERE bank_account_uuid = $1 AND tenant_uuid = $2 AND business_uuid = $3`,
            [cheque.bank_account_uuid, tenantUuid, businessUuid],
          );
          bankAccUuid = bRow.rows[0]?.account_uuid || null;
        }
        const bankAcc = bankAccUuid
          ? await this._assertAccountOwned(client, scope, bankAccUuid, 'ব্যাংক অ্যাকাউন্ট')
          : await this._findAccountByCode(client, scope, ACCOUNT.BANK);

        const counterAcc = cheque.direction === 'received'
          ? await this._findAccountByCode(client, scope, ACCOUNT.RECEIVABLE)
          : await this._findAccountByCode(client, scope, ACCOUNT.PAYABLE);

        const amt = round2(Number(cheque.amount));
        const lines = cheque.direction === 'received'
          ? [
            { account_uuid: bankAcc.account_uuid, account_type: bankAcc.account_type, debit_amount: amt, credit_amount: 0, description: `চেক ক্লিয়ার (${cheque.cheque_number})` },
            { account_uuid: counterAcc.account_uuid, account_type: counterAcc.account_type, debit_amount: 0, credit_amount: amt, description: `চেক আদায় — ${cheque.party_name}` },
          ]
          : [
            { account_uuid: counterAcc.account_uuid, account_type: counterAcc.account_type, debit_amount: amt, credit_amount: 0, description: `চেক পরিশোধ — ${cheque.party_name}` },
            { account_uuid: bankAcc.account_uuid, account_type: bankAcc.account_type, debit_amount: 0, credit_amount: amt, description: `চেক ক্লিয়ার (${cheque.cheque_number})` },
          ];

        const entry = await this._postAutoJournal(client, scope, {
          date: effClearedDate,
          description: `চেক ক্লিয়ার: ${cheque.cheque_number} (${cheque.party_name})`,
          referenceType: 'cheque_clear',
          referenceUuid: cheque.cheque_uuid,
          referenceNumber: cheque.cheque_number,
          lines,
          userUuid,
        });
        journalEntryUuid = entry.entry_uuid;
      }

      const upd = await client.query(
        `UPDATE finance.cheques
         SET status = $1, cleared_date = COALESCE($2::date, cleared_date),
             journal_entry_uuid = COALESCE($3, journal_entry_uuid),
             notes = COALESCE($4, notes), updated_at = CURRENT_TIMESTAMP
         WHERE cheque_uuid = $5
         RETURNING cheque_uuid, cheque_number, direction, bank_name, party_name,
                   issue_date::text AS issue_date, maturity_date::text AS maturity_date,
                   amount, status, cleared_date::text AS cleared_date, journal_entry_uuid, notes`,
        [status, effClearedDate, journalEntryUuid, notes ? String(notes).trim().slice(0, 1000) : null, chequeUuid],
      );
      return upd.rows[0];
    });
  }

  // ─── Petty Cash ─────────────────────────────────────────────────────────────

  static async listPettyCash(scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await SafeQuery.execute(
      `SELECT voucher_uuid, voucher_number, voucher_date::text AS voucher_date,
              voucher_type, amount, payee, purpose, source_account_uuid,
              expense_account_uuid, journal_entry_uuid, created_at
       FROM finance.petty_cash_vouchers
       WHERE tenant_uuid = $1 AND business_uuid = $2
       ORDER BY voucher_date DESC, created_at DESC`,
      [tenantUuid, businessUuid],
    );
    const vouchers = res.rows;
    const balance = round2(vouchers.reduce(
      (sum, v) => sum + (v.voucher_type === 'replenish' ? Number(v.amount) : -Number(v.amount)),
      0,
    ));
    return { balance, vouchers };
  }

  static async createPettyCashVoucher(scope, data = {}, userUuid = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const plan = planPettyCashVoucher(data, { today: todayInDhaka() });

    return SafeQuery.transaction(async (client) => {
      await ensureDefaultChart(client, scope);
      const cashAcc = await this._findAccountByCode(client, scope, ACCOUNT.CASH);

      let sourceAcc = null;
      let expenseAcc = null;
      let lines = [];

      if (plan.voucherType === 'replenish') {
        sourceAcc = plan.sourceAccountUuid
          ? await this._assertAccountOwned(client, scope, plan.sourceAccountUuid, 'উৎস অ্যাকাউন্ট')
          : await this._findAccountByCode(client, scope, ACCOUNT.BANK);
        lines = [
          { account_uuid: cashAcc.account_uuid, account_type: cashAcc.account_type, debit_amount: plan.amount, credit_amount: 0, description: `পেটি ক্যাশ জমা — ${plan.purpose}` },
          { account_uuid: sourceAcc.account_uuid, account_type: sourceAcc.account_type, debit_amount: 0, credit_amount: plan.amount, description: `পেটি ক্যাশে স্থানান্তর — ${plan.purpose}` },
        ];
      } else {
        expenseAcc = plan.expenseAccountUuid
          ? await this._assertAccountOwned(client, scope, plan.expenseAccountUuid, 'খরচের অ্যাকাউন্ট')
          : await this._findAccountByCode(client, scope, ACCOUNT.EXPENSES);
        lines = [
          { account_uuid: expenseAcc.account_uuid, account_type: expenseAcc.account_type, debit_amount: plan.amount, credit_amount: 0, description: `পেটি ক্যাশ খরচ — ${plan.purpose}` },
          { account_uuid: cashAcc.account_uuid, account_type: cashAcc.account_type, debit_amount: 0, credit_amount: plan.amount, description: `পেটি ক্যাশ পরিশোধ — ${plan.payee || plan.purpose}` },
        ];
      }

      const voucherNumber = await nextFinanceNumber(client, scope, 'petty_cash_vouchers', 'PCV');
      const entry = await this._postAutoJournal(client, scope, {
        date: plan.voucherDate,
        description: `পেটি ক্যাশ (${voucherNumber}): ${plan.purpose}`,
        referenceType: 'petty_cash',
        referenceNumber: voucherNumber,
        lines,
        userUuid,
      });

      const res = await client.query(
        `INSERT INTO finance.petty_cash_vouchers
           (tenant_uuid, business_uuid, voucher_number, voucher_date, voucher_type, amount,
            payee, purpose, source_account_uuid, expense_account_uuid, journal_entry_uuid, created_by_uuid)
         VALUES ($1,$2,$3,$4::date,$5,$6,$7,$8,$9,$10,$11,$12)
         RETURNING voucher_uuid, voucher_number, voucher_date::text AS voucher_date,
                   voucher_type, amount, payee, purpose, source_account_uuid,
                   expense_account_uuid, journal_entry_uuid, created_at`,
        [
          tenantUuid, businessUuid, voucherNumber, plan.voucherDate, plan.voucherType, plan.amount,
          plan.payee, plan.purpose,
          sourceAcc ? sourceAcc.account_uuid : null,
          expenseAcc ? expenseAcc.account_uuid : null,
          entry.entry_uuid, userUuid || null,
        ],
      );
      return res.rows[0];
    });
  }
}

module.exports = AccountingControlModel;
