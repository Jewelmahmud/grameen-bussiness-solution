import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  normalizeExpense, normalizeCashBook, buildExpensePayload, methodLabel, kindLabel, monthRange,
} from '../financeData';
import ExpenseDialog from '../ExpenseDialog';
import ExpensesPage from '../ExpensesPage';
import { financeApi } from '../../services/ErpApiService';

const expenseRow = (over = {}) => ({
  expense_uuid: 'e-1', expense_number: 'EXP-202611-0001', expense_date: '2026-11-20', amount: '125.50',
  category_uuid: 'c-1', category_name: 'ভাড়া', payment_method_name: 'নগদ', description: 'দোকান ভাড়া', ...over,
});

const bookRow = (over = {}) => ({ date: '2026-11-20', method: 'cash', kind: 'sale', ref: 'ORD-1', description: 'বিক্রয়', in: 1000, out: 0, balance: 1000, ...over });
const book = (over = {}) => ({
  start: '2026-11-01', end: '2026-11-20', method: null,
  totals: { opening: 0, in: 1000, out: 300, closing: 700 },
  byMethod: { cash: { opening: 0, in: 1000, out: 300, closing: 700 } },
  rows: [bookRow(), bookRow({ kind: 'expense', ref: 'EXP-1', description: 'ভাড়া', in: 0, out: 300, balance: 700 })],
  ...over,
});

describe('finance data', () => {
  it('maps an expense row', () => {
    expect(normalizeExpense(expenseRow())).toEqual({
      id: 'e-1', number: 'EXP-202611-0001', date: '2026-11-20', amount: 125.5,
      categoryId: 'c-1', categoryName: 'ভাড়া', method: 'cash', methodName: 'নগদ', description: 'দোকান ভাড়া',
    });
  });

  it('keeps a date-only value and trims a timestamp', () => {
    expect(normalizeExpense(expenseRow({ expense_date: '2026-11-20T00:00:00.000Z' })).date).toBe('2026-11-20');
  });

  it('builds the request: only filled optional fields, amount as a number', () => {
    expect(buildExpensePayload({ amount: '250', date: '2026-11-20', method: 'cash', categoryId: '', description: ' ' }))
      .toEqual({ amount: 250, expense_date: '2026-11-20', method: 'cash' });
    expect(buildExpensePayload({ amount: 80, date: '2026-11-19', method: 'mobile_banking', categoryId: 'c-1', description: ' বিদ্যুৎ ' }))
      .toEqual({ amount: 80, expense_date: '2026-11-19', method: 'mobile_banking', category_uuid: 'c-1', description: 'বিদ্যুৎ' });
  });

  it('labels methods and entry kinds in Bangla', () => {
    expect(methodLabel('mobile_banking')).toBe('মোবাইল ব্যাংকিং');
    expect(kindLabel('expense')).toBe('খরচ');
    expect(kindLabel('supplier_payment')).toBe('সরবরাহকারীকে পেমেন্ট');
    expect(kindLabel('weird')).toBe('weird');
  });

  it('normalizes the cash book totals and rows', () => {
    const out = normalizeCashBook(book());
    expect(out.totals).toEqual({ opening: 0, in: 1000, out: 300, closing: 700 });
    expect(out.methods).toEqual([{ method: 'cash', label: 'নগদ', opening: 0, in: 1000, out: 300, closing: 700 }]);
    expect(out.rows[1]).toMatchObject({ kind: 'expense', ref: 'EXP-1', out: 300, balance: 700 });
  });

  it('the default range is the first of the month to today', () => {
    expect(monthRange(new Date('2026-11-20T10:00:00Z'))).toEqual({ start: '2026-11-01', end: '2026-11-20' });
  });

  it('"today" is the day in Bangladesh (UTC+6), not UTC', () => {
    // 19:00 UTC on 20 Nov = 01:00 on 21 Nov in Dhaka
    expect(monthRange(new Date('2026-11-20T19:00:00Z'))).toEqual({ start: '2026-11-01', end: '2026-11-21' });
    // 20:00 UTC on 30 Nov = 1 Dec in Dhaka: a new month
    expect(monthRange(new Date('2026-11-30T20:00:00Z'))).toEqual({ start: '2026-12-01', end: '2026-12-01' });
  });
});

