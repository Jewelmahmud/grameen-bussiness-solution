import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AccountsTab from '../AccountsTab';
import JournalTab from '../JournalTab';
import JournalEntryDialog from '../JournalEntryDialog';
import {
  TrialBalanceView, ProfitLossView, BalanceSheetView, AccountStatementView,
} from '../LedgerReports';
import AccountingPage from '../AccountingPage';

// ── Shapes exactly as the backend returns them ───────────────────────────────
const account = (code, type, over = {}) => ({
  account_uuid: `a-${code}`, account_code: code, account_name: `Acc ${code}`, account_name_bn: null,
  account_type: type, account_category: null, is_active: true, is_system_account: true,
  opening_balance: '0.00', current_balance: '0.00', ...over,
});
const CHART = [
  account('1000', 'asset', { account_name: 'Cash', account_name_bn: 'নগদ', opening_balance: '12000.00', current_balance: '12625.00' }),
  account('2000', 'liability', { account_name_bn: 'দেনা (সরবরাহকারী)' }),
  account('3000', 'equity', { account_name_bn: 'মালিকের মূলধন' }),
  account('4000', 'revenue', { account_name_bn: 'বিক্রয়' }),
];

const entry = (over = {}) => ({
  entry_uuid: 'e-1', entry_number: 'JE-202611-0001', entry_date: '2026-11-05', description: 'বিক্রয় ORD-1',
  reference_type: 'sale', reference_number: 'ORD-1', total_debit: '300.00', total_credit: '300.00', status: 'posted', ...over,
});
const lines = [
  { line_number: 1, account_uuid: 'a-1000', account_code: '1000', account_name: 'Cash', description: null, debit_amount: '300.00', credit_amount: '0.00' },
  { line_number: 2, account_uuid: 'a-4000', account_code: '4000', account_name: 'Sales', description: null, debit_amount: '0.00', credit_amount: '300.00' },
];

const tbRow = (code, type, over) => ({
  account_uuid: `a-${code}`, account_code: code, account_name: `Acc ${code}`, account_name_bn: null, account_type: type,
  opening: 0, debit: 0, credit: 0, closing: 0, opening_debit: 0, opening_credit: 0, closing_debit: 0, closing_credit: 0, ...over,
});
const trialBalance = (over = {}) => ({
  start: '2026-11-01', end: '2026-11-30',
  accounts: [
    tbRow('1000', 'asset', { opening: 12400, debit: 300, credit: 75, closing: 12625, closing_debit: 12625 }),
    tbRow('3000', 'equity', { opening: 12400, closing: 12400, closing_credit: 12400 }),
    tbRow('4000', 'revenue', { credit: 300, closing: 300, closing_credit: 300 }),
  ],
  totals: { opening_debit: 12400, opening_credit: 12400, debit: 375, credit: 375, closing_debit: 12700, closing_credit: 12700 },
  balanced: true,
  ...over,
});
const section = (list) => ({ accounts: list, total: list.reduce((s, a) => s + a.amount, 0) });
const pl = {
  period: { start_date: '2026-11-01', end_date: '2026-11-30' },
  revenue: section([{ account_code: '4000', account_name: 'Sales', account_name_bn: 'বিক্রয়', amount: 300 }]),
  cogs: section([{ account_code: '5000', account_name: 'COGS', account_name_bn: null, amount: 180 }]),
  expenses: section([{ account_code: '5100', account_name: 'General Expenses', account_name_bn: 'সাধারণ খরচ', amount: 75 }]),
  gross_profit: 120, net_profit: 45, gross_margin_pct: 40, net_margin_pct: 15,
};
const bsGroup = (list) => ({ accounts: list, total: list.reduce((s, a) => s + a.balance, 0) });
const bs = {
  as_of_date: '2026-11-20',
  assets: bsGroup([{ account_code: '1000', account_name: 'Cash', account_name_bn: 'নগদ', balance: 17445 }]),
  liabilities: bsGroup([{ account_code: '2000', account_name: 'Payable', account_name_bn: null, balance: 3000 }]),
  equity: bsGroup([{ account_code: '3000', account_name: 'Equity', account_name_bn: null, balance: 14000 }]),
  profit_to_date: 445, total_liabilities_and_equity: 17445, balanced: true,
};
const statement = {
  start: '2026-11-01', end: '2026-11-30',
  account: { account_uuid: 'a-1000', account_code: '1000', account_name: 'Cash', account_name_bn: 'নগদ', account_type: 'asset' },
  opening: 12400,
  lines: [
    { date: '2026-11-05', entry_number: 'JE-202611-0002', description: 'বিক্রয়', debit: 300, credit: 0, balance: 12700 },
    { date: '2026-11-10', entry_number: 'JE-202611-0003', description: 'খরচ', debit: 0, credit: 75, balance: 12625 },
  ],
  totals: { debit: 300, credit: 75 }, closing: 12625,
};

