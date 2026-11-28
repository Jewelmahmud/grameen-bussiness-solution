import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DebitNotesTab from '../DebitNotesTab';
import SupplierBillsTab from '../SupplierBillsTab';
import PriceHistoryTab from '../PriceHistoryTab';
import LandedCostPanel from '../LandedCostPanel';
import NewPurchaseDialog from '../NewPurchaseDialog';
import { canEdit, normalizePurchase } from '../purchaseData';
import { purchasingApi } from '../../services/ErpApiService';

const SUPPLIERS = { items: [{ supplier_uuid: 's-1', name: 'করিম ট্রেডার্স' }], total: 1 };
const ORDERS = [{ po_uuid: 'po-1', po_number: 'PO-202611-0001', supplier_uuid: 's-1', supplier_name: 'করিম ট্রেডার্স', status: 'received', payable: '900', total_amount: '1000' }];

it('the default API has every call these screens make', () => {
  ['listDebitNotes', 'createDebitNote', 'cancelDebitNote', 'listSupplierBills', 'createSupplierBill', 'cancelSupplierBill',
    'listLandedCosts', 'addLandedCost', 'getProductPriceHistory', 'updatePurchaseOrder', 'listSuppliers', 'listPurchaseOrders']
    .forEach((fn) => expect(typeof purchasingApi[fn]).toBe('function'));
});

describe('DebitNotesTab', () => {
  const api = () => ({
    listDebitNotes: jest.fn().mockResolvedValue([
      { debit_note_uuid: 'd-1', debit_note_number: 'DN-202611-0001', supplier_name: 'করিম ট্রেডার্স', debit_date: '2026-11-28', amount: '300', reason: 'ভাঙা', status: 'issued', po_number: 'PO-202611-0001' },
      { debit_note_uuid: 'd-2', debit_note_number: 'DN-202611-0002', supplier_name: 'করিম ট্রেডার্স', debit_date: '2026-11-28', amount: '10', reason: 'x', status: 'cancelled' },
    ]),
    createDebitNote: jest.fn().mockResolvedValue({ debit_note_number: 'DN-202611-0003' }),
    cancelDebitNote: jest.fn().mockResolvedValue({}),
    listSuppliers: jest.fn().mockResolvedValue(SUPPLIERS),
    listPurchaseOrders: jest.fn().mockResolvedValue(ORDERS),
  });

  it('creates a note on a supplier and order', async () => {
    const a = api();
    render(<DebitNotesTab api={a} />);
    expect(await screen.findByText('DN-202611-0001')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'নতুন ডেবিট নোট' }));
    const dlg = await screen.findByRole('dialog');
    await within(dlg).findByRole('option', { name: 'করিম ট্রেডার্স' });
    await userEvent.selectOptions(within(dlg).getByLabelText('সরবরাহকারী'), 's-1');
    await within(dlg).findByRole('option', { name: /PO-202611-0001/ });
    await userEvent.selectOptions(within(dlg).getByLabelText('ক্রয় আদেশ (ঐচ্ছিক)'), 'po-1');
    await userEvent.type(within(dlg).getByLabelText('পরিমাণ (৳)'), '120');
    await userEvent.type(within(dlg).getByLabelText('কারণ'), 'কম এসেছে');
    await userEvent.click(within(dlg).getByRole('button', { name: 'ডেবিট নোট সংরক্ষণ করুন' }));
    await waitFor(() => expect(a.createDebitNote).toHaveBeenCalledWith({ supplier_uuid: 's-1', po_uuid: 'po-1', amount: 120, reason: 'কম এসেছে' }));
  });

  it('cancels an issued note after confirming; a cancelled one offers nothing', async () => {
    const a = api();
    render(<DebitNotesTab api={a} />);
    await userEvent.click(await screen.findByRole('button', { name: 'বাতিল: DN-202611-0001' }));
    await userEvent.click(await screen.findByRole('button', { name: 'নোট বাতিল করুন' }));
    await waitFor(() => expect(a.cancelDebitNote).toHaveBeenCalledWith('d-1'));
    expect(screen.queryByRole('button', { name: 'বাতিল: DN-202611-0002' })).not.toBeInTheDocument();
  });
});

