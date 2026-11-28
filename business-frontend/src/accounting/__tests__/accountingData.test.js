import {
  normalizeAccount, normalizeEntry, lineTotals, journalProblem, buildJournalPayload, emptyLine,
  typeLabel, statusLabel, referenceLabel, canHaveOpening, groupAccounts, buildAccountPayload, accountProblem, money,
} from '../accountingData';
import { financeApi } from '../../services/ErpApiService';

// Shapes exactly as the backend returns them (pg DECIMAL comes back as strings).
const accountRow = (over = {}) => ({
  account_uuid: 'a-1', account_code: '1000', account_name: 'Cash', account_name_bn: 'নগদ',
  account_type: 'asset', account_category: 'current_asset', parent_account_uuid: null,
  is_active: true, is_system_account: true, opening_balance: '12000.00', current_balance: '12625.50',
  description: null, parent_name: null, ...over,
});

const entryRow = (over = {}) => ({
  entry_uuid: 'e-1', entry_number: 'JE-202611-0001', entry_date: '2026-11-05', description: 'বিক্রয় ORD-1',
  reference_type: 'sale', reference_number: 'ORD-1', total_debit: '300.00', total_credit: '300.00',
  status: 'posted', posted_at: '2026-11-05T04:00:00.000Z', created_at: '2026-11-05T04:00:00.000Z', ...over,
});

describe('accounts', () => {
  it('maps an account row, numbers as numbers, Bangla name first', () => {
    expect(normalizeAccount(accountRow())).toEqual({
      id: 'a-1', code: '1000', name: 'Cash', nameBn: 'নগদ', displayName: 'নগদ', type: 'asset',
      category: 'current_asset', isSystem: true, isActive: true, opening: 12000, balance: 12625.5,
    });
    expect(normalizeAccount(accountRow({ account_name_bn: null })).displayName).toBe('Cash');
  });

  it('labels account types in Bangla', () => {
    expect(typeLabel('asset')).toBe('সম্পদ');
    expect(typeLabel('liability')).toBe('দায়');
    expect(typeLabel('equity')).toBe('মূলধন');
    expect(typeLabel('revenue')).toBe('আয়');
    expect(typeLabel('expense')).toBe('ব্যয়');
  });

  it('only assets and liabilities take an opening balance (as the server enforces)', () => {
    expect(canHaveOpening({ type: 'asset' })).toBe(true);
    expect(canHaveOpening({ type: 'liability' })).toBe(true);
    expect(canHaveOpening({ type: 'equity' })).toBe(false);
    expect(canHaveOpening({ type: 'revenue' })).toBe(false);
  });

  it('groups accounts by type in the usual order, sorted by code', () => {
    const groups = groupAccounts([
      normalizeAccount(accountRow({ account_uuid: 'x', account_code: '4000', account_type: 'revenue' })),
      normalizeAccount(accountRow({ account_uuid: 'y', account_code: '1010' })),
      normalizeAccount(accountRow()),
    ]);
    expect(groups.map((g) => g.type)).toEqual(['asset', 'revenue']);
    expect(groups[0].accounts.map((a) => a.code)).toEqual(['1000', '1010']);
  });

  it('builds a new-account request and says what is missing', () => {
    expect(accountProblem({ code: '', name: 'x', type: 'asset' })).toMatch(/কোড/);
    expect(accountProblem({ code: '1300', name: ' ', type: 'asset' })).toMatch(/নাম/);
    expect(accountProblem({ code: '1300', name: 'Shop', type: '' })).toMatch(/ধরন/);
    expect(accountProblem({ code: '1300', name: 'Shop', type: 'asset', opening: '-5x' })).toMatch(/প্রারম্ভিক/);
    expect(accountProblem({ code: '1300', name: 'Shop', type: 'asset' })).toBeNull();
    expect(buildAccountPayload({ code: ' 1300 ', name: ' Furniture ', nameBn: ' আসবাব ', type: 'asset', opening: '700' }))
      .toEqual({ account_code: '1300', account_name: 'Furniture', account_name_bn: 'আসবাব', account_type: 'asset', opening_balance: 700 });
    expect(buildAccountPayload({ code: '4100', name: 'Service', nameBn: '', type: 'revenue', opening: '' }))
      .toEqual({ account_code: '4100', account_name: 'Service', account_type: 'revenue' });
  });
});