const makeApi = (over = {}) => ({
  listAccounts: jest.fn().mockResolvedValue(CHART),
  seedDefaultAccounts: jest.fn().mockResolvedValue(CHART),
  createAccount: jest.fn().mockResolvedValue({ account_uuid: 'a-new' }),
  setOpeningBalance: jest.fn().mockResolvedValue({}),
  listJournalEntries: jest.fn().mockResolvedValue([entry(), entry({ entry_uuid: 'e-2', entry_number: 'JE-202611-0002', status: 'draft', reference_type: null, description: 'মালিকের পুঁজি' })]),
  getJournalEntry: jest.fn().mockImplementation(async (id) => ({ ...entry(id === 'e-2' ? { entry_uuid: 'e-2', status: 'draft', reference_type: null } : {}), lines })),
  createJournalEntry: jest.fn().mockResolvedValue({ entry_uuid: 'e-9', status: 'draft' }),
  postJournalEntry: jest.fn().mockResolvedValue({ entry_uuid: 'e-9', status: 'posted' }),
  cancelJournalEntry: jest.fn().mockResolvedValue({ status: 'cancelled' }),
  getTrialBalance: jest.fn().mockResolvedValue(trialBalance()),
  getLedgerProfitLoss: jest.fn().mockResolvedValue(pl),
  getLedgerBalanceSheet: jest.fn().mockResolvedValue(bs),
  getAccountStatement: jest.fn().mockResolvedValue(statement),
  ...over,
});

const rowOf = (label) => screen.getByRole('row', { name: new RegExp(label) });
const amount = (n) => new RegExp(`${Number(n).toLocaleString('bn-BD')}|${Number(n).toLocaleString('en-US')}`);

