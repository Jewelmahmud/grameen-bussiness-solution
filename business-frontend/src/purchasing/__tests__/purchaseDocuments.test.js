import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import ReceiveGoodsDialog from '../ReceiveGoodsDialog';
import RequisitionsTab, { defaultRequisitionApi } from '../RequisitionsTab';
import GoodsReceiptsTab from '../GoodsReceiptsTab';
import PurchasePage from '../../pages/inventory/PurchasePage';
import { purchasingApi } from '../../services/ErpApiService';
import { normalizePurchase, buildReceivePayload } from '../purchaseData';
import {
  requisitionProblem, buildRequisitionPayload, convertProblem, buildConvertPayload, goodsReceiptHtml,
} from '../documentData';

const serverError = (message) => ({ response: { data: { message } } });

describe('receive payload with rejected goods', () => {
  const line = { productId: 'p-1', variantId: null, receiveNow: 4, rejectNow: 1, rejectReason: ' ভাঙা ' };
  it('sends rejected quantity, reason and the delivery details only when given', () => {
    expect(buildReceivePayload([line], { challan: ' CH-1 ', receivedDate: '2026-11-27', note: '' })).toEqual({
      items: [{ product_uuid: 'p-1', received_quantity: 4, rejected_quantity: 1, reject_reason: 'ভাঙা' }],
      challan_number: 'CH-1', received_date: '2026-11-27',
    });
  });
  it('keeps a line that was only rejected', () => {
    expect(buildReceivePayload([{ ...line, receiveNow: 0, rejectReason: '' }])).toEqual({
      items: [{ product_uuid: 'p-1', received_quantity: 0, rejected_quantity: 1 }],
    });
  });
});

describe('ReceiveGoodsDialog rejections', () => {
  const po = normalizePurchase({
    po_uuid: 'po-1', po_number: 'PO-1', status: 'pending',
    items: [{ product_uuid: 'p-1', product_name: 'ডাল', quantity: '10', received_quantity: '4', unit_cost: '100', total: '1000' }],
  });
  const make = () => ({ receiveGoods: jest.fn().mockResolvedValue({ grn_number: 'GRN-202611-0001' }) });

  it('records challan number and rejected goods, and hands back the note number', async () => {
    const api = make();
    const onReceived = jest.fn();
    render(<ReceiveGoodsDialog open po={po} api={api} onClose={() => {}} onReceived={onReceived} />);
    const row = await screen.findByRole('row', { name: /ডাল/ });
    await userEvent.type(within(row).getByLabelText('এখন গ্রহণ'), '4');
    await userEvent.type(within(row).getByLabelText('বাতিল পরিমাণ'), '2');
    await userEvent.type(screen.getByLabelText('বাতিলের কারণ: ডাল'), 'ভাঙা');
    await userEvent.type(screen.getByLabelText('সরবরাহকারীর চালান নম্বর'), 'CH-7');
    await userEvent.click(screen.getByRole('button', { name: 'পণ্য গ্রহণ করুন' }));
    await waitFor(() => expect(api.receiveGoods).toHaveBeenCalledWith('po-1', {
      items: [{ product_uuid: 'p-1', received_quantity: 4, rejected_quantity: 2, reject_reason: 'ভাঙা' }], challan_number: 'CH-7',
    }));
    expect(onReceived).toHaveBeenCalledWith({ grn_number: 'GRN-202611-0001' });
  });

  it('never lets good plus rejected pass what is still to come', async () => {
    render(<ReceiveGoodsDialog open po={po} api={make()} onClose={() => {}} onReceived={() => {}} />);
    const row = await screen.findByRole('row', { name: /ডাল/ });
    await userEvent.type(within(row).getByLabelText('এখন গ্রহণ'), '5');
    const rejected = within(row).getByLabelText('বাতিল পরিমাণ');
    await userEvent.type(rejected, '9');
    expect(rejected).toHaveValue(1);
  });

  it('can note a delivery that is entirely rejected', async () => {
    render(<ReceiveGoodsDialog open po={po} api={make()} onClose={() => {}} onReceived={() => {}} />);
    const row = await screen.findByRole('row', { name: /ডাল/ });
    await userEvent.type(within(row).getByLabelText('বাতিল পরিমাণ'), '3');
    expect(screen.getByRole('button', { name: 'পণ্য গ্রহণ করুন' })).toBeEnabled();
  });
});