describe('SupplierBillsTab', () => {
  it('shows the difference from the value received and warns after saving a bill', async () => {
    const a = {
      listSupplierBills: jest.fn().mockResolvedValue([
        { bill_uuid: 'b-1', bill_number: 'INV-1', supplier_name: 'করিম', po_number: 'PO-1', bill_date: '2026-11-20', due_date: '2026-11-30', amount: 1100, status: 'recorded', received_value: 1000, difference: 100, matches: false },
        { bill_uuid: 'b-2', bill_number: 'INV-2', supplier_name: 'করিম', po_number: 'PO-2', bill_date: '2026-11-20', amount: 50, status: 'recorded', received_value: 50, difference: 0, matches: true },
      ]),
      createSupplierBill: jest.fn().mockResolvedValue({ bill_number: 'INV-3', check: { received_value: 1000, billed_total: 1200, difference: 200, matches: false } }),
      cancelSupplierBill: jest.fn(),
      listPurchaseOrders: jest.fn().mockResolvedValue(ORDERS),
    };
    render(<SupplierBillsTab api={a} />);
    expect(await screen.findByText('INV-1')).toBeInTheDocument();
    expect(screen.getByText(/গ্রহণের চেয়ে ৳১০০ বেশি/)).toBeInTheDocument();
    expect(screen.getByText('মিলেছে')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'নতুন বিল' }));
    const dlg = await screen.findByRole('dialog');
    await within(dlg).findByRole('option', { name: /PO-202611-0001/ });
    await userEvent.selectOptions(within(dlg).getByLabelText('ক্রয় আদেশ'), 'po-1');
    await userEvent.type(within(dlg).getByLabelText('সরবরাহকারীর বিল নম্বর'), 'INV-3');
    await userEvent.type(within(dlg).getByLabelText('বিলের পরিমাণ (৳)'), '1200');
    await userEvent.click(within(dlg).getByRole('button', { name: 'বিল সংরক্ষণ করুন' }));
    await waitFor(() => expect(a.createSupplierBill).toHaveBeenCalledWith(expect.objectContaining({ po_uuid: 'po-1', bill_number: 'INV-3', amount: 1200 })));
    expect(await screen.findByText(/গ্রহণের চেয়ে ৳২০০ বেশি। মিলিয়ে দেখুন/)).toBeInTheDocument();
  });
});

describe('PriceHistoryTab', () => {
  it('shows what was paid for a product, newest first', async () => {
    const a = { getProductPriceHistory: jest.fn().mockResolvedValue([{ po_uuid: 'po-1', po_number: 'PO-9', order_date: '2026-11-20', supplier_name: 'করিম', quantity: '5', unit_cost: '120' }]) };
    const catalog = { listProducts: jest.fn().mockResolvedValue([{ product_uuid: 'p-1', name: 'রড' }]) };
    render(<PriceHistoryTab api={a} catalog={catalog} />);
    await screen.findByRole('option', { name: 'রড' });
    await userEvent.selectOptions(screen.getByLabelText('পণ্য'), 'p-1');
    expect(await screen.findByText('PO-9')).toBeInTheDocument();
    expect(a.getProductPriceHistory).toHaveBeenCalledWith('p-1');
  });
});

