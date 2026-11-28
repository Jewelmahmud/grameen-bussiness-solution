import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import SupplierPayablesTab from '../SupplierPayablesTab';
import { purchasingApi } from '../../services/ErpApiService';

const BALANCES = {
  as_of_date: '2026-11-26',
  items: [
    {
      supplier_uuid: 's-1',
      name: 'আলী ট্রেডার্স',
      phone: '01811000222',
      total: 3500,
      current: 2000,
      days_31_60: 0,
      days_61_90: 1500,
      over_90: 0,
      oldest_unpaid_date: '2026-09-15',
    },
  ],
  totals: {
    count: 1,
    total: 3500,
    current: 2000,
    days_31_60: 0,
    days_61_90: 1500,
    over_90: 0,
  },
};

const STATEMENT = {
  supplier: { supplier_uuid: 's-1', name: 'আলী ট্রেডার্স', phone: '01811000222', opening_balance: 500 },
  start: '2026-11-01',
  end: '2026-11-26',
  opening: 500,
  lines: [
    { date: '2026-11-05', kind: 'purchase_order', ref: 'PO-202611-0001', charge: 3000, credit: 0, balance: 3500 },
  ],
  totals: { charges: 3000, credits: 0 },
  closing: 3500,
};

describe('SupplierPayablesTab & SupplierStatementDialog', () => {
  test('default purchasingApi exposes getSupplierBalances and getSupplierStatement', () => {
    expect(typeof purchasingApi.getSupplierBalances).toBe('function');
    expect(typeof purchasingApi.getSupplierStatement).toBe('function');
  });

  test('renders supplier ageing rows and opens statement dialog on বিবরণী click', async () => {
    const api = {
      getSupplierBalances: jest.fn().mockResolvedValue(BALANCES),
      getSupplierStatement: jest.fn().mockResolvedValue(STATEMENT),
    };

    render(<SupplierPayablesTab api={api} />);

    expect(await screen.findByText('আলী ট্রেডার্স')).toBeInTheDocument();
    expect(screen.getByTestId('payable-total')).toHaveTextContent(/৩,৫০০|3,500/);

    fireEvent.click(screen.getByRole('button', { name: 'বিবরণী: আলী ট্রেডার্স' }));
    expect(await screen.findByText('PO-202611-0001')).toBeInTheDocument();
    expect(screen.getByTestId('supplier-statement-closing')).toHaveTextContent(/৩,৫০০|3,500/);
  });
});
