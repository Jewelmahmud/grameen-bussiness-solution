/**
 * Pure accounting reports built from the ledger (accounting slice 3).
 *
 * Input account row: { account_uuid, account_code, account_name, account_name_bn, account_type,
 *   account_category, opening_balance, before_debit, before_credit, debit, credit }
 *   - opening_balance: entered per account, in the account's natural direction
 *     (assets/expenses: debit positive; liabilities/equity/revenue: credit positive)
 *   - before_*: posted ledger movement before the period (balance sheet: up to the date)
 *   - debit/credit: posted ledger movement inside the period
 * Nothing is stored: every figure comes from finance.general_ledger, so reports cannot drift.
 */
const { isRealDate } = require('./expenseRules');

const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const num = (v) => Number(v || 0);
const DEBIT_NORMAL = new Set(['asset', 'expense']);
const sideOf = (type) => (DEBIT_NORMAL.has(String(type || '').toLowerCase()) ? 1 : -1);
const typeOf = (a) => String(a.account_type || '').toLowerCase();
const isCogs = (a) => String(a.account_category || '').toLowerCase() === 'cogs';

const bad = (message) => Object.assign(new Error(message), { statusCode: 400 });

const info = (a) => ({
  account_uuid: a.account_uuid,
  account_code: a.account_code,
  account_name: a.account_name,
  account_name_bn: a.account_name_bn || null,
  account_type: typeOf(a),
  account_category: a.account_category || null,
});

/** Balance in the account's natural direction: opening + (debit - credit) x side. */
const natural = (a, debit, credit) => round2(num(a.opening_balance) + sideOf(a.account_type) * (num(debit) - num(credit)));

function trialBalance(accounts) {
  const rows = [];
  const totals = { opening_debit: 0, opening_credit: 0, debit: 0, credit: 0, closing_debit: 0, closing_credit: 0 };
  for (const a of accounts) {
    const opening = natural(a, a.before_debit, a.before_credit);
    const debit = round2(a.debit);
    const credit = round2(a.credit);
    const closing = round2(opening + sideOf(a.account_type) * (debit - credit));
    if (opening === 0 && debit === 0 && credit === 0 && closing === 0) continue;
    // Signed as debit-minus-credit, so it can be put in the right column.
    const openDr = round2(opening * sideOf(a.account_type));
    const closeDr = round2(closing * sideOf(a.account_type));
    const row = {
      ...info(a), opening, debit, credit, closing,
      opening_debit: openDr > 0 ? openDr : 0,
      opening_credit: openDr < 0 ? -openDr : 0,
      closing_debit: closeDr > 0 ? closeDr : 0,
      closing_credit: closeDr < 0 ? -closeDr : 0,
    };
    Object.keys(totals).forEach((k) => { totals[k] = round2(totals[k] + row[k]); });
    rows.push(row);
  }
  rows.sort((x, y) => String(x.account_code).localeCompare(String(y.account_code)));
  return {
    accounts: rows,
    totals,
    balanced: totals.closing_debit === totals.closing_credit && totals.debit === totals.credit,
  };
}

const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 10000) / 100 : 0);

function section(accounts, pick) {
  const list = accounts.filter(pick).map((a) => ({
    ...info(a), amount: round2(sideOf(a.account_type) * (num(a.debit) - num(a.credit))),
  })).filter((a) => a.amount !== 0)
    .sort((x, y) => String(x.account_code).localeCompare(String(y.account_code)));
  return { accounts: list, total: round2(list.reduce((s, a) => s + a.amount, 0)) };
}

/** Profit and loss for the period: only period movement on revenue and expense accounts. */
function profitAndLoss(accounts) {
  const revenue = section(accounts, (a) => typeOf(a) === 'revenue');
  const cogs = section(accounts, (a) => typeOf(a) === 'expense' && isCogs(a));
  const expenses = section(accounts, (a) => typeOf(a) === 'expense' && !isCogs(a));
  const gross = round2(revenue.total - cogs.total);
  const net = round2(gross - expenses.total);
  return {
    revenue, cogs, expenses,
    gross_profit: gross,
    net_profit: net,
    gross_margin_pct: pct(gross, revenue.total),
    net_margin_pct: pct(net, revenue.total),
  };
}