describe('journal entries', () => {
  it('maps a list row and a detail row with lines', () => {
    expect(normalizeEntry(entryRow())).toMatchObject({
      id: 'e-1', number: 'JE-202611-0001', date: '2026-11-05', description: 'বিক্রয় ORD-1',
      referenceType: 'sale', referenceNumber: 'ORD-1', debit: 300, credit: 300, status: 'posted', lines: [],
    });
    const detail = normalizeEntry(entryRow({
      lines: [{ line_number: 1, account_uuid: 'a-1', account_code: '1000', account_name: 'Cash', description: null, debit_amount: '300.00', credit_amount: '0.00' }],
    }));
    expect(detail.lines).toEqual([{ accountId: 'a-1', accountCode: '1000', accountName: 'Cash', description: '', debit: 300, credit: 0 }]);
    const bangla = normalizeEntry(entryRow({ lines: [{ account_uuid: 'a-1', account_code: '1000', account_name: 'Cash', account_name_bn: 'নগদ', debit_amount: '1', credit_amount: '0' }] }));
    expect(bangla.lines[0].accountName).toBe('নগদ');
  });

  it('shows a negative amount with the minus before the taka sign', () => {
    expect(money(-250)).toMatch(/^-৳(২৫০|250)$/);
    expect(money(1000)).toMatch(/^৳(১,০০০|1,000)$/);
  });

  it('labels statuses and automatic entry sources', () => {
    expect(statusLabel('draft')).toBe('খসড়া');
    expect(statusLabel('posted')).toBe('পোস্ট হয়েছে');
    expect(statusLabel('cancelled')).toBe('বাতিল');
    expect(referenceLabel('sale')).toBe('বিক্রয়');
    expect(referenceLabel('purchase_receipt')).toBe('পণ্য গ্রহণ');
    expect(referenceLabel(null)).toBe('হাতে লেখা');
  });

  it('adds up the lines to the paisa', () => {
    const lines = [
      { accountId: 'a', debit: '0.1', credit: '' },
      { accountId: 'b', debit: '0.2', credit: '' },
      { accountId: 'c', debit: '', credit: '0.3' },
    ];
    expect(lineTotals(lines)).toEqual({ debit: 0.3, credit: 0.3, difference: 0, balanced: true });
    expect(lineTotals([{ debit: '10' }, { credit: '4' }])).toEqual({ debit: 10, credit: 4, difference: 6, balanced: false });
    expect(lineTotals([emptyLine(), emptyLine()]).balanced).toBe(false);
  });

  it('says what is wrong before sending, using the same rules as the server', () => {
    const ok = [{ accountId: 'a', debit: '100', credit: '' }, { accountId: 'b', debit: '', credit: '100' }];
    expect(journalProblem({ description: 'x', lines: ok })).toBeNull();
    expect(journalProblem({ description: ' ', lines: ok })).toMatch(/বিবরণ/);
    expect(journalProblem({ description: 'x', lines: [ok[0], emptyLine()] })).toMatch(/দুটি/);
    expect(journalProblem({ description: 'x', lines: [ok[0], { accountId: '', debit: '', credit: '100' }] })).toMatch(/অ্যাকাউন্ট/);
    expect(journalProblem({ description: 'x', lines: [{ accountId: 'a', debit: '100', credit: '100' }, ok[1]] })).toMatch(/ডেবিট অথবা ক্রেডিট/);
    expect(journalProblem({ description: 'x', lines: [{ accountId: 'a', debit: '-5', credit: '' }, ok[1]] })).toMatch(/ডেবিট অথবা ক্রেডিট/);
    expect(journalProblem({ description: 'x', lines: [{ accountId: 'a', debit: '90', credit: '' }, ok[1]] })).toMatch(/সমান/);
  });

  it('builds the request: empty lines dropped, amounts as numbers, line note only when filled', () => {
    const body = buildJournalPayload({
      date: '2026-11-20', description: ' মালিক টাকা দিলেন ',
      lines: [
        { accountId: 'a', debit: '500', credit: '', description: ' নগদ ' },
        emptyLine(),
        { accountId: 'b', debit: '', credit: '500', description: '' },
      ],
    });
    expect(body).toEqual({
      entry_date: '2026-11-20', description: 'মালিক টাকা দিলেন',
      lines: [
        { account_uuid: 'a', debit_amount: 500, credit_amount: 0, description: 'নগদ' },
        { account_uuid: 'b', debit_amount: 0, credit_amount: 500 },
      ],
    });
  });
});

describe('real client has what the accounting page calls', () => {
  it.each([
    'listAccounts', 'createAccount', 'seedDefaultAccounts', 'setOpeningBalance',
    'listJournalEntries', 'getJournalEntry', 'createJournalEntry', 'postJournalEntry', 'cancelJournalEntry',
    'getTrialBalance', 'getLedgerProfitLoss', 'getLedgerBalanceSheet', 'getAccountStatement',
  ])('%s', (fn) => {
    expect(typeof financeApi[fn]).toBe('function');
  });
});