describe('ExpenseDialog', () => {
  const categories = [{ category_uuid: 'c-1', name: 'ভাড়া' }];
  const make = () => ({ createExpense: jest.fn().mockResolvedValue({ expense_uuid: 'e-9' }) });

  it('saves with the chosen method, date, category and note', async () => {
    const api = make();
    const onSaved = jest.fn();
    render(<ExpenseDialog open categories={categories} api={api} onClose={() => {}} onSaved={onSaved} />);
    await userEvent.type(await screen.findByLabelText('পরিমাণ'), '300');
    await userEvent.selectOptions(screen.getByLabelText('পদ্ধতি'), 'mobile_banking');
    await userEvent.selectOptions(screen.getByLabelText('ক্যাটাগরি'), 'c-1');
    await userEvent.type(screen.getByLabelText('বিবরণ'), 'দোকান ভাড়া');
    await userEvent.click(screen.getByRole('button', { name: 'খরচ যোগ করুন' }));
    await waitFor(() => expect(api.createExpense).toHaveBeenCalledWith(expect.objectContaining({
      amount: 300, method: 'mobile_banking', category_uuid: 'c-1', description: 'দোকান ভাড়া',
    })));
    expect(onSaved).toHaveBeenCalled();
  });

  it('cannot save without an amount', async () => {
    render(<ExpenseDialog open categories={categories} api={make()} onClose={() => {}} onSaved={() => {}} />);
    expect(await screen.findByRole('button', { name: 'খরচ যোগ করুন' })).toBeDisabled();
  });

  it('shows the server message when the expense is refused', async () => {
    const api = make();
    api.createExpense.mockRejectedValue({ response: { data: { message: 'ক্যাটাগরি পাওয়া যায়নি' } } });
    render(<ExpenseDialog open categories={categories} api={api} onClose={() => {}} onSaved={() => {}} />);
    await userEvent.type(await screen.findByLabelText('পরিমাণ'), '5');
    await userEvent.click(screen.getByRole('button', { name: 'খরচ যোগ করুন' }));
    expect(await screen.findByText('ক্যাটাগরি পাওয়া যায়নি')).toBeInTheDocument();
  });
});

describe('ExpenseDialog: new category', () => {
  const make = () => ({
    createExpense: jest.fn().mockResolvedValue({}),
    createExpenseCategory: jest.fn().mockResolvedValue({ category_uuid: 'c-9', name: 'বিদ্যুৎ' }),
  });

  it('creates a category from the dialog and selects it for this expense', async () => {
    const api = make();
    const onCategoryCreated = jest.fn();
    render(<ExpenseDialog open categories={[]} api={api} onClose={() => {}} onSaved={() => {}} onCategoryCreated={onCategoryCreated} />);
    await userEvent.click(await screen.findByRole('button', { name: 'নতুন ক্যাটাগরি' }));
    await userEvent.type(screen.getByLabelText('ক্যাটাগরির নাম'), ' বিদ্যুৎ ');
    await userEvent.click(screen.getByRole('button', { name: 'ক্যাটাগরি যোগ করুন' }));

    await waitFor(() => expect(api.createExpenseCategory).toHaveBeenCalledWith({ name: 'বিদ্যুৎ' }));
    expect(onCategoryCreated).toHaveBeenCalledWith({ category_uuid: 'c-9', name: 'বিদ্যুৎ' });
    expect(await screen.findByLabelText('ক্যাটাগরি')).toHaveValue('c-9');

    await userEvent.type(screen.getByLabelText('পরিমাণ'), '90');
    await userEvent.click(screen.getByRole('button', { name: 'খরচ যোগ করুন' }));
    await waitFor(() => expect(api.createExpense).toHaveBeenCalledWith(expect.objectContaining({ category_uuid: 'c-9', amount: 90 })));
  });

  it('cannot add a category without a name', async () => {
    render(<ExpenseDialog open categories={[]} api={make()} onClose={() => {}} onSaved={() => {}} />);
    await userEvent.click(await screen.findByRole('button', { name: 'নতুন ক্যাটাগরি' }));
    expect(screen.getByRole('button', { name: 'ক্যাটাগরি যোগ করুন' })).toBeDisabled();
  });

  it('shows the server message when the category is refused', async () => {
    const api = make();
    api.createExpenseCategory.mockRejectedValue({ response: { data: { message: 'এই নামে ক্যাটাগরি আছে' } } });
    render(<ExpenseDialog open categories={[]} api={api} onClose={() => {}} onSaved={() => {}} />);
    await userEvent.click(await screen.findByRole('button', { name: 'নতুন ক্যাটাগরি' }));
    await userEvent.type(screen.getByLabelText('ক্যাটাগরির নাম'), 'ভাড়া');
    await userEvent.click(screen.getByRole('button', { name: 'ক্যাটাগরি যোগ করুন' }));
    expect(await screen.findByText('এই নামে ক্যাটাগরি আছে')).toBeInTheDocument();
  });
});