// ── Chart of accounts ────────────────────────────────────────────────────────
describe('AccountsTab', () => {
  it('lists accounts under their type with opening and current balance', async () => {
    render(<AccountsTab api={makeApi()} />);
    expect(await screen.findByText('নগদ')).toBeInTheDocument();
    expect(screen.getByText('সম্পদ')).toBeInTheDocument();
    expect(screen.getByText('মূলধন')).toBeInTheDocument();
    const cashRow = rowOf('নগদ');
    expect(within(cashRow).getByText(amount(12000))).toBeInTheDocument();
    expect(within(cashRow).getByText(amount(12625))).toBeInTheDocument();
  });

  it('a tenant with no accounts can create the default chart', async () => {
    const api = makeApi({ listAccounts: jest.fn().mockResolvedValueOnce([]).mockResolvedValue(CHART) });
    render(<AccountsTab api={api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'ডিফল্ট অ্যাকাউন্ট তৈরি করুন' }));
    await waitFor(() => expect(api.seedDefaultAccounts).toHaveBeenCalled());
    expect(await screen.findByText('নগদ')).toBeInTheDocument();
  });

  it('sets an opening balance on an asset and reloads; equity has no such button', async () => {
    const api = makeApi();
    render(<AccountsTab api={api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'প্রারম্ভিক জের: 1000' }));
    const field = screen.getByLabelText('প্রারম্ভিক জের (৳)');
    await userEvent.clear(field);
    await userEvent.type(field, '5000');
    await userEvent.click(screen.getByRole('button', { name: 'সংরক্ষণ' }));
    await waitFor(() => expect(api.setOpeningBalance).toHaveBeenCalledWith('a-1000', 5000));
    await waitFor(() => expect(api.listAccounts).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('button', { name: 'প্রারম্ভিক জের: 3000' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'প্রারম্ভিক জের: 4000' })).not.toBeInTheDocument();
  });

  it('shows the server message when an opening balance is refused', async () => {
    const api = makeApi({ setOpeningBalance: jest.fn().mockRejectedValue({ response: { data: { message: 'এই অ্যাকাউন্টে লেনদেন শুরু হয়ে গেছে' } } }) });
    render(<AccountsTab api={api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'প্রারম্ভিক জের: 1000' }));
    await userEvent.click(screen.getByRole('button', { name: 'সংরক্ষণ' }));
    expect(await screen.findByText('এই অ্যাকাউন্টে লেনদেন শুরু হয়ে গেছে')).toBeInTheDocument();
  });

  it('adds a new account', async () => {
    const api = makeApi();
    render(<AccountsTab api={api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'নতুন অ্যাকাউন্ট' }));
    const dialog = screen.getByRole('dialog');
    const save = within(dialog).getByRole('button', { name: 'অ্যাকাউন্ট যোগ করুন' });
    expect(save).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText('কোড'), '1300');
    await userEvent.type(within(dialog).getByLabelText('নাম (ইংরেজি)'), 'Furniture');
    await userEvent.type(within(dialog).getByLabelText('নাম (বাংলা)'), 'আসবাব');
    await userEvent.selectOptions(within(dialog).getByLabelText('ধরন'), 'asset');
    await userEvent.type(within(dialog).getByLabelText('প্রারম্ভিক জের (৳)'), '700');
    await userEvent.click(save);
    await waitFor(() => expect(api.createAccount).toHaveBeenCalledWith({
      account_code: '1300', account_name: 'Furniture', account_name_bn: 'আসবাব', account_type: 'asset', opening_balance: 700,
    }));
  });

  it('opens an account statement from the list', async () => {
    const onOpenStatement = jest.fn();
    render(<AccountsTab api={makeApi()} onOpenStatement={onOpenStatement} />);
    await userEvent.click(await screen.findByRole('button', { name: 'বিবরণী: 1000' }));
    expect(onOpenStatement).toHaveBeenCalledWith('a-1000');
  });
});

