import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import StockTransfersTab from '../StockTransfersTab';
import StockCountTab from '../StockCountTab';
import InventoryReportsTab from '../InventoryReportsTab';

const makeApi = (over = {}) => ({
  listWarehouses: jest.fn().mockResolvedValue([
    { warehouse_uuid: 'w-1', name: 'প্রধান গুদাম', is_active: true },
    { warehouse_uuid: 'w-2', name: 'ধানমন্ডি শপ', is_active: true },
  ]),
  listStock: jest.fn().mockResolvedValue([
    { product_uuid: 'p-1', warehouse_uuid: 'w-1', product_name: 'মিনিকেট চাল', sku: 'RICE-1', available_quantity: 20, quantity: 20, alert_quantity: 5, cost_price: 60 },
    { product_uuid: 'p-2', warehouse_uuid: 'w-1', product_name: 'সয়াবিন তেল', sku: 'OIL-1', available_quantity: 2, quantity: 2, alert_quantity: 10, cost_price: 160 },
  ]),
  listTransfers: jest.fn().mockResolvedValue([
    { transfer_uuid: 'trf-1', transfer_number: 'TRF-202611-0001', transfer_date: '2026-11-26', from_warehouse_name: 'প্রধান গুদাম', to_warehouse_name: 'ধানমন্ডি শপ', item_count: 1, total_quantity: 5, notes: 'দোকানে পাঠানো' },
  ]),
  createTransfer: jest.fn().mockResolvedValue({ transfer_uuid: 'trf-2', transfer_number: 'TRF-202611-0002' }),
  listAdjustments: jest.fn().mockResolvedValue([
    { adjustment_uuid: 'adj-1', adjustment_date: '2026-11-26', warehouse_name: 'প্রধান গুদাম', adjustment_type: 'manual', reason: 'মাসিক গণনা', total_items: 1, status: 'pending' },
  ]),
  createAdjustment: jest.fn().mockResolvedValue({ adjustment_uuid: 'adj-2' }),
  applyAdjustment: jest.fn().mockResolvedValue({ adjustment_uuid: 'adj-1', approved_by_uuid: 'u-1' }),
  listLowStockAlerts: jest.fn().mockResolvedValue([
    { product_uuid: 'p-2', product_name: 'সয়াবিন তেল', sku: 'OIL-1', warehouse_name: 'প্রধান গুদাম', available_quantity: 2, alert_quantity: 10, shortfall: 8, estimated_restock_cost: 1280, severity: 'low_stock' },
  ]),
  getDeadStockReport: jest.fn().mockResolvedValue([
    { product_uuid: 'p-3', product_name: 'পুরোনো মশলা', sku: 'SP-9', warehouse_name: 'প্রধান গুদাম', quantity: 10, cost_price: 40, last_sold_at: null, days_idle: null, stuck_value: 400 },
  ]),
  getValuation: jest.fn().mockResolvedValue({
    total_skus: 2,
    total_units: 22,
    total_cost_value: 1520,
    total_retail_value: 2000,
    potential_margin: 480,
    warehouses: [
      { warehouse_uuid: 'w-1', warehouse_name: 'প্রধান গুদাম', sku_count: 2, total_units: 22, cost_value: 1520, retail_value: 2000 },
    ],
    items: [
      { warehouse_uuid: 'w-1', warehouse_name: 'প্রধান গুদাম', product_uuid: 'p-1', product_name: 'মিনিকেট চাল', sku: 'RICE-1', quantity: 20, unit_cost: 60, unit_price: 80, cost_value: 1200, retail_value: 1600, potential_margin: 400 },
    ],
  }),
  ...over,
});

describe('Inventory Core & Warehouse Transfers Frontend', () => {
  it('StockTransfersTab renders history and creates a transfer between distinct warehouses', async () => {
    const api = makeApi();
    render(<StockTransfersTab api={api} />);
    expect(await screen.findByText('TRF-202611-0001')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'নতুন ট্রান্সফার' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.selectOptions(within(dialog).getByLabelText('উৎস গুদাম'), 'w-1');
    await userEvent.selectOptions(within(dialog).getByLabelText('গন্তব্য গুদাম'), 'w-2');
    await userEvent.selectOptions(within(dialog).getByLabelText('পণ্য'), 'p-1');
    const qtyInput = within(dialog).getByLabelText('পরিমাণ');
    await userEvent.clear(qtyInput);
    await userEvent.type(qtyInput, '4');
    await userEvent.click(within(dialog).getByRole('button', { name: 'ট্রান্সফার সম্পন্ন করুন' }));

    await waitFor(() => expect(api.createTransfer).toHaveBeenCalledWith(expect.objectContaining({
      from_warehouse_uuid: 'w-1',
      to_warehouse_uuid: 'w-2',
      items: [{ product_uuid: 'p-1', quantity: 4 }],
    })));
  });

  it('StockCountTab submits stock count adjustment and applies pending adjustment', async () => {
    const api = makeApi();
    render(<StockCountTab api={api} />);
    expect(await screen.findByText('মাসিক গণনা')).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText('গুদাম নির্বাচন'), 'w-1');
    const countInputs = await screen.findAllByLabelText('গণনাকৃত স্টক');
    await userEvent.clear(countInputs[0]);
    await userEvent.type(countInputs[0], '18');
    await userEvent.click(screen.getByRole('button', { name: 'গণনা সংরক্ষণ করুন' }));

    await waitFor(() => expect(api.createAdjustment).toHaveBeenCalledWith(expect.objectContaining({
      warehouse_uuid: 'w-1',
    })));

    await userEvent.click(screen.getByRole('button', { name: 'প্রয়োগ করুন' }));
    await waitFor(() => expect(api.applyAdjustment).toHaveBeenCalledWith('adj-1'));
  });

  it('InventoryReportsTab switches between reorder alerts, dead stock and weighted valuation', async () => {
    const api = makeApi();
    render(<InventoryReportsTab api={api} />);
    expect(await screen.findByText('সয়াবিন তেল')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'অচল স্টক' }));
    expect(await screen.findByText('পুরোনো মশলা')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'স্টক মূল্যায়ন' }));
    expect(await screen.findByText('মিনিকেট চাল')).toBeInTheDocument();
  });
});
