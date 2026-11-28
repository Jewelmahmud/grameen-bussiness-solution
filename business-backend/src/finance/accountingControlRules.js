/**
 * Pure business rules for accounting controls:
 * - Fiscal periods & year-end closing entries
 * - Bank accounts & bank reconciliation math
 * - Cheques & Post-Dated Cheques (PDC)
 * - Petty cash vouchers
 */
const { isRealDate } = require('./expenseRules');
const { round2 } = require('../purchasing/purchaseRules');

const MAX_AMOUNT = 999999999;
const PERIOD_TYPES = Object.freeze(['month', 'quarter', 'year']);
const BANK_TYPES = Object.freeze(['current', 'savings', 'mobile_wallet', 'other']);
const CHEQUE_DIRECTIONS = Object.freeze(['received', 'issued']);
const CHEQUE_STATUSES = Object.freeze(['pending', 'deposited', 'cleared', 'bounced', 'cancelled']);
const PETTY_CASH_TYPES = Object.freeze(['replenish', 'disburse']);

const CHEQUE_TRANSITIONS = Object.freeze({
  pending: ['deposited', 'cleared', 'bounced', 'cancelled'],
  deposited: ['cleared', 'bounced', 'cancelled'],
  cleared: [],
  bounced: [],
  cancelled: [],
});

function badRequest(message) {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
}

function conflict(message) {
  const err = new Error(message);
  err.statusCode = 409;
  return err;
}

function parsePositiveAmount(value, label = 'পরিমাণ') {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0 || n > MAX_AMOUNT) {
    throw badRequest(`${label} শূন্যের বেশি বৈধ সংখ্যা হতে হবে`);
  }
  return round2(n);
}

function planFiscalPeriod(data = {}) {
  const name = String(data.name || '').trim();
  if (!name) throw badRequest('অর্থবছর বা মেয়াদের নাম দিন');
  const periodType = String(data.period_type || data.periodType || 'month').trim().toLowerCase();
  if (!PERIOD_TYPES.includes(periodType)) {
    throw badRequest('মেয়াদের ধরন month, quarter অথবা year হতে হবে');
  }
  const startDate = String(data.start_date || data.startDate || '').trim().slice(0, 10);
  const endDate = String(data.end_date || data.endDate || '').trim().slice(0, 10);
  if (!isRealDate(startDate) || !isRealDate(endDate)) {
    throw badRequest('শুরু এবং শেষের তারিখ সঠিক YYYY-MM-DD ফরম্যাটে দিন');
  }
  if (endDate < startDate) {
    throw badRequest('শেষের তারিখ শুরুর তারিখের আগে হতে পারবে না');
  }
  const notes = data.notes ? String(data.notes).trim().slice(0, 1000) : null;
  return { name: name.slice(0, 120), periodType, startDate, endDate, notes };
}

/**
 * Builds balanced closing journal lines to zero out Revenue & Expense accounts
 * for the period and transfer Net Income (or Loss) into Owner's Equity.
 *
 * @param {{ accounts: Array<{account_uuid, account_type, account_name, net_debit, net_credit}>, equityAccountUuid: string }} args
 */