// ── Journal ──────────────────────────────────────────────────────────────────
describe('JournalEntryDialog', () => {
  const accounts = CHART;
  const fill = async (dialog, n, { acc, debit, credit }) => {
    await userEvent.selectOptions(within(dialog).getByLabelText(`লাইন ${n} অ্যাকাউন্ট`), acc);
    if (debit) await userEvent.type(within(dialog).getByLabelText(`লাইন ${n} ডেবিট`), debit);
    if (credit) await userEvent.type(within(dialog).getByLabelText(`লাইন ${n} ক্রেডিট`), credit);
  };

  it('cannot save until the entry balances, then saves a draft', async () => {
    const api = makeApi();
    const onSaved = jest.fn();
    render(<JournalEntryDialog open accounts={accounts} api={api} onClose={() => {}} onSaved={onSaved} />);
    const dialog = screen.getByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('বিবরণ'), 'মালিকের পুঁজি');
    await fill(dialog, 1, { acc: 'a-1000', debit: '500' });
    await fill(dialog, 2, { acc: 'a-3000', credit: '400' });
    expect(within(dialog).getByRole('button', { name: 'খসড়া সংরক্ষণ' })).toBeDisabled();
    expect(within(dialog).getByText('ডেবিট ও ক্রেডিটের মোট সমান নয়')).toBeInTheDocument();

    await userEvent.clear(within(dialog).getByLabelText('লাইন 2 ক্রেডিট'));
    await userEvent.type(within(dialog).getByLabelText('লাইন 2 ক্রেডিট'), '500');
    await userEvent.click(within(dialog).getByRole('button', { name: 'খসড়া সংরক্ষণ' }));
    await waitFor(() => expect(api.createJournalEntry).toHaveBeenCalledWith(expect.objectContaining({
      description: 'মালিকের পুঁজি',
      lines: [
        { account_uuid: 'a-1000', debit_amount: 500, credit_amount: 0 },
        { account_uuid: 'a-3000', debit_amount: 0, credit_amount: 500 },
      ],
    })));
    expect(api.postJournalEntry).not.toHaveBeenCalled();
    expect(onSaved).toHaveBeenCalled();
  });

  it('can add a third line, and "save and post" posts the new entry', async () => {
    const api = makeApi();
    render(<JournalEntryDialog open accounts={accounts} api={api} onClose={() => {}} onSaved={() => {}} />);
    const dialog = screen.getByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('বিবরণ'), 'ভাগ করা');
    await userEvent.click(within(dialog).getByRole('button', { name: 'লাইন যোগ করুন' }));
    await fill(dialog, 1, { acc: 'a-1000', debit: '100' });
    await fill(dialog, 2, { acc: 'a-3000', credit: '60' });
    await fill(dialog, 3, { acc: 'a-4000', credit: '40' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'সংরক্ষণ ও পোস্ট' }));
    await waitFor(() => expect(api.postJournalEntry).toHaveBeenCalledWith('e-9'));
    expect(api.createJournalEntry.mock.calls[0][0].lines).toHaveLength(3);
  });

  it('shows the server message when the entry is refused', async () => {
    const api = makeApi({ createJournalEntry: jest.fn().mockRejectedValue({ response: { data: { message: 'ভবিষ্যতের তারিখে এন্ট্রি করা যাবে না' } } }) });
    render(<JournalEntryDialog open accounts={accounts} api={api} onClose={() => {}} onSaved={() => {}} />);
    const dialog = screen.getByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('বিবরণ'), 'x');
    await fill(dialog, 1, { acc: 'a-1000', debit: '5' });
    await fill(dialog, 2, { acc: 'a-3000', credit: '5' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'খসড়া সংরক্ষণ' }));
    expect(await screen.findByText('ভবিষ্যতের তারিখে এন্ট্রি করা যাবে না')).toBeInTheDocument();
  });

  it('only offers active accounts', () => {
    const withInactive = [...CHART, account('1500', 'asset', { account_name_bn: 'বন্ধ খাতা', is_active: false })];
    render(<JournalEntryDialog open accounts={withInactive} api={makeApi()} onClose={() => {}} onSaved={() => {}} />);
    expect(screen.queryAllByRole('option', { name: /বন্ধ খাতা/ })).toHaveLength(0);
  });
});

describe('JournalTab', () => {
  it('lists entries with source, status and amount', async () => {
    render(<JournalTab api={makeApi()} />);
    expect(await screen.findByText('JE-202611-0001')).toBeInTheDocument();
    const row = rowOf('JE-202611-0001');
    expect(within(row).getByText('বিক্রয়')).toBeInTheDocument();
    expect(within(row).getByText('পোস্ট হয়েছে')).toBeInTheDocument();
    const draft = rowOf('JE-202611-0002');
    expect(within(draft).getByText('হাতে লেখা')).toBeInTheDocument();
    expect(within(draft).getByText('খসড়া')).toBeInTheDocument();
  });

  it('opens an entry with its lines; a posted entry cannot be posted or cancelled again', async () => {
    const api = makeApi();
    render(<JournalTab api={api} />);
    await userEvent.click(await screen.findByText('JE-202611-0001'));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(/Sales/)).toBeInTheDocument();
    expect(api.getJournalEntry).toHaveBeenCalledWith('e-1');
    expect(within(dialog).queryByRole('button', { name: 'পোস্ট করুন' })).not.toBeInTheDocument();
  });

  it('posts a draft and reloads the list', async () => {
    const api = makeApi();
    render(<JournalTab api={api} />);
    await userEvent.click(await screen.findByText('JE-202611-0002'));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(await within(dialog).findByRole('button', { name: 'পোস্ট করুন' }));
    await waitFor(() => expect(api.postJournalEntry).toHaveBeenCalledWith('e-2'));
    await waitFor(() => expect(api.listJournalEntries).toHaveBeenCalledTimes(2));
  });

  it('cancels a draft after confirmation', async () => {
    const api = makeApi();
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    render(<JournalTab api={api} />);
    await userEvent.click(await screen.findByText('JE-202611-0002'));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(await within(dialog).findByRole('button', { name: 'এন্ট্রি বাতিল করুন' }));
    await waitFor(() => expect(api.cancelJournalEntry).toHaveBeenCalledWith('e-2'));
    window.confirm.mockRestore();
  });

  it('filters by status and date range', async () => {
    const api = makeApi();
    render(<JournalTab api={api} />);
    await screen.findByText('JE-202611-0001');
    await userEvent.selectOptions(screen.getByLabelText('অবস্থা'), 'draft');
    await waitFor(() => expect(api.listJournalEntries).toHaveBeenLastCalledWith(expect.objectContaining({
      status: 'draft', start_date: expect.any(String), end_date: expect.any(String),
    })));
  });
});