describe('requisition rules', () => {
  const lines = [{ productId: 'p-1', quantity: '5' }, { productId: '', quantity: '' }];
  it('needs a product with a quantity', () => {
    expect(requisitionProblem({ lines: [{ productId: '', quantity: '' }] })).toMatch(/পণ্য/);
    expect(requisitionProblem({ lines: [lines[0], lines[0]] })).toMatch(/দুবার/);
    expect(requisitionProblem({ lines })).toBeNull();
    expect(buildRequisitionPayload({ warehouseUuid: '', neededBy: '2026-12-01', note: ' x ', lines })).toEqual({
      needed_by: '2026-12-01', note: 'x', items: [{ product_uuid: 'p-1', quantity: 5 }],
    });
  });
  it('needs a supplier, a warehouse and every unit cost to make the order', () => {
    const items = [{ product_uuid: 'p-1', variant_uuid: null }];
    expect(convertProblem({ supplierUuid: '', warehouseUuid: 'w', items, costs: ['1'] })).toMatch(/সরবরাহকারী/);
    expect(convertProblem({ supplierUuid: 's', warehouseUuid: '', items, costs: ['1'] })).toMatch(/গুদাম/);
    expect(convertProblem({ supplierUuid: 's', warehouseUuid: 'w', items, costs: [''] })).toMatch(/ক্রয়মূল্য/);
    expect(convertProblem({ supplierUuid: 's', warehouseUuid: 'w', items, costs: ['0'] })).toBeNull();
    expect(buildConvertPayload({ supplierUuid: 's', warehouseUuid: 'w', items, costs: ['12.5'] })).toEqual({
      supplier_uuid: 's', warehouse_uuid: 'w', items: [{ product_uuid: 'p-1', unit_cost: 12.5 }],
    });
  });
});

const REQ = {
  requisition_uuid: 'r-1', requisition_number: 'REQ-202611-0001', status: 'pending', warehouse_name: 'প্রধান গুদাম', warehouse_uuid: 'w-1',
  needed_by: '2026-12-01', requested_by_name: 'সালমা', item_count: 1, note: 'ঈদের আগে', po_number: null,
};
const detail = (extra = {}) => ({ ...REQ, items: [{ product_uuid: 'p-1', variant_uuid: null, product_name: 'ডাল', quantity: 5, cost_price: 90 }], ...extra });
const make = (over = {}) => ({
  listRequisitions: jest.fn().mockResolvedValue([REQ]),
  getRequisition: jest.fn().mockResolvedValue(detail()),
  createRequisition: jest.fn().mockResolvedValue({ requisition_number: 'REQ-202611-0002' }),
  decideRequisition: jest.fn().mockResolvedValue({ status: 'approved' }),
  convertRequisition: jest.fn().mockResolvedValue({ order: { po_number: 'PO-202611-0009' } }),
  listSuppliers: jest.fn().mockResolvedValue({ items: [{ supplier_uuid: 's-1', name: 'রহিম ট্রেডার্স' }], total: 1 }),
  listWarehouses: jest.fn().mockResolvedValue([{ warehouse_uuid: 'w-1', name: 'প্রধান গুদাম' }]),
  listProducts: jest.fn().mockResolvedValue([{ product_uuid: 'p-1', name: 'ডাল' }]),
  ...over,
});
const openRequisition = async () => userEvent.click(await screen.findByRole('button', { name: 'দেখুন: REQ-202611-0001' }));