describe('ExpensesPage', () => {
  const make = () => ({
    listExpenses: jest.fn().mockResolvedValue([expenseRow()]),
    listExpenseCategories: jest.fn().mockResolvedValue([{ category_uuid: 'c-1', name: 'ভাড়া' }]),
    getCashBook: jest.fn().mockResolvedValue(book()),
    createExpense: jest.fn().mockResolvedValue({}),
    updateExpense: jest.fn().mockResolvedValue({}),
    deleteExpense: jest.fn().mockResolvedValue({}),
  });

  it('lists expenses with the month total', async () => {
    render(<ExpensesPage api={make()} />);
    expect(await screen.findByText('EXP-202611-0001')).toBeInTheDocument();
    expect(screen.getByText('দোকান ভাড়া')).toBeInTheDocument();
    expect(screen.getByTestId('expense-total')).toHaveTextContent(/125|১২৫/);
  });

  it('shows the empty state', async () => {
    const api = make();
    api.listExpenses.mockResolvedValue([]);
    render(<ExpensesPage api={api} />);
    expect(await screen.findByText('এই সময়ে কোনো খরচ নেই')).toBeInTheDocument();
  });

  it('shows the cash book tab: totals, per-method balances and every entry', async () => {
    const api = make();
    render(<ExpensesPage api={api} />);
    await userEvent.click(await screen.findByRole('tab', { name: 'ক্যাশ বুক' }));
    expect(await screen.findByText('ORD-1')).toBeInTheDocument();
    const totals = screen.getByTestId('cashbook-totals');
    expect(within(totals).getByText(/১,০০০|1,000/)).toBeInTheDocument();
    expect(within(totals).getByText(/৭০০|700/)).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'খরচ' })).toBeInTheDocument();
    expect(api.getCashBook).toHaveBeenCalledWith(expect.objectContaining({ start_date: expect.any(String), end_date: expect.any(String) }));
  });

  it('shows the server message when the book cannot load', async () => {
    const api = make();
    api.getCashBook.mockRejectedValue({ response: { data: { message: 'তারিখ অবৈধ' } } });
    render(<ExpensesPage api={api} />);
    await userEvent.click(await screen.findByRole('tab', { name: 'ক্যাশ বুক' }));
    expect(await screen.findByText('তারিখ অবৈধ')).toBeInTheDocument();
  });

  it('deleting an expense asks the server and reloads', async () => {
    const api = make();
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    render(<ExpensesPage api={api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'মুছুন' }));
    await waitFor(() => expect(api.deleteExpense).toHaveBeenCalledWith('e-1'));
    await waitFor(() => expect(api.listExpenses).toHaveBeenCalledTimes(2));
    window.confirm.mockRestore();
  });

  it('editing an expense pre-fills the dialog, calls updateExpense and reloads', async () => {
    const api = make();
    render(<ExpensesPage api={api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'সম্পাদনা' }));
    expect(await screen.findByText('খরচ সম্পাদনা')).toBeInTheDocument();
    const amountField = screen.getByLabelText('পরিমাণ');
    expect(amountField).toHaveValue(125.5);
    await userEvent.clear(amountField);
    await userEvent.type(amountField, '200');
    await userEvent.click(screen.getByRole('button', { name: 'সংরক্ষণ করুন' }));
    await waitFor(() => expect(api.updateExpense).toHaveBeenCalledWith(
      'e-1',
      expect.objectContaining({ amount: 200, description: 'দোকান ভাড়া' }),
    ));
    await waitFor(() => expect(api.listExpenses).toHaveBeenCalledTimes(2));
  });

  it('exports expenses on tab 0 and cash book rows on tab 1', async () => {
    const api = make();
    const onExport = jest.fn();
    render(<ExpensesPage api={api} onExport={onExport} />);
    await screen.findByText('EXP-202611-0001');
    await userEvent.click(screen.getByRole('button', { name: /এক্সপোর্ট/i }));
    expect(onExport).toHaveBeenCalledWith(expect.objectContaining({ filename: 'expenses', rows: expect.any(Array) }));

    await userEvent.click(screen.getByRole('tab', { name: 'ক্যাশ বুক' }));
    await screen.findByText('ORD-1');
    await userEvent.click(screen.getByRole('button', { name: /এক্সপোর্ট/i }));
    expect(onExport).toHaveBeenCalledWith(expect.objectContaining({ filename: 'cash-book', rows: expect.any(Array) }));
  });
});

describe('real client has what the page calls', () => {
  it.each(['listExpenses', 'createExpense', 'updateExpense', 'deleteExpense', 'listExpenseCategories', 'createExpenseCategory', 'getCashBook'])('%s', (fn) => {
    expect(typeof financeApi[fn]).toBe('function');
  });
});
