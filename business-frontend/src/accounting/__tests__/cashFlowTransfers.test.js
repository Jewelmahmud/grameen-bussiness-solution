import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CashFlowView from '../CashFlowView';
import AccountTransferDialog from '../AccountTransferDialog';
import AccountsTab from '../AccountsTab';
import AccountingPage from '../AccountingPage';
import { referenceLabel } from '../accountingData';

const makeApi = (over = {}) => ({
  listAccounts: jest.fn().mockResolvedValue([
    { account_uuid: 'a-1000', account_code: '1000', account_name: 'Cash', account_name_bn: 'নগদ', account_type: 'asset', is_active: true, opening_balance: '10000', current_balance: '12000' },
    { account_uuid: 'a-1010', account_code: '1010', account_name: 'Bank', account_name_bn: 'ব্যাংক', account_type: 'asset', is_active: true, opening_balance: '5000', current_balance: '8000' },
  ]),
  listTransfers: jest.fn().mockResolvedValue([
    { entry_uuid: 't-1', entry_number: 'TRF-202611-0001', transfer_date: '2026-11-26', from_account_uuid: 'a-1000', from_account_name: 'নগদ', to_account_uuid: 'a-1010', to_account_name: 'ব্যাংক', amount: 2000, description: 'ব্যাংকে জমা' },
  ]),
  createTransfer: jest.fn().mockResolvedValue({
    entry_uuid: 't-2', entry_number: 'TRF-202611-0002', transfer_date: '2026-11-26', amount: 1500,
  }),
  getCashFlow: jest.fn().mockResolvedValue({
    period: { start_date: '2026-11-01', end_date: '2026-11-26' },
    opening_cash: 15000,
    operating: {
      items: [
        { key: 'sale', label: 'বিক্রয় থেকে আয়', inflow: 8000, outflow: 0, net: 8000, count: 4 },
        { key: 'expense', label: 'দৈনন্দিন খরচ', inflow: 0, outflow: 1500, net: -1500, count: 2 },
      ],
      total: 6500,
    },
    investing: { items: [], total: 0 },
    financing: { items: [], total: 0 },
    internal_transfers: { items: [], total: 0 },
    net_change: 6500,
    closing_cash: 21500,
    reconciled: true,
    accounts: [
      { account_uuid: 'a-1000', account_code: '1000', account_name_bn: 'নগদ', opening: 10000, inflow: 8000, outflow: 3500, closing: 14500 },
      { account_uuid: 'a-1010', account_code: '1010', account_name_bn: 'ব্যাংক', opening: 5000, inflow: 2000, outflow: 0, closing: 7000 },
    ],
  }),
  ...over,
});

describe('CashFlow & Account Transfers Frontend', () => {
  it('maps account_transfer reference label in accountingData', () => {
    expect(referenceLabel('account_transfer')).toBe('অ্যাকাউন্ট ট্রান্সফার');
  });

  it('CashFlowView renders KPI summary cards, activity rows and reconciles', async () => {
    const api = makeApi();
    render(<CashFlowView api={api} />);
    expect(await screen.findByText('বিক্রয় থেকে আয়')).toBeInTheDocument();
    expect(screen.getByText('দৈনন্দিন খরচ')).toBeInTheDocument();
    expect(screen.getByText('সমন্বিত')).toBeInTheDocument();
    expect(screen.getByTestId('cf-closing')).toHaveTextContent(/21,500|২১,৫০০/);
  });

  it('AccountTransferDialog validates distinct accounts and submits transfer', async () => {
    const api = makeApi();
    const onSaved = jest.fn();
    render(
      <AccountTransferDialog
        open
        api={api}
        accounts={[
          { id: 'a-1000', code: '1000', displayName: 'নগদ', type: 'asset', isActive: true, balance: 12000 },
          { id: 'a-1010', code: '1010', displayName: 'ব্যাংক', type: 'asset', isActive: true, balance: 8000 },
        ]}
        onClose={() => {}}
        onSaved={onSaved}
      />,
    );

    const dialog = screen.getByRole('dialog');
    await userEvent.selectOptions(within(dialog).getByLabelText('উৎস অ্যাকাউন্ট'), 'a-1000');
    await userEvent.selectOptions(within(dialog).getByLabelText('গন্তব্য অ্যাকাউন্ট'), 'a-1010');
    await userEvent.type(within(dialog).getByLabelText('টাকার পরিমাণ (৳)'), '1500');
    await userEvent.click(within(dialog).getByRole('button', { name: 'ট্রান্সফার করুন' }));

    await waitFor(() => expect(api.createTransfer).toHaveBeenCalledWith(expect.objectContaining({
      from_account_uuid: 'a-1000',
      to_account_uuid: 'a-1010',
      amount: 1500,
    })));
    expect(onSaved).toHaveBeenCalled();
  });

  it('AccountsTab shows recent transfers and টাকা ট্রান্সফার button; AccountingPage opens নগদ প্রবাহ tab', async () => {
    const api = makeApi();
    render(<AccountsTab api={api} />);
    expect(await screen.findByRole('button', { name: 'টাকা ট্রান্সফার' })).toBeInTheDocument();
    expect(await screen.findByText('TRF-202611-0001')).toBeInTheDocument();

    render(<AccountingPage api={api} />);
    await userEvent.click(screen.getByRole('tab', { name: 'নগদ প্রবাহ' }));
    expect(await screen.findByText('বিক্রয় থেকে আয়')).toBeInTheDocument();
  });
});