describe('RequisitionsTab', () => {
  it('lists the requisitions, or says there are none, and shows a load error', async () => {
    const { unmount } = render(<RequisitionsTab api={make()} />);
    const row = await screen.findByRole('row', { name: /REQ-202611-0001/ });
    expect(within(row).getByText('সালমা')).toBeInTheDocument();
    expect(within(row).getByText('অপেক্ষমাণ')).toBeInTheDocument();
    unmount();
    const { unmount: unmountEmpty } = render(<RequisitionsTab api={make({ listRequisitions: jest.fn().mockResolvedValue([]) })} />);
    expect(await screen.findByText('কোনো চাহিদাপত্র নেই')).toBeInTheDocument();
    unmountEmpty();
    render(<RequisitionsTab api={make({ listRequisitions: jest.fn().mockRejectedValue(serverError('অনুমতি নেই')) })} />);
    expect(await screen.findByText('অনুমতি নেই')).toBeInTheDocument();
    expect(screen.queryByText('কোনো চাহিদাপত্র নেই')).not.toBeInTheDocument();
  });

  it('creates a requisition', async () => {
    const api = make();
    render(<RequisitionsTab api={api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'নতুন চাহিদাপত্র' }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByRole('option', { name: 'ডাল' });
    await userEvent.selectOptions(within(dialog).getByLabelText('পণ্য'), 'p-1');
    await userEvent.type(within(dialog).getByLabelText('পরিমাণ'), '7');
    await userEvent.click(within(dialog).getByRole('button', { name: 'চাহিদাপত্র পাঠান' }));
    await waitFor(() => expect(api.createRequisition).toHaveBeenCalledWith({ items: [{ product_uuid: 'p-1', quantity: 7 }] }));
    expect(await screen.findByText(/REQ-202611-0002/)).toBeInTheDocument();
  });

  it('approves a pending requisition with a note', async () => {
    const api = make();
    render(<RequisitionsTab api={api} />);
    await openRequisition();
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(await within(dialog).findByLabelText('সিদ্ধান্তের কারণ (ঐচ্ছিক)'), 'ঠিক আছে');
    await userEvent.click(within(dialog).getByRole('button', { name: 'অনুমোদন করুন' }));
    await waitFor(() => expect(api.decideRequisition).toHaveBeenCalledWith('r-1', 'approve', { note: 'ঠিক আছে' }));
  });

  it("shows the server's reason when a decision is refused", async () => {
    const api = make({ decideRequisition: jest.fn().mockRejectedValue(serverError('আপনার এই কাজের অনুমতি নেই')) });
    render(<RequisitionsTab api={api} />);
    await openRequisition();
    await userEvent.click(await screen.findByRole('button', { name: 'প্রত্যাখ্যান করুন' }));
    expect(await screen.findByText('আপনার এই কাজের অনুমতি নেই')).toBeInTheDocument();
  });

  it('turns an approved requisition into a purchase order', async () => {
    const api = make({ getRequisition: jest.fn().mockResolvedValue(detail({ status: 'approved' })) });
    const onOrdered = jest.fn();
    render(<RequisitionsTab api={api} onOrdered={onOrdered} />);
    await openRequisition();
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByRole('option', { name: 'রহিম ট্রেডার্স' });
    expect(within(dialog).queryByRole('button', { name: 'অনুমোদন করুন' })).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText('ক্রয়মূল্য: ডাল')).toHaveValue(90);
    await userEvent.selectOptions(within(dialog).getByLabelText('সরবরাহকারী'), 's-1');
    await userEvent.click(within(dialog).getByRole('button', { name: 'ক্রয় আদেশ তৈরি করুন' }));
    await waitFor(() => expect(api.convertRequisition).toHaveBeenCalledWith('r-1', {
      supplier_uuid: 's-1', warehouse_uuid: 'w-1', items: [{ product_uuid: 'p-1', unit_cost: 90 }],
    }));
    expect(await screen.findByText(/PO-202611-0009/)).toBeInTheDocument();
    expect(onOrdered).toHaveBeenCalled();
  });

  it('offers nothing to do on a converted requisition and names its order', async () => {
    render(<RequisitionsTab api={make({ getRequisition: jest.fn().mockResolvedValue(detail({ status: 'converted', po_number: 'PO-202611-0003' })) })} />);
    await openRequisition();
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(/PO-202611-0003/)).toBeInTheDocument();
    ['অনুমোদন করুন', 'প্রত্যাখ্যান করুন', 'চাহিদাপত্র বাতিল করুন', 'ক্রয় আদেশ তৈরি করুন']
      .forEach((name) => expect(within(dialog).queryByRole('button', { name })).not.toBeInTheDocument());
  });
});

const NOTE = {
  grn_uuid: 'g-1', grn_number: 'GRN-202611-0001', received_date: '2026-11-28', challan_number: 'CH-1', po_uuid: 'po-1', po_number: 'PO-202611-0001',
  supplier_name: '<রহিম>', warehouse_name: 'প্রধান গুদাম', received_by_name: 'সালমা', received_total: 4, rejected_total: 1,
  items: [{ product_name: 'ডাল', received_quantity: 4, rejected_quantity: 1, reject_reason: 'ভাঙা' }],
};