// ── Reports ──────────────────────────────────────────────────────────────────
describe('ledger reports', () => {
  it('trial balance: one row per account, totals, and says the books balance', async () => {
    const api = makeApi();
    render(<TrialBalanceView api={api} />);
    expect(await screen.findByText('মিলেছে')).toBeInTheDocument();
    const totals = screen.getByTestId('tb-totals');
    expect(within(totals).getAllByText(amount(12700))).toHaveLength(2);
    expect(api.getTrialBalance).toHaveBeenCalledWith({ start_date: expect.any(String), end_date: expect.any(String) });
  });

  it('trial balance: warns when the books do not balance', async () => {
    render(<TrialBalanceView api={makeApi({ getTrialBalance: jest.fn().mockResolvedValue(trialBalance({ balanced: false })) })} />);
    expect(await screen.findByText(/মেলেনি/)).toBeInTheDocument();
  });

  it('profit and loss: revenue, cost of goods, gross and net profit', async () => {
    render(<ProfitLossView api={makeApi()} />);
    expect(await screen.findByTestId('pl-gross')).toHaveTextContent(amount(120));
    expect(screen.getByTestId('pl-net')).toHaveTextContent(amount(45));
    expect(screen.getByText(/5100 · সাধারণ খরচ/)).toBeInTheDocument();
  });

  it('balance sheet: assets against liabilities, equity and profit to date', async () => {
    const api = makeApi();
    render(<BalanceSheetView api={api} />);
    expect(await screen.findByTestId('bs-assets')).toHaveTextContent(amount(17445));
    expect(screen.getByTestId('bs-right')).toHaveTextContent(amount(17445));
    expect(screen.getByTestId('bs-profit')).toHaveTextContent(amount(445));
    expect(api.getLedgerBalanceSheet).toHaveBeenCalledWith({ as_of_date: expect.any(String) });
  });

  it('account statement: pick an account, see opening, lines with running balance and closing', async () => {
    const api = makeApi();
    render(<AccountStatementView api={api} />);
    await userEvent.selectOptions(await screen.findByLabelText('অ্যাকাউন্ট'), 'a-1000');
    expect(await screen.findByText('JE-202611-0003')).toBeInTheDocument();
    expect(api.getAccountStatement).toHaveBeenCalledWith('a-1000', { start_date: expect.any(String), end_date: expect.any(String) });
    const row = rowOf('JE-202611-0003');
    expect(within(row).getByText(amount(12625))).toBeInTheDocument();
    expect(screen.getByTestId('st-opening')).toHaveTextContent(amount(12400));
  });

  it('shows the server message when a report cannot load', async () => {
    render(<ProfitLossView api={makeApi({ getLedgerProfitLoss: jest.fn().mockRejectedValue({ response: { data: { message: 'তারিখ অবৈধ' } } }) })} />);
    expect(await screen.findByText('তারিখ অবৈধ')).toBeInTheDocument();
  });
});

describe('AccountingPage', () => {
  it('opens on the chart of accounts and switches to the trial balance', async () => {
    const api = makeApi();
    render(<AccountingPage api={api} />);
    expect(await screen.findByText('নগদ')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'রেওয়ামিল' }));
    expect(await screen.findByText('মিলেছে')).toBeInTheDocument();
  });

  it('"statement" on an account opens that account\'s statement', async () => {
    const api = makeApi();
    render(<AccountingPage api={api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'বিবরণী: 1000' }));
    expect(await screen.findByText('JE-202611-0003')).toBeInTheDocument();
    expect(api.getAccountStatement).toHaveBeenCalledWith('a-1000', expect.any(Object));
    expect(screen.getByRole('tab', { name: 'অ্যাকাউন্ট বিবরণী' })).toHaveAttribute('aria-selected', 'true');
  });
});
