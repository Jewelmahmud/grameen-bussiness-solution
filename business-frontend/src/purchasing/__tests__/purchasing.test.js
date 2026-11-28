import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  normalizePurchase, canReceive, statusLabel, buildReceivePayload, buildPurchasePayload,
} from '../purchaseData';
import ReceiveGoodsDialog from '../ReceiveGoodsDialog';
import NewPurchaseDialog, { defaultPurchaseApi } from '../NewPurchaseDialog';
import { purchasingApi } from '../../services/ErpApiService';

const PO_ROW = {
  po_uuid: 'po-1', po_number: 'PO-202611-0001', status: 'partial', supplier_name: 'রহিম ট্রেডার্স', supplier_phone: '017',
  warehouse_name: 'প্রধান গুদাম', purchase_date: '2026-11-20', total_amount: '1000.00', paid_amount: '0.00', due_amount: '1000.00',
  items: [
    { product_uuid: 'p-1', variant_uuid: null, product_name: 'ডাল', quantity: '10.000', received_quantity: '4.000', unit_cost: '100.00', total: '1000.00' },
  ],
};

describe('normalizePurchase', () => {
  it('maps an API purchase order, including how much of each item is still to come', () => {
    expect(normalizePurchase(PO_ROW)).toMatchObject({
      id: 'po-1', number: 'PO-202611-0001', status: 'partial', supplierName: 'রহিম ট্রেডার্স', supplierPhone: '017',
      warehouseName: 'প্রধান গুদাম', date: '2026-11-20', total: 1000, paid: 0, due: 1000,
      items: [{ productId: 'p-1', variantId: null, name: 'ডাল', ordered: 10, received: 4, remaining: 6, unitCost: 100, total: 1000 }],
    });
  });

  it('copes with the list shape that has no items', () => {
    const { items, ...row } = PO_ROW;
    expect(normalizePurchase(row).items).toEqual([]);
  });
});

describe('status', () => {
  it.each([
    ['pending', 'অপেক্ষমাণ', true], ['approved', 'অনুমোদিত', true], ['partial', 'আংশিক গৃহীত', true],
    ['received', 'গৃহীত', false], ['cancelled', 'বাতিল', false],
  ])('%s -> %s (can receive: %s)', (status, label, can) => {
    expect(statusLabel(status)).toBe(label);
    expect(canReceive(status)).toBe(can);
  });
});

describe('buildReceivePayload', () => {
  it('sends only the lines with a quantity', () => {
    expect(buildReceivePayload([
      { productId: 'p-1', variantId: null, receiveNow: 3 },
      { productId: 'p-2', variantId: 'v-1', receiveNow: 2 },
      { productId: 'p-3', variantId: null, receiveNow: 0 },
    ])).toEqual({ items: [
      { product_uuid: 'p-1', received_quantity: 3 },
      { product_uuid: 'p-2', variant_uuid: 'v-1', received_quantity: 2 },
    ] });
  });
});

describe('buildPurchasePayload', () => {
  it('keeps supplier, warehouse and only complete lines', () => {
    expect(buildPurchasePayload({
      supplierUuid: 's-1', warehouseUuid: 'w-1', notes: ' নোট ',
      lines: [{ productId: 'p-1', quantity: 5, unitCost: 20 }, { productId: '', quantity: 1, unitCost: 1 }, { productId: 'p-2', quantity: 0, unitCost: 9 }],
    })).toEqual({ supplier_uuid: 's-1', warehouse_uuid: 'w-1', notes: 'নোট', items: [{ product_uuid: 'p-1', quantity: 5, unit_cost: 20 }] });
  });
});

describe('ReceiveGoodsDialog', () => {
  const po = normalizePurchase(PO_ROW);
  const make = () => ({ receiveGoods: jest.fn().mockResolvedValue({ new_status: 'partial' }) });

  it('shows ordered, received and remaining, and receives the quantity entered', async () => {
    const api = make();
    const onReceived = jest.fn();
    render(<ReceiveGoodsDialog open po={po} api={api} onClose={() => {}} onReceived={onReceived} />);
    const row = await screen.findByRole('row', { name: /ডাল/ });
    expect(within(row).getByText('10')).toBeInTheDocument();
    expect(within(row).getByText('6')).toBeInTheDocument();
    await userEvent.clear(within(row).getByLabelText('এখন গ্রহণ'));
    await userEvent.type(within(row).getByLabelText('এখন গ্রহণ'), '6');
    await userEvent.click(screen.getByRole('button', { name: 'পণ্য গ্রহণ করুন' }));
    await waitFor(() => expect(api.receiveGoods).toHaveBeenCalledWith('po-1', { items: [{ product_uuid: 'p-1', received_quantity: 6 }] }));
    expect(onReceived).toHaveBeenCalled();
  });

  it('does not allow more than what is still to come', async () => {
    render(<ReceiveGoodsDialog open po={po} api={make()} onClose={() => {}} onReceived={() => {}} />);
    const input = within(await screen.findByRole('row', { name: /ডাল/ })).getByLabelText('এখন গ্রহণ');
    await userEvent.clear(input);
    await userEvent.type(input, '99');
    expect(input).toHaveValue(6);
  });

  it('cannot submit with nothing to receive', async () => {
    render(<ReceiveGoodsDialog open po={po} api={make()} onClose={() => {}} onReceived={() => {}} />);
    await screen.findByRole('row', { name: /ডাল/ });
    expect(screen.getByRole('button', { name: 'পণ্য গ্রহণ করুন' })).toBeDisabled();
  });

  it('shows the server message when it is refused', async () => {
    const api = make();
    api.receiveGoods.mockRejectedValue({ response: { data: { message: 'বাতিল ক্রয় আদেশে পণ্য গ্রহণ করা যাবে না' } } });
    render(<ReceiveGoodsDialog open po={po} api={api} onClose={() => {}} onReceived={() => {}} />);
    await userEvent.type(within(await screen.findByRole('row', { name: /ডাল/ })).getByLabelText('এখন গ্রহণ'), '1');
    await userEvent.click(screen.getByRole('button', { name: 'পণ্য গ্রহণ করুন' }));
    expect(await screen.findByText('বাতিল ক্রয় আদেশে পণ্য গ্রহণ করা যাবে না')).toBeInTheDocument();
  });
});

