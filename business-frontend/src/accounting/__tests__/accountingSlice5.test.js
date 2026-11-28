import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import JournalTab from '../JournalTab';
import ExpenseDialog from '../../finance/ExpenseDialog';
import { normalizeEntry, referenceLabel } from '../accountingData';
import { buildExpensePayload } from '../../finance/financeData';

describe('Accounting Slice 5 frontend helpers', () => {
  it('maps reversal and customer_collection references + isReversed flag', () => {
    expect(referenceLabel('reversal')).toBe('রিভার্সাল');
    expect(referenceLabel('customer_collection')).toBe('বাকি আদায়');
    expect(normalizeEntry({ entry_uuid: 'e-1', is_reversed: true }).isReversed).toBe(true);
  });

  it('includes account_uuid in buildExpensePayload only when picked', () => {
    expect(buildExpensePayload({ amount: 500, date: '2026-11-26', method: 'cash', accountId: 'acc-5100' }))
      .toEqual({ amount: 500, expense_date: '2026-11-26', method: 'cash', account_uuid: 'acc-5100' });
  });
});

describe('JournalTab entry reversal', () => {
  const postedEntry = {
    entry_uuid: 'je-1',
    entry_number: 'JE-202611-0001',
    entry_date: '2026-11-20',
    description: 'বিক্রয় POS-1',
    reference_type: 'sale',
    total_debit: 500,
    total_credit: 500,
    status: 'posted',
    is_reversed: false,
    lines: [
      { account_uuid: 'a-1', account_code: '1000', account_name: 'নগদ', debit_amount: 500, credit_amount: 0 },
      { account_uuid: 'a-2', account_code: '4000', account_name: 'বিক্রয়', debit_amount: 0, credit_amount: 500 },
    ],
  };

  it('shows রিভার্স এন্ট্রি করুন for posted unreversed entries and calls reverseJournalEntry', async () => {
    const api = {
      listJournalEntries: jest.fn().mockResolvedValue([postedEntry]),
      getJournalEntry: jest.fn().mockResolvedValue(postedEntry),
      reverseJournalEntry: jest.fn().mockResolvedValue({ entry_uuid: 'je-2', status: 'posted' }),
      listAccounts: jest.fn().mockResolvedValue([]),
    };

    render(<JournalTab api={api} />);
    await userEvent.click(await screen.findByText('JE-202611-0001'));

    expect(await screen.findByRole('button', { name: 'রিভার্স এন্ট্রি করুন' })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('রিভার্সের কারণ'), 'ভুল এন্ট্রি');
    await userEvent.click(screen.getByRole('button', { name: 'রিভার্স এন্ট্রি করুন' }));

    await waitFor(() => expect(api.reverseJournalEntry).toHaveBeenCalledWith(
      'je-1',
      expect.objectContaining({ reason: 'ভুল এন্ট্রি' }),
    ));
  });

  it('shows রিভার্স হয়েছে chip and hides reverse action when entry is already reversed', async () => {
    const already = { ...postedEntry, is_reversed: true };
    const api = {
      listJournalEntries: jest.fn().mockResolvedValue([already]),
      getJournalEntry: jest.fn().mockResolvedValue(already),
      listAccounts: jest.fn().mockResolvedValue([]),
    };

    render(<JournalTab api={api} />);
    expect(await screen.findByText('রিভার্স হয়েছে')).toBeInTheDocument();
    await userEvent.click(screen.getByText('JE-202611-0001'));
    await screen.findByText('নগদ', { exact: false });
    expect(screen.queryByRole('button', { name: 'রিভার্স এন্ট্রি করুন' })).not.toBeInTheDocument();
  });
});

describe('ExpenseDialog per-category expense account selection', () => {
  it('loads expense accounts and sends chosen account_uuid on create', async () => {
    const api = {
      listAccounts: jest.fn().mockResolvedValue([
        { account_uuid: 'acc-rent', account_code: '5110', account_name: 'Rent Expense', account_name_bn: 'ভাড়া খরচ', account_type: 'expense', is_active: true },
        { account_uuid: 'acc-cash', account_code: '1000', account_name: 'Cash', account_type: 'asset', is_active: true },
      ]),
      createExpense: jest.fn().mockResolvedValue({ expense_uuid: 'exp-1' }),
    };

    render(<ExpenseDialog open categories={[]} api={api} onClose={() => {}} onSaved={() => {}} />);

    const acctSelect = await screen.findByLabelText('খরচের হিসাব অ্যাকাউন্ট');
    await userEvent.selectOptions(acctSelect, 'acc-rent');
    await userEvent.type(screen.getByLabelText('পরিমাণ'), '1200');
    await userEvent.click(screen.getByRole('button', { name: 'খরচ যোগ করুন' }));

    await waitFor(() => expect(api.createExpense).toHaveBeenCalledWith(expect.objectContaining({
      amount: 1200,
      account_uuid: 'acc-rent',
    })));
  });

  it('hides expense account selector gracefully if listAccounts fails', async () => {
    const api = {
      listAccounts: jest.fn().mockRejectedValue(new Error('403')),
      createExpense: jest.fn().mockResolvedValue({}),
    };
    render(<ExpenseDialog open categories={[]} api={api} onClose={() => {}} onSaved={() => {}} />);
    await waitFor(() => expect(api.listAccounts).toHaveBeenCalled());
    expect(screen.queryByLabelText('খরচের হিসাব অ্যাকাউন্ট')).not.toBeInTheDocument();
  });
});
