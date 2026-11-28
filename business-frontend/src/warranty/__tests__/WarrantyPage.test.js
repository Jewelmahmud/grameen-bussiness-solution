import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import WarrantyPage from '../../pages/inventory/WarrantyPage';
import { warrantyApi } from '../../services/ErpApiService';

jest.mock('../../services/ErpApiService', () => ({
  warrantyApi: { lookup: jest.fn(), list: jest.fn(), listClaims: jest.fn(), createClaim: jest.fn(), updateClaim: jest.fn() },
}));

const ROW = {
  warranty_uuid: 'w-1', warranty_number: 'WAR-1', product_name: 'স্যামসাং A15', order_number: 'POS-9',
  sale_date: '2026-01-03', warranty_type: 'company', warranty_period: 12, expiry_date: '2027-01-03',
  imei: '352099001761481', status: 'active', valid: true, days_left: 45,
};

beforeEach(() => {
  jest.clearAllMocks();
  warrantyApi.lookup.mockResolvedValue([ROW]);
  warrantyApi.list.mockResolvedValue([{ ...ROW, days_left: 10 }]);
  warrantyApi.listClaims.mockResolvedValue([]);
  warrantyApi.createClaim.mockResolvedValue({ claim_uuid: 'c-1' });
});

it('shows no sample data: lookup on top, claims from the API', async () => {
  render(<WarrantyPage />);
  expect(screen.getByLabelText(/invoice, phone, serial or imei/i)).toBeInTheDocument();
  expect(await screen.findByText(/no claims yet/i)).toBeInTheDocument();
  expect(screen.queryByText('রহিম উদ্দিন')).toBeNull(); // old mock customer
});

it('opens a claim from a lookup result and saves it', async () => {
  render(<WarrantyPage />);
  await userEvent.type(screen.getByLabelText(/invoice, phone, serial or imei/i), '352099001761481{enter}');
  await userEvent.click(await screen.findByRole('button', { name: /open claim/i }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.type(within(dialog).getByLabelText(/problem/i), 'চার্জ হয় না');
  await userEvent.click(within(dialog).getByRole('button', { name: /save claim/i }));
  expect(warrantyApi.createClaim).toHaveBeenCalledWith('w-1', { issue_description: 'চার্জ হয় না', claim_type: 'repair' });
});

it('warranties tab lists units expiring soon', async () => {
  render(<WarrantyPage />);
  await userEvent.click(screen.getByRole('tab', { name: /expiring soon/i }));
  expect(await screen.findByText('Valid · 10 days left')).toBeInTheDocument();
  expect(warrantyApi.list).toHaveBeenCalledWith({ status: 'active', expiring_within_days: 30 });
});