/**
 * Balance sheet as of a date (before_* = all movement up to and including the date).
 * Revenue and expense are not closed into equity in the books, so their net is shown as
 * "profit to date" on the equity side; the equation then holds for balanced books.
 */
function balanceSheet(accounts) {
  const group = (type) => {
    const list = accounts.filter((a) => typeOf(a) === type)
      .map((a) => ({ ...info(a), balance: natural(a, a.before_debit, a.before_credit) }))
      .filter((a) => a.balance !== 0)
      .sort((x, y) => String(x.account_code).localeCompare(String(y.account_code)));
    return { accounts: list, total: round2(list.reduce((s, a) => s + a.balance, 0)) };
  };
  const assets = group('asset');
  const liabilities = group('liability');
  const equity = group('equity');
  const revenue = group('revenue');
  const expense = group('expense');
  const profit = round2(revenue.total - expense.total);
  const right = round2(liabilities.total + equity.total + profit);
  return {
    assets, liabilities, equity,
    profit_to_date: profit,
    total_liabilities_and_equity: right,
    balanced: assets.total === right,
  };
}

const byTime = (x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1
  : String(x.created_at) < String(y.created_at) ? -1 : String(x.created_at) > String(y.created_at) ? 1 : 0);

/** One account's lines in the period with a running balance in its natural direction. */
function accountStatement(account, before, lines) {
  const side = sideOf(account.account_type);
  const opening = natural(account, before && before.before_debit, before && before.before_credit);
  let running = opening;
  const totals = { debit: 0, credit: 0 };
  const out = [...lines].sort(byTime).map((l) => {
    const debit = round2(l.debit);
    const credit = round2(l.credit);
    running = round2(running + side * (debit - credit));
    totals.debit = round2(totals.debit + debit);
    totals.credit = round2(totals.credit + credit);
    return { ...l, debit, credit, balance: running };
  });
  return { account: info(account), opening, lines: out, totals, closing: running };
}

/** Report period: defaults to the first of this month until today; dates are YYYY-MM-DD. */
function planRange({ start, end } = {}, today) {
  const from = start || `${today.slice(0, 7)}-01`;
  const to = end || today;
  if (!isRealDate(from) || !isRealDate(to)) throw bad('তারিখ অবৈধ (start_date / end_date)');
  if (from > to) throw bad('শুরুর তারিখ শেষ তারিখের পরে হতে পারবে না');
  return { start: from, end: to };
}

const CASH_FLOW_LABELS = Object.freeze({
  sale: 'বিক্রয় থেকে আয়',
  sale_refund: 'বিক্রয় ফেরত',
  customer_collection: 'বাকি আদায়',
  supplier_payment: 'সরবরাহকারীকে পরিশোধ',
  purchase: 'পণ্য ক্রয়',
  purchase_receipt: 'পণ্য ক্রয়/গ্রহণ',
  purchase_return: 'ক্রয় ফেরত',
  expense: 'দৈনন্দিন খরচ',
  payroll: 'বেতন-ভাতা প্রদান',
  reversal: 'এন্ট্রি রিভার্সাল',
  account_transfer: 'অভ্যন্তরীণ অ্যাকাউন্ট ট্রান্সফার',
  opening_balance: 'প্রারম্ভিক জের',
  investing: 'বিনিয়োগ (স্থায়ী সম্পদ)',
  financing: 'অর্থায়ন (মূলধন / ঋণ)',
  manual: 'অন্যান্য পরিচালন লেনদেন',
});

const OPERATING_REF_TYPES = new Set([
  'sale', 'sale_refund', 'customer_collection', 'supplier_payment',
  'expense', 'payroll', 'purchase', 'purchase_receipt', 'purchase_return', 'reversal',
]);

function isMoneyAccount(acc) {
  if (typeOf(acc) !== 'asset') return false;
  const code = String(acc.account_code || '').trim();
  return /^10\d{2}$/.test(code);
}