describe('goods received notes', () => {
  const api = (over = {}) => ({
    listGoodsReceipts: jest.fn().mockResolvedValue([NOTE]), getGoodsReceipt: jest.fn().mockResolvedValue(NOTE), ...over,
  });

  it('builds a printable note with the shop name and safe text', () => {
    const html = goodsReceiptHtml(NOTE, 'আমার দোকান');
    ['GRN-202611-0001', 'আমার দোকান', 'CH-1', 'PO-202611-0001', 'ডাল', 'ভাঙা', 'পণ্য গ্রহণ রশিদ'].forEach((s) => expect(html).toContain(s));
    expect(html).toContain('&lt;রহিম&gt;');
    expect(html).not.toContain('<রহিম>');
  });

  it('lists the notes and opens one to read and print', async () => {
    const calls = api();
    const print = jest.fn();
    render(<GoodsReceiptsTab api={calls} print={print} />);
    const row = await screen.findByRole('row', { name: /GRN-202611-0001/ });
    expect(within(row).getByText('CH-1')).toBeInTheDocument();
    await userEvent.click(within(row).getByRole('button', { name: 'দেখুন: GRN-202611-0001' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('ভাঙা')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'প্রিন্ট করুন' }));
    expect(print).toHaveBeenCalledWith(expect.stringContaining('GRN-202611-0001'));
    expect(calls.listGoodsReceipts).toHaveBeenCalledWith({});
  });

  it('can be limited to one order, and says when there are none', async () => {
    const calls = api({ listGoodsReceipts: jest.fn().mockResolvedValue([]) });
    render(<GoodsReceiptsTab api={calls} poId="po-1" />);
    expect(await screen.findByText('এখনো কোনো গ্রহণ রশিদ নেই')).toBeInTheDocument();
    expect(calls.listGoodsReceipts).toHaveBeenCalledWith({ po_uuid: 'po-1' });
  });
});

describe('default API and the purchase page', () => {
  afterEach(() => jest.restoreAllMocks());

  it('has every call the new screens use', () => {
    ['listRequisitions', 'getRequisition', 'createRequisition', 'decideRequisition', 'convertRequisition', 'listSuppliers', 'listWarehouses', 'listProducts']
      .forEach((fn) => expect(typeof defaultRequisitionApi[fn]).toBe('function'));
    ['listGoodsReceipts', 'getGoodsReceipt'].forEach((fn) => expect(typeof purchasingApi[fn]).toBe('function'));
  });

  it.each([
    ['listRequisitions', [], 'get', '/purchasing/requisitions'],
    ['getRequisition', ['r-1'], 'get', '/purchasing/requisitions/r-1'],
    ['createRequisition', [{}], 'post', '/purchasing/requisitions'],
    ['decideRequisition', ['r-1', 'approve', {}], 'post', '/purchasing/requisitions/r-1/approve'],
    ['convertRequisition', ['r-1', {}], 'post', '/purchasing/requisitions/r-1/convert'],
    ['listGoodsReceipts', [], 'get', '/purchasing/goods-receipts'],
    ['getGoodsReceipt', ['g-1'], 'get', '/purchasing/goods-receipts/g-1'],
  ])('%s calls its endpoint', async (name, args, method, path) => {
    const spy = jest.spyOn(axios, method).mockResolvedValue({ data: { success: true, data: { ok: true } } });
    await expect(purchasingApi[name](...args)).resolves.toEqual({ ok: true });
    expect(spy.mock.calls[0][0].endsWith(path)).toBe(true);
  });

  it('has tabs for requisitions and goods received notes', async () => {
    jest.spyOn(purchasingApi, 'listPurchaseOrders').mockResolvedValue([]);
    const list = jest.spyOn(defaultRequisitionApi, 'listRequisitions').mockResolvedValue([]);
    const notes = jest.spyOn(purchasingApi, 'listGoodsReceipts').mockResolvedValue([]);
    render(<PurchasePage />);
    await userEvent.click(screen.getByRole('tab', { name: 'চাহিদাপত্র' }));
    expect(await screen.findByText('কোনো চাহিদাপত্র নেই')).toBeInTheDocument();
    expect(list).toHaveBeenCalled();
    await userEvent.click(screen.getByRole('tab', { name: 'গ্রহণ রশিদ' }));
    expect(await screen.findByText('এখনো কোনো গ্রহণ রশিদ নেই')).toBeInTheDocument();
    expect(notes).toHaveBeenCalled();
  });
});