describe('default API wiring (the tests above inject fakes, so check the real client has what the dialogs call)', () => {
  it('NewPurchaseDialog uses real functions for suppliers, warehouses, products and creating the order', () => {
    ['listSuppliers', 'listWarehouses', 'listProducts', 'createPurchaseOrder'].forEach((fn) => {
      expect(typeof defaultPurchaseApi[fn]).toBe('function');
    });
  });

  it('ReceiveGoodsDialog and the page can receive and read a purchase order', () => {
    ['receiveGoods', 'getPurchaseOrder', 'listPurchaseOrders'].forEach((fn) => {
      expect(typeof purchasingApi[fn]).toBe('function');
    });
  });
});

describe('NewPurchaseDialog', () => {
  const make = () => ({
    listSuppliers: jest.fn().mockResolvedValue([{ supplier_uuid: 's-1', name: 'রহিম ট্রেডার্স' }]),
    listWarehouses: jest.fn().mockResolvedValue([{ warehouse_uuid: 'w-1', name: 'প্রধান গুদাম' }]),
    listProducts: jest.fn().mockResolvedValue([{ product_uuid: 'p-1', name: 'ডাল' }]),
    createPurchaseOrder: jest.fn().mockResolvedValue({ po_uuid: 'po-9' }),
  });

  it('picks supplier, warehouse and a product line, then creates the purchase order', async () => {
    const api = make();
    const onCreated = jest.fn();
    render(<NewPurchaseDialog open api={api} onClose={() => {}} onCreated={onCreated} />);
    await screen.findByRole('option', { name: 'রহিম ট্রেডার্স' });
    await userEvent.selectOptions(screen.getByLabelText('সরবরাহকারী'), 's-1');
    await userEvent.selectOptions(screen.getByLabelText('গুদাম'), 'w-1');
    await userEvent.selectOptions(screen.getByLabelText('পণ্য'), 'p-1');
    await userEvent.type(screen.getByLabelText('পরিমাণ'), '5');
    await userEvent.type(screen.getByLabelText('ক্রয়মূল্য'), '20');
    await userEvent.click(screen.getByRole('button', { name: 'ক্রয় তৈরি করুন' }));
    await waitFor(() => expect(api.createPurchaseOrder).toHaveBeenCalledWith({
      supplier_uuid: 's-1', warehouse_uuid: 'w-1', items: [{ product_uuid: 'p-1', quantity: 5, unit_cost: 20 }],
    }));
    expect(onCreated).toHaveBeenCalled();
  });

  it('accepts the suppliers endpoint shape { items, total } as well as a plain list', async () => {
    const api = make();
    api.listSuppliers.mockResolvedValue({ items: [{ supplier_uuid: 's-1', name: 'রহিম ট্রেডার্স' }], total: 1 });
    render(<NewPurchaseDialog open api={api} onClose={() => {}} onCreated={() => {}} />);
    expect(await screen.findByRole('option', { name: 'রহিম ট্রেডার্স' })).toBeInTheDocument();
  });

  it('selects the only warehouse for you', async () => {
    render(<NewPurchaseDialog open api={make()} onClose={() => {}} onCreated={() => {}} />);
    await screen.findByRole('option', { name: 'রহিম ট্রেডার্স' });
    await waitFor(() => expect(screen.getByLabelText('গুদাম')).toHaveValue('w-1'));
  });

  it('cannot submit without a supplier and a product line', async () => {
    render(<NewPurchaseDialog open api={make()} onClose={() => {}} onCreated={() => {}} />);
    await screen.findByRole('option', { name: 'রহিম ট্রেডার্স' });
    expect(screen.getByRole('button', { name: 'ক্রয় তৈরি করুন' })).toBeDisabled();
  });

  it('shows the server message when it is refused', async () => {
    const api = make();
    api.createPurchaseOrder.mockRejectedValue({ response: { data: { message: 'সরবরাহকারী প্রয়োজন' } } });
    render(<NewPurchaseDialog open api={api} onClose={() => {}} onCreated={() => {}} />);
    await screen.findByRole('option', { name: 'রহিম ট্রেডার্স' });
    await userEvent.selectOptions(screen.getByLabelText('সরবরাহকারী'), 's-1');
    await userEvent.selectOptions(screen.getByLabelText('পণ্য'), 'p-1');
    await userEvent.type(screen.getByLabelText('পরিমাণ'), '1');
    await userEvent.type(screen.getByLabelText('ক্রয়মূল্য'), '1');
    await userEvent.click(screen.getByRole('button', { name: 'ক্রয় তৈরি করুন' }));
    expect(await screen.findByText('সরবরাহকারী প্রয়োজন')).toBeInTheDocument();
  });
});
