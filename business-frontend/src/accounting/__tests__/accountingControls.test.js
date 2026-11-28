import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import AccountingControlsTab from '../AccountingControlsTab';
import { financeApi } from '../../services/ErpApiService';

describe('AccountingControlsTab', () => {
  test('default financeApi exports all accounting control methods', () => {
    expect(typeof financeApi.listFiscalPeriods).toBe('function');
    expect(typeof financeApi.createFiscalPeriod).toBe('function');
    expect(typeof financeApi.closeFiscalPeriod).toBe('function');
    expect(typeof financeApi.listBankAccounts).toBe('function');
    expect(typeof financeApi.createBankAccount).toBe('function');
    expect(typeof financeApi.getBankBook).toBe('function');
    expect(typeof financeApi.reconcileBankAccount).toBe('function');
    expect(typeof financeApi.listCheques).toBe('function');
    expect(typeof financeApi.createCheque).toBe('function');
    expect(typeof financeApi.updateChequeStatus).toBe('function');
    expect(typeof financeApi.listPettyCash).toBe('function');
    expect(typeof financeApi.createPettyCashVoucher).toBe('function');
  });

  test('renders fiscal periods, cheques, and petty cash tabs from API', async () => {
    const api = {
      listFiscalPeriods: jest.fn().mockResolvedValue([
        { period_uuid: 'p1', name: 'FY 2025-26', period_type: 'year', start_date: '2025-07-01', end_date: '2026-06-30', status: 'open', net_income: 0 },
      ]),
      createFiscalPeriod: jest.fn().mockResolvedValue({}),
      closeFiscalPeriod: jest.fn().mockResolvedValue({ status: 'closed' }),
      listBankAccounts: jest.fn().mockResolvedValue([]),
      createBankAccount: jest.fn().mockResolvedValue({}),
      getBankBook: jest.fn().mockResolvedValue({ closingBalance: 0, entries: [] }),
      reconcileBankAccount: jest.fn().mockResolvedValue({}),
      listCheques: jest.fn().mockResolvedValue([
        { cheque_uuid: 'c1', cheque_number: 'CHQ-100', direction: 'received', bank_name: 'DBBL', party_name: 'Karim', maturity_date: '2026-12-10', amount: 5000, status: 'pending' },
      ]),
      createCheque: jest.fn().mockResolvedValue({}),
      updateChequeStatus: jest.fn().mockResolvedValue({ status: 'cleared' }),
      listPettyCash: jest.fn().mockResolvedValue({
        balance: 1500,
        vouchers: [{ voucher_uuid: 'v1', voucher_number: 'PCV-202611-0001', voucher_date: '2026-11-28', voucher_type: 'replenish', amount: 1500, purpose: 'Initial fund' }],
      }),
      createPettyCashVoucher: jest.fn().mockResolvedValue({}),
    };

    render(<AccountingControlsTab api={api} />);
    expect(await screen.findByText('FY 2025-26')).toBeInTheDocument();

    fireEvent.click(screen.getByText('চেক ও PDC রেজিস্টার'));
    expect(await screen.findByText('CHQ-100')).toBeInTheDocument();

    fireEvent.click(screen.getByText('পেটি ক্যাশ (Petty Cash)'));
    expect(await screen.findByText('PCV-202611-0001')).toBeInTheDocument();
  });
});
