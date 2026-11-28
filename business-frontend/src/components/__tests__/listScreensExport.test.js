/**
 * Phase 5 S6: every list screen can be printed and exported, with the rows it shows.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ProformaTab from '../../sales/ProformaTab';
import QuotationsTab from '../../sales/QuotationsTab';
import SalesOrdersTab from '../../sales/SalesOrdersTab';
import DebitNotesTab from '../../purchasing/DebitNotesTab';
import SupplierBillsTab from '../../purchasing/SupplierBillsTab';
import GoodsReceiptsTab from '../../purchasing/GoodsReceiptsTab';
import RequisitionsTab from '../../purchasing/RequisitionsTab';
import ProductsPage from '../../pages/inventory/ProductsPage';
import ContactsPage from '../../pages/inventory/ContactsPage';
import StockPage from '../../pages/inventory/StockPage';
import ReturnsPage from '../../pages/inventory/ReturnsPage';
import { catalogApi, customerApi, inventoryApi, purchasingApi, returnsApi } from '../../services/ErpApiService';
import { downloadCsv } from '../../utils/csvExport';

jest.mock('../../utils/csvExport', () => ({ downloadCsv: jest.fn() }));
jest.mock('../../contexts/PlanContext', () => ({ usePlan: () => ({ entitlements: null }) }));

jest.setTimeout(20000);
afterEach(() => jest.restoreAllMocks());

/** Presses CSV once rows are shown and answers what would be written: [headers, ...rows]. */
async function exported() {
  const button = await screen.findByRole('button', { name: 'CSV' });
  await waitFor(() => expect(button).toBeEnabled());
  expect(screen.getByRole('button', { name: 'প্রিন্ট' })).toBeEnabled();
  fireEvent.click(button);
  const { columns, rows, filename } = downloadCsv.mock.calls[downloadCsv.mock.calls.length - 1][0];
  return {
    filename,
    table: [columns.map((c) => c.label), ...rows.map((row) => columns.map((c) => c.value(row)))],
  };
}

const document5 = { order_uuid: 'd1', order_number: 'DOC-1', order_date: '2026-11-28', customer_name: 'করিম', item_count: 2, total_amount: '500', status: 'pending' };

describe('sales documents', () => {
  it.each([
    ['proformas', ProformaTab, { listProformas: async () => [document5] }],
    ['quotations', QuotationsTab, { listQuotations: async () => [document5] }],
    ['sales-orders', SalesOrdersTab, { listSalesOrders: async () => [{ ...document5, state: 'open', ordered_quantity: 4, delivered_quantity: 1 }] }],
  ])('%s', async (filename, Tab, api) => {
    render(<Tab api={api} />);
    const out = await exported();
    expect(out.filename).toBe(filename);
    expect(out.table[1]).toEqual(expect.arrayContaining(['DOC-1', '2026-11-28', 'করিম', 500]));
  });
});

describe('purchasing lists', () => {
  it.each([
    ['debit-notes', DebitNotesTab, 'listDebitNotes', { debit_note_uuid: 'n1', debit_note_number: 'DN-1', debit_date: '2026-11-28', supplier_name: 'রহিম', reason: 'ভাঙা', amount: '10', status: 'issued' }, ['DN-1', 'রহিম', 'ভাঙা', 10]],
    ['supplier-bills', SupplierBillsTab, 'listSupplierBills', { bill_uuid: 'b1', bill_number: 'INV-9', supplier_name: 'রহিম', po_number: 'PO-1', bill_date: '2026-11-28', amount: '12', matches: true, status: 'recorded' }, ['INV-9', 'PO-1', 12]],
    ['goods-receipts', GoodsReceiptsTab, 'listGoodsReceipts', { grn_uuid: 'g1', grn_number: 'GRN-1', received_date: '2026-11-28', po_number: 'PO-1', supplier_name: 'রহিম', received_total: '5', rejected_total: '1' }, ['GRN-1', 'PO-1', 5, 1]],
    ['requisitions', RequisitionsTab, 'listRequisitions', { requisition_uuid: 'r1', requisition_number: 'REQ-1', requested_by_name: 'সেলিম', needed_by: '2026-12-01', item_count: '3', status: 'pending' }, ['REQ-1', 'সেলিম', 3, 'অপেক্ষমাণ']],
  ])('%s', async (filename, Tab, method, row, values) => {
    render(<Tab api={{ [method]: async () => [row] }} />);
    const out = await exported();
    expect(out.filename).toBe(filename);
    expect(out.table[1]).toEqual(expect.arrayContaining(values));
  });
});

describe('inventory pages', () => {
  it('products', async () => {
    jest.spyOn(catalogApi, 'listProducts').mockResolvedValue([{ product_uuid: 'p1', name: 'রড', sku: 'ROD-1', selling_price: '500', cost_price: '400', stock_quantity: 3 }]);
    jest.spyOn(catalogApi, 'listCategories').mockResolvedValue([]);
    jest.spyOn(catalogApi, 'listUnits').mockResolvedValue([]);
    render(<ProductsPage />);
    const out = await exported();
    expect(out.filename).toBe('products');
    expect(out.table[1]).toEqual(expect.arrayContaining(['রড', 'ROD-1', 400, 500, 3]));
  });

  it('contacts', async () => {
    jest.spyOn(customerApi, 'listCustomers').mockResolvedValue([{ user_uuid: 'c1', name: 'করিম', phone: '01811111111', total_amount: '900' }]);
    jest.spyOn(purchasingApi, 'listSuppliers').mockResolvedValue({ items: [] });
    render(<ContactsPage />);
    const out = await exported();
    expect(out.filename).toBe('contacts');
    expect(out.table[1]).toEqual(expect.arrayContaining(['করিম', 'ক্রেতা', '01811111111', 900]));
  });

  it('stock', async () => {
    jest.spyOn(inventoryApi, 'listStock').mockResolvedValue([{ stock_uuid: 's1', product_name: 'রড', sku: 'ROD-1', available_quantity: 3, cost_price: '400', warehouse_name: 'প্রধান' }]);
    render(<StockPage />);
    const out = await exported();
    expect(out.filename).toBe('stock');
    expect(out.table[1]).toEqual(expect.arrayContaining(['রড', 'ROD-1', 'প্রধান', 3, 400, 1200]));
  });

  it('returns, with no button that does nothing', async () => {
    jest.spyOn(returnsApi, 'listReturns').mockResolvedValue([{ return_uuid: 'r1', return_number: 'RET-1', order_number: 'POS-1', return_date: '2026-11-28', refund_amount: '70', status: 'approved', items: [] }]);
    render(<ReturnsPage />);
    const out = await exported();
    expect(out.filename).toBe('sales-returns');
    expect(out.table[1]).toEqual(expect.arrayContaining(['RET-1', 'POS-1', '2026-11-28', 70]));
    expect(screen.queryByRole('button', { name: /ডাউনলোড|এক্সপোর্ট/ })).not.toBeInTheDocument();
  });
});
