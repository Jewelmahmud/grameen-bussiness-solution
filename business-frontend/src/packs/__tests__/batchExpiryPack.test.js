import React from 'react';
import { render, screen, waitFor, waitForElementToBeRemoved, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import BatchExpiryPage from '../BatchExpiryPage';
import { PACK_SCREENS } from '../lazyPackScreens';
import { FEATURE_TO_MODULE } from '../../config/planFeatures';

jest.setTimeout(15000);

const makeApi = (over = {}) => ({
  listBatches: jest.fn().mockResolvedValue({
    today: '2026-11-26',
    soon_days: 30,
    summary: {
      total_batches: 2,
      expired_count: 1,
      expiring_soon_count: 1,
      ok_count: 0,
      expired_value: 500,
      expiring_soon_value: 1200,
      total_value: 1700,
    },
    items: [
      {
        batch_id: 'b-1',
        product_uuid: 'p-1',
        product_name: 'নাপা সিরাপ',
        sku: 'SYR-1',
        batch_number: 'EXP-2026-01',
        manufacture_date: '2025-05-01',
        expiry_date: '2026-10-01',
        quantity: 10,
        warehouse_name: 'প্রধান ফার্মেসি',
        stock_value: 500,
        status: 'expired',
        days_remaining: -56,
      },
      {
        batch_id: 'b-2',
        product_uuid: 'p-2',
        product_name: 'সেকলো ২০',
        sku: 'SEC-20',
        batch_number: 'SOON-02',
        manufacture_date: '2026-01-01',
        expiry_date: '2026-12-10',
        quantity: 20,
        warehouse_name: 'প্রধান ফার্মেসি',
        stock_value: 1200,
        status: 'expiring_soon',
        days_remaining: 14,
      },
    ],
  }),
  addBatch: jest.fn().mockResolvedValue({ batch_id: 'b-3', batch_number: 'NEW-03' }),
  writeOffBatch: jest.fn().mockResolvedValue({ written_off_quantity: 10, write_off_value: 500 }),
  listProducts: jest.fn().mockResolvedValue([{ product_uuid: 'p-1', name: 'নাপা সিরাপ', sku: 'SYR-1' }]),
  listWarehouses: jest.fn().mockResolvedValue([{ warehouse_uuid: 'w-1', name: 'প্রধান ফার্মেসি' }]),
  ...over,
});

describe('batch_serial_expiry Pack Frontend', () => {
  it('registers BatchExpiryPage in PACK_SCREENS.batch_serial_expiry and maps batch_expiry to inventory module', () => {
    expect(PACK_SCREENS.batch_serial_expiry?.BatchExpiryPage).toBeTruthy();
    expect(FEATURE_TO_MODULE.batch_expiry).toBe('inventory');
  });

  it('offers every product, reading the catalog in pages it accepts', async () => {
    const first = Array.from({ length: 100 }, (_, i) => ({ product_uuid: `p-${i}`, name: `পণ্য ${i}` }));
    const listProducts = jest.fn(async ({ page }) => (page === 1 ? first : [{ product_uuid: 'p-last', name: 'শেষ পণ্য' }]));
    const api = makeApi({ listProducts });
    render(<BatchExpiryPage api={api} catalog={api} inventory={api} />);
    await screen.findByText('EXP-2026-01');

    await userEvent.click(screen.getByRole('button', { name: 'নতুন ব্যাচ যোগ করুন' }));
    const dialog = await screen.findByRole('dialog');

    expect(await within(dialog).findByRole('option', { name: /শেষ পণ্য/ })).toBeInTheDocument();
    expect(listProducts.mock.calls.every(([params]) => params.limit <= 100)).toBe(true);
  });

  it('BatchExpiryPage renders summary cards, FEFO rows, adds a batch and writes off expired stock', async () => {
    const api = makeApi();
    render(<BatchExpiryPage api={api} catalog={api} inventory={api} />);

    expect(await screen.findByText('EXP-2026-01')).toBeInTheDocument();
    expect(screen.getByText('SOON-02')).toBeInTheDocument();
    expect(screen.getByText('মেয়াদোত্তীর্ণ · ৫৬ দিন আগে')).toBeInTheDocument();

    // Add a batch
    await userEvent.click(screen.getByRole('button', { name: 'নতুন ব্যাচ যোগ করুন' }));
    const addDialog = await screen.findByRole('dialog');
    await userEvent.selectOptions(within(addDialog).getByLabelText('পণ্য'), 'p-1');
    await userEvent.type(within(addDialog).getByLabelText('ব্যাচ নম্বর'), 'LOT-777');
    await userEvent.type(within(addDialog).getByLabelText('মেয়াদ শেষের তারিখ'), '2027-08-01');
    await userEvent.type(within(addDialog).getByLabelText('পরিমাণ'), '25');
    await userEvent.click(within(addDialog).getByRole('button', { name: 'ব্যাচ সংরক্ষণ করুন' }));

    await waitFor(() => expect(api.addBatch).toHaveBeenCalledWith(expect.objectContaining({
      product_uuid: 'p-1',
      batch_number: 'LOT-777',
      expiry_date: '2027-08-01',
      quantity: 25,
    })));
    await waitForElementToBeRemoved(() => screen.queryByRole('dialog'));

    // Write off expired batch
    await userEvent.click(await screen.findByRole('button', { name: 'বাতিল করুন: EXP-2026-01' }));
    const woDialog = await screen.findByRole('dialog');
    await userEvent.click(within(woDialog).getByRole('button', { name: 'নিশ্চিত বাতিল করুন' }));
    await waitFor(() => expect(api.writeOffBatch).toHaveBeenCalledWith('p-1', 'b-1', expect.any(Object)));
  });
});
