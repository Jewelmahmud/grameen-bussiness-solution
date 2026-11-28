import React from 'react';
import { render, screen } from '@testing-library/react';
import TdsTab from '../TdsTab';
import { reportApi, salesApi } from '../../services/ErpApiService';

describe('TdsTab & Sales Docs API', () => {
  test('default reportApi and salesApi export TDS, proforma, and partial delivery methods', () => {
    expect(typeof reportApi.listTds).toBe('function');
    expect(typeof reportApi.createTds).toBe('function');
    expect(typeof reportApi.markTdsDeposited).toBe('function');
    expect(typeof salesApi.listProformas).toBe('function');
    expect(typeof salesApi.createProforma).toBe('function');
    expect(typeof salesApi.listDeliveries).toBe('function');
    expect(typeof salesApi.createPartialDelivery).toBe('function');
  });

  test('renders TDS register entries from API', async () => {
    const api = {
      listTds: jest.fn().mockResolvedValue({
        summary: { total_tds: 1500, deposited: 0, pending: 1500 },
        items: [{
          tds_uuid: 't1', certificate_number: 'TDS-202611-0001', deduction_date: '2026-11-28',
          section_code: 'SEC_52', party_name: 'Delta Supplies', base_amount: 50000, tds_rate: 3, tds_amount: 1500, status: 'deducted',
        }],
      }),
      createTds: jest.fn(),
      markTdsDeposited: jest.fn(),
    };
    render(<TdsTab api={api} />);
    expect(await screen.findByText('TDS-202611-0001')).toBeInTheDocument();
    expect(screen.getByText('Delta Supplies')).toBeInTheDocument();
  });
});