function buildYearEndClosingLines({ accounts = [], equityAccountUuid }) {
  if (!equityAccountUuid) throw badRequest('মালিকের মূলধন (Equity) অ্যাকাউন্ট পাওয়া যায়নি');
  const lines = [];
  let totalRevenue = 0;
  let totalExpense = 0;

  for (const acc of accounts) {
    const dr = Number(acc.net_debit || 0);
    const cr = Number(acc.net_credit || 0);
    if (acc.account_type === 'revenue') {
      const net = round2(cr - dr);
      if (net === 0) continue;
      totalRevenue = round2(totalRevenue + net);
      lines.push({
        account_uuid: acc.account_uuid,
        account_type: 'revenue',
        debit_amount: net > 0 ? net : 0,
        credit_amount: net < 0 ? Math.abs(net) : 0,
        description: `মেয়াদ সমাপনী — ${acc.account_name || 'আয়'}`,
      });
    } else if (acc.account_type === 'expense') {
      const net = round2(dr - cr);
      if (net === 0) continue;
      totalExpense = round2(totalExpense + net);
      lines.push({
        account_uuid: acc.account_uuid,
        account_type: 'expense',
        debit_amount: net < 0 ? Math.abs(net) : 0,
        credit_amount: net > 0 ? net : 0,
        description: `মেয়াদ সমাপনী — ${acc.account_name || 'ব্যয়'}`,
      });
    }
  }

  const netIncome = round2(totalRevenue - totalExpense);
  if (lines.length === 0) {
    return { netIncome: 0, totalRevenue: 0, totalExpense: 0, lines: [] };
  }

  if (netIncome !== 0) {
    lines.push({
      account_uuid: equityAccountUuid,
      account_type: 'equity',
      debit_amount: netIncome < 0 ? Math.abs(netIncome) : 0,
      credit_amount: netIncome > 0 ? netIncome : 0,
      description: netIncome >= 0 ? 'মেয়াদ সমাপনী নিট লাভ মূলধনে স্থানান্তর' : 'মেয়াদ সমাপনী নিট ক্ষতি মূলধনে স্থানান্তর',
    });
  }

  lines.sort((a, b) => String(a.account_uuid).localeCompare(String(b.account_uuid)));
  return { netIncome, totalRevenue, totalExpense, lines };
}

function planBankAccount(data = {}) {
  const bankName = String(data.bank_name || data.bankName || '').trim();
  if (!bankName) throw badRequest('ব্যাংকের নাম দিন');
  const accountNumber = String(data.account_number || data.accountNumber || '').trim();
  if (!accountNumber) throw badRequest('ব্যাংক অ্যাকাউন্ট নম্বর দিন');
  const accountType = String(data.account_type || data.accountType || 'current').trim().toLowerCase();
  if (!BANK_TYPES.includes(accountType)) {
    throw badRequest('অ্যাকাউন্টের ধরন current, savings, mobile_wallet অথবা other হতে হবে');
  }
  return {
    bankName: bankName.slice(0, 150),
    branchName: data.branch_name ? String(data.branch_name).trim().slice(0, 150) : null,
    accountNumber: accountNumber.slice(0, 80),
    accountHolder: data.account_holder ? String(data.account_holder).trim().slice(0, 150) : null,
    routingNumber: data.routing_number ? String(data.routing_number).trim().slice(0, 50) : null,
    accountType,
    accountUuid: data.account_uuid || null,
  };
}

function computeReconciliationSummary({
  openingBalance = 0,
  statementBalance = 0,
  entries = [],
  clearedIds = [],
}) {
  const clearedSet = new Set(Array.isArray(clearedIds) ? clearedIds.map(String) : []);
  const opening = round2(Number(openingBalance || 0));
  const stmtBal = round2(Number(statementBalance || 0));

  let totalNet = 0;
  let clearedNet = 0;
  let outstandingDeposits = 0;
  let outstandingWithdrawals = 0;

  for (const row of entries) {
    const dr = round2(Number(row.debit_amount || 0));
    const cr = round2(Number(row.credit_amount || 0));
    const net = round2(dr - cr);
    totalNet = round2(totalNet + net);
    if (clearedSet.has(String(row.ledger_uuid))) {
      clearedNet = round2(clearedNet + net);
    } else {
      if (dr > 0) outstandingDeposits = round2(outstandingDeposits + dr);
      if (cr > 0) outstandingWithdrawals = round2(outstandingWithdrawals + cr);
    }
  }

  const bookBalance = round2(opening + totalNet);
  const clearedBalance = round2(opening + clearedNet);
  const difference = round2(stmtBal - clearedBalance);

  return {
    openingBalance: opening,
    bookBalance,
    clearedBalance,
    statementBalance: stmtBal,
    outstandingDeposits,
    outstandingWithdrawals,
    difference,
    isReconciled: difference === 0,
  };
}