function classifyCashLine(row) {
  const ref = String(row.reference_type || 'manual').toLowerCase();
  if (ref === 'account_transfer') return { section: 'internal_transfers', groupKey: 'account_transfer' };
  if (OPERATING_REF_TYPES.has(ref)) return { section: 'operating', groupKey: ref };

  const counterparts = Array.isArray(row.counterparts) ? row.counterparts : [];
  for (const cp of counterparts) {
    const [cpType = '', cpCat = '', cpCode = ''] = String(cp).toLowerCase().split(':');
    if (
      (cpType === 'asset' && (cpCat === 'fixed_asset' || cpCat === 'non_current_asset' || /^1[5-9]\d{2}$/.test(cpCode)))
    ) {
      return { section: 'investing', groupKey: 'investing' };
    }
    if (
      cpType === 'equity'
      || (cpType === 'liability' && (cpCat === 'non_current_liability' || cpCat === 'long_term_liability' || /^2[5-9]\d{2}$/.test(cpCode)))
    ) {
      return { section: 'financing', groupKey: 'financing' };
    }
  }
  return { section: 'operating', groupKey: ref || 'manual' };
}

/**
 * Direct-method Cash Flow Statement derived from posted GL lines on money accounts (10xx).
 * Reconciles opening_cash + net_change === closing_cash across Cash, Bank, Mobile Banking.
 */
function cashFlowStatement(accounts = [], glLines = []) {
  const moneyAccounts = accounts.filter(isMoneyAccount).map((a) => {
    const opening = natural(a, a.before_debit, a.before_credit);
    const inflow = round2(a.debit);
    const outflow = round2(a.credit);
    const closing = round2(opening + inflow - outflow);
    return { ...info(a), opening, inflow, outflow, closing };
  }).sort((x, y) => String(x.account_code).localeCompare(String(y.account_code)));

  const openingCash = round2(moneyAccounts.reduce((s, a) => s + a.opening, 0));
  const closingFromAccounts = round2(moneyAccounts.reduce((s, a) => s + a.closing, 0));

  const sections = {
    operating: { map: new Map(), total: 0 },
    investing: { map: new Map(), total: 0 },
    financing: { map: new Map(), total: 0 },
    internal_transfers: { map: new Map(), items: [], total: 0 },
  };

  for (const line of glLines || []) {
    const delta = round2(num(line.debit) - num(line.credit));
    if (delta === 0) continue;
    const { section, groupKey } = classifyCashLine(line);
    sections[section].total = round2(sections[section].total + delta);
    if (section === 'internal_transfers') {
      sections.internal_transfers.items.push({
        date: line.date,
        entry_number: line.entry_number || '',
        account_code: line.account_code || '',
        account_name: line.account_name_bn || line.account_name || '',
        description: line.description || CASH_FLOW_LABELS.account_transfer,
        amount: delta,
      });
    } else {
      const prev = sections[section].map.get(groupKey) || {
        key: groupKey,
        label: CASH_FLOW_LABELS[groupKey] || groupKey,
        inflow: 0,
        outflow: 0,
        net: 0,
        count: 0,
      };
      if (delta > 0) prev.inflow = round2(prev.inflow + delta);
      else prev.outflow = round2(prev.outflow + Math.abs(delta));
      prev.net = round2(prev.net + delta);
      prev.count += 1;
      sections[section].map.set(groupKey, prev);
    }
  }

  const finalize = (s) => ({ items: Array.from(s.map.values()), total: round2(s.total) });
  const operating = finalize(sections.operating);
  const investing = finalize(sections.investing);
  const financing = finalize(sections.financing);
  const internalTransfers = {
    items: sections.internal_transfers.items,
    total: round2(sections.internal_transfers.total),
  };

  const netChange = round2(operating.total + investing.total + financing.total + internalTransfers.total);
  const computedClosing = round2(openingCash + netChange);
  const closingCash = moneyAccounts.length > 0 ? closingFromAccounts : computedClosing;

  return {
    opening_cash: openingCash,
    operating,
    investing,
    financing,
    internal_transfers: internalTransfers,
    net_change: netChange,
    closing_cash: closingCash,
    reconciled: Math.abs(round2(computedClosing - closingCash)) < 0.01,
    accounts: moneyAccounts,
  };
}

module.exports = {
  trialBalance, profitAndLoss, balanceSheet, accountStatement, cashFlowStatement, planRange, sideOf, round2,
};