describe('LandedCostPanel', () => {
  const list = {
    total_landed_cost: 400,
    costs: [{ landed_cost_uuid: 'l-1', cost_type: 'freight', amount: '400', method: 'cash', created_at: '2026-11-28T10:00:00Z' }],
    allocation: [{ product_uuid: 'p-1', product_name: 'রড', allocated_cost: 400, new_cost: 110 }],
  };

  it('adds a cost paid in money to a received order', async () => {
    const a = { listLandedCosts: jest.fn().mockResolvedValue(list), addLandedCost: jest.fn().mockResolvedValue({ allocation: [] }) };
    render(<LandedCostPanel order={{ id: 'po-1', items: [{ received: 5 }] }} api={a} />);
    expect(await screen.findByText('রড')).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('খরচের ধরন'), 'customs');
    await userEvent.type(screen.getByLabelText('খরচ (৳)'), '250');
    await userEvent.selectOptions(screen.getByLabelText('কোন মাধ্যমে দেওয়া হলো'), 'bank_transfer');
    await userEvent.click(screen.getByRole('button', { name: 'খরচ যোগ করুন' }));
    await waitFor(() => expect(a.addLandedCost).toHaveBeenCalledWith('po-1', { cost_type: 'customs', amount: 250, allocation_method: 'by_value', method: 'bank_transfer' }));
  });

  it('offers no entry before anything is received', async () => {
    const a = { listLandedCosts: jest.fn().mockResolvedValue({ total_landed_cost: 0, costs: [], allocation: [] }) };
    render(<LandedCostPanel order={{ id: 'po-1', items: [{ received: 0 }] }} api={a} />);
    expect(await screen.findByText(/পণ্য গ্রহণের পর/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'খরচ যোগ করুন' })).not.toBeInTheDocument();
  });
});

describe('editing a purchase order', () => {
  const row = {
    po_uuid: 'po-1', po_number: 'PO-1', status: 'pending', supplier_uuid: 's-1', warehouse_uuid: 'w-1', total_amount: '260', paid_amount: '0',
    discount_amount: '10', shipping_cost: '20', other_cost: '0', due_date: '2026-12-10', purchase_date: '2026-11-28', notes: 'আগের নোট',
    items: [{ product_uuid: 'p-1', product_name: 'রড', quantity: '5', received_quantity: '0', unit_cost: '50', tax_percentage: '0', discount_percentage: '0', total: '250' }],
  };

  it('is offered only while pending with nothing received or paid', () => {
    expect(canEdit(normalizePurchase(row))).toBe(true);
    expect(canEdit(normalizePurchase({ ...row, status: 'approved' }))).toBe(false);
    expect(canEdit(normalizePurchase({ ...row, paid_amount: '5' }))).toBe(false);
    expect(canEdit(normalizePurchase({ ...row, items: [{ ...row.items[0], received_quantity: '1' }] }))).toBe(false);
  });

  it('starts from the order and keeps its discount, shipping and due date', async () => {
    const api = {
      listSuppliers: jest.fn().mockResolvedValue(SUPPLIERS),
      listWarehouses: jest.fn().mockResolvedValue([{ warehouse_uuid: 'w-1', name: 'প্রধান' }]),
      listProducts: jest.fn().mockResolvedValue([{ product_uuid: 'p-1', name: 'রড' }]),
      createPurchaseOrder: jest.fn(),
      updatePurchaseOrder: jest.fn().mockResolvedValue({}),
    };
    const onCreated = jest.fn();
    render(<NewPurchaseDialog open order={normalizePurchase(row)} api={api} onClose={() => {}} onCreated={onCreated} />);
    await screen.findByRole('option', { name: 'রড' });
    const qty = screen.getByLabelText('পরিমাণ');
    expect(qty).toHaveValue(5);
    await userEvent.clear(qty);
    await userEvent.type(qty, '8');
    await userEvent.click(screen.getByRole('button', { name: 'পরিবর্তন সংরক্ষণ করুন' }));
    await waitFor(() => expect(api.updatePurchaseOrder).toHaveBeenCalledWith('po-1', {
      supplier_uuid: 's-1', warehouse_uuid: 'w-1', notes: 'আগের নোট', due_date: '2026-12-10',
      discount_amount: 10, shipping_cost: 20, other_cost: 0,
      items: [{ product_uuid: 'p-1', quantity: 8, unit_cost: 50 }],
    }));
    expect(api.createPurchaseOrder).not.toHaveBeenCalled();
    expect(onCreated).toHaveBeenCalled();
  });
});