function planCheque(data = {}, { today } = {}) {
  const chequeNumber = String(data.cheque_number || data.chequeNumber || '').trim();
  if (!chequeNumber) throw badRequest('চেক নম্বর দিন');
  const direction = String(data.direction || '').trim().toLowerCase();
  if (!CHEQUE_DIRECTIONS.includes(direction)) {
    throw badRequest('চেকের ধরন received (প্রাপ্ত) অথবা issued (প্রদত্ত) হতে হবে');
  }
  const bankName = String(data.bank_name || data.bankName || '').trim();
  if (!bankName) throw badRequest('ব্যাংকের নাম দিন');
  const partyName = String(data.party_name || data.partyName || '').trim();
  if (!partyName) throw badRequest('গ্রাহক বা সরবরাহকারীর নাম দিন');

  const issueDate = String(data.issue_date || data.issueDate || today || '').trim().slice(0, 10);
  const maturityDate = String(data.maturity_date || data.maturityDate || issueDate).trim().slice(0, 10);
  if (!isRealDate(issueDate) || !isRealDate(maturityDate)) {
    throw badRequest('চেকের তারিখ সঠিক YYYY-MM-DD ফরম্যাটে দিন');
  }
  const amount = parsePositiveAmount(data.amount, 'চেকের পরিমাণ');

  return {
    chequeNumber: chequeNumber.slice(0, 80),
    direction,
    bankAccountUuid: data.bank_account_uuid || null,
    bankName: bankName.slice(0, 150),
    partyName: partyName.slice(0, 150),
    issueDate,
    maturityDate,
    amount,
    notes: data.notes ? String(data.notes).trim().slice(0, 1000) : null,
  };
}

function validateChequeTransition(fromStatus, toStatus) {
  if (!CHEQUE_STATUSES.includes(toStatus)) {
    throw badRequest('অবৈধ চেক স্ট্যাটাস');
  }
  if (fromStatus === toStatus) {
    throw conflict('চেকটি ইতিমধ্যেই এই স্ট্যাটাসে আছে');
  }
  const allowed = CHEQUE_TRANSITIONS[fromStatus] || [];
  if (!allowed.includes(toStatus)) {
    throw conflict(`${fromStatus} থেকে ${toStatus} স্ট্যাটাসে পরিবর্তন করা যাবে না`);
  }
}

function planPettyCashVoucher(data = {}, { today } = {}) {
  const voucherType = String(data.voucher_type || data.voucherType || '').trim().toLowerCase();
  if (!PETTY_CASH_TYPES.includes(voucherType)) {
    throw badRequest('ভাউচারের ধরন replenish (জমা) অথবা disburse (খরচ) হতে হবে');
  }
  const amount = parsePositiveAmount(data.amount, 'ভাউচারের পরিমাণ');
  const purpose = String(data.purpose || '').trim();
  if (!purpose) throw badRequest('খরচ বা জমার উদ্দেশ্য লিখুন');
  const voucherDate = String(data.voucher_date || data.voucherDate || today || '').trim().slice(0, 10);
  if (!isRealDate(voucherDate)) throw badRequest('ভাউচারের তারিখ সঠিক YYYY-MM-DD ফরম্যাটে দিন');

  return {
    voucherType,
    amount,
    purpose: purpose.slice(0, 500),
    payee: data.payee ? String(data.payee).trim().slice(0, 150) : null,
    voucherDate,
    sourceAccountUuid: data.source_account_uuid || null,
    expenseAccountUuid: data.expense_account_uuid || null,
  };
}

module.exports = {
  PERIOD_TYPES,
  BANK_TYPES,
  CHEQUE_DIRECTIONS,
  CHEQUE_STATUSES,
  PETTY_CASH_TYPES,
  planFiscalPeriod,
  buildYearEndClosingLines,
  planBankAccount,
  computeReconciliationSummary,
  planCheque,
  validateChequeTransition,
  planPettyCashVoucher,
};
