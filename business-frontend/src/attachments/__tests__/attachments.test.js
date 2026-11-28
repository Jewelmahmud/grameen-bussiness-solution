/**
 * Phase 5 S8: the files panel, and the six record screens that carry it.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import AttachmentsPanel from '../AttachmentsPanel';
import InvoiceDialog from '../../sales/InvoiceDialog';
import SupplierBillsTab from '../../purchasing/SupplierBillsTab';
import ExpensesPage from '../../finance/ExpensesPage';
import ContactsPage from '../../pages/inventory/ContactsPage';
import PurchasePage from '../../pages/inventory/PurchasePage';
import { attachmentApi, customerApi, purchasingApi } from '../../services/ErpApiService';

jest.setTimeout(20000);
afterEach(() => jest.restoreAllMocks());

const FILE = { attachment_uuid: 'a1', file_name: 'রশিদ.pdf', mime_type: 'application/pdf', size_bytes: 20480, created_at: '2026-11-28T10:00:00' };
const fakeApi = (files = [FILE]) => ({
  list: jest.fn().mockResolvedValue(files),
  upload: jest.fn().mockResolvedValue({}),
  download: jest.fn().mockResolvedValue(new Blob(['x'])),
  remove: jest.fn().mockResolvedValue({}),
});
const choose = (file) => fireEvent.change(screen.getByLabelText('ফাইল যোগ করুন'), { target: { files: [file] } });
const sized = (name, type, size) => {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};

describe('the default API', () => {
  it('lists, uploads as a form, downloads bytes and deletes', async () => {
    localStorage.setItem('accessToken', 't');
    const get = jest.spyOn(axios, 'get').mockResolvedValue({ data: { data: [FILE] } });
    const post = jest.spyOn(axios, 'post').mockResolvedValue({ data: { data: FILE } });
    const del = jest.spyOn(axios, 'delete').mockResolvedValue({ data: { data: {} } });

    await expect(attachmentApi.list('sale', 'o1')).resolves.toEqual([FILE]);
    expect(get.mock.calls[0][0]).toMatch(/\/attachments$/);
    expect(get.mock.calls[0][1].params).toEqual({ entity_type: 'sale', entity_uuid: 'o1' });

    const file = new File(['%PDF-'], 'a.pdf', { type: 'application/pdf' });
    await attachmentApi.upload({ entityType: 'sale', entityUuid: 'o1', file });
    const [url, body, config] = post.mock.calls[0];
    expect(url).toMatch(/\/attachments$/);
    expect(body).toBeInstanceOf(FormData);
    expect([body.get('entity_type'), body.get('entity_uuid'), body.get('file').name]).toEqual(['sale', 'o1', 'a.pdf']);
    // A fixed Content-Type would stop the browser writing the multipart boundary.
    expect(Object.keys(config.headers).map((h) => h.toLowerCase())).not.toContain('content-type');
    expect(config.headers.Authorization).toBe('Bearer t');

    await attachmentApi.download('a1');
    expect(get.mock.calls[1][0]).toMatch(/\/attachments\/a1\/file$/);
    expect(get.mock.calls[1][1].responseType).toBe('blob');

    await attachmentApi.remove('a1');
    expect(del.mock.calls[0][0]).toMatch(/\/attachments\/a1$/);
  });
});

describe('AttachmentsPanel', () => {
  it('lists the record\'s files with their size', async () => {
    const api = fakeApi();
    render(<AttachmentsPanel entityType="expense" entityUuid="e1" api={api} />);
    expect(await screen.findByText('রশিদ.pdf')).toBeInTheDocument();
    expect(screen.getByText(/২০ কেবি/)).toBeInTheDocument();
    expect(api.list).toHaveBeenCalledWith('expense', 'e1');
  });

  it('uploads the chosen file and reads the list again', async () => {
    const api = fakeApi([]);
    render(<AttachmentsPanel entityType="expense" entityUuid="e1" api={api} />);
    expect(await screen.findByText('কোনো ফাইল নেই')).toBeInTheDocument();
    const file = sized('a.png', 'image/png', 1000);
    choose(file);
    await waitFor(() => expect(api.upload).toHaveBeenCalledWith({ entityType: 'expense', entityUuid: 'e1', file }));
    await waitFor(() => expect(api.list).toHaveBeenCalledTimes(2));
  });

  it('does not send a file over 5 MB', async () => {
    const api = fakeApi([]);
    render(<AttachmentsPanel entityType="expense" entityUuid="e1" api={api} />);
    await screen.findByText('কোনো ফাইল নেই');
    choose(sized('big.pdf', 'application/pdf', 5 * 1024 * 1024 + 1));
    expect(screen.getByText('ফাইল ৫ এমবি-র বেশি হতে পারবে না')).toBeInTheDocument();
    expect(api.upload).not.toHaveBeenCalled();
  });

  it('shows why the server refused a file', async () => {
    const api = fakeApi([]);
    api.upload.mockRejectedValue({ response: { data: { message: 'শুধু PDF, JPG, PNG বা WebP ফাইল দেওয়া যাবে' } } });
    render(<AttachmentsPanel entityType="expense" entityUuid="e1" api={api} />);
    await screen.findByText('কোনো ফাইল নেই');
    choose(sized('x.pdf', 'application/pdf', 10));
    expect(await screen.findByText('শুধু PDF, JPG, PNG বা WebP ফাইল দেওয়া যাবে')).toBeInTheDocument();
  });

  it('saves a file to the device under its own name', async () => {
    const api = fakeApi();
    const save = jest.fn();
    render(<AttachmentsPanel entityType="expense" entityUuid="e1" api={api} save={save} />);
    await userEvent.click(await screen.findByRole('button', { name: 'ডাউনলোড: রশিদ.pdf' }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(expect.any(Blob), 'রশিদ.pdf'));
    expect(api.download).toHaveBeenCalledWith('a1');
  });

  it('asks before deleting', async () => {
    const api = fakeApi();
    render(<AttachmentsPanel entityType="expense" entityUuid="e1" api={api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'মুছুন: রশিদ.pdf' }));
    expect(api.remove).not.toHaveBeenCalled();
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'ফাইল মুছুন' }));
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith('a1'));
    await waitFor(() => expect(api.list).toHaveBeenCalledTimes(2));
  });
});

describe('record screens carry the panel', () => {
  const spyList = () => jest.spyOn(attachmentApi, 'list').mockResolvedValue([]);

  it('sale: on the invoice', async () => {
    const list = spyList();
    const api = {
      sales: { getSale: jest.fn().mockResolvedValue({ order_uuid: 'o1', order_number: 'POS-1', items: [] }) },
      profile: { getBusinessProfile: jest.fn().mockResolvedValue({}), getTenantSettings: jest.fn().mockResolvedValue({}) },
      settings: { get: jest.fn().mockResolvedValue({}) },
      attachments: attachmentApi,
    };
    render(<InvoiceDialog orderUuid="o1" onClose={() => {}} api={api} />);
    expect(await screen.findByText('কোনো ফাইল নেই')).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith('sale', 'o1');
  });

  it('supplier bill: from its row', async () => {
    const list = spyList();
    const api = { listSupplierBills: jest.fn().mockResolvedValue([{ bill_uuid: 'b1', bill_number: 'INV-9', amount: 5, status: 'recorded', matches: true }]) };
    render(<SupplierBillsTab api={api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'ফাইল: INV-9' }));
    expect(await screen.findByText('কোনো ফাইল নেই')).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith('supplier_bill', 'b1');
  });

  it('expense: from its row', async () => {
    const list = spyList();
    const api = {
      listExpenses: jest.fn().mockResolvedValue([{ expense_uuid: 'e1', expense_number: 'EXP-1', amount: '50', expense_date: '2026-11-28' }]),
      listExpenseCategories: jest.fn().mockResolvedValue([]),
    };
    render(<ExpensesPage api={api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'ফাইল: EXP-1' }));
    expect(await screen.findByText('কোনো ফাইল নেই')).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith('expense', 'e1');
  });

  it.each([
    ['customer', 'করিম', 'c1'],
    ['supplier', 'আলম ট্রেডার্স', 's1'],
  ])('%s: from the contact\'s row', async (type, name, uuid) => {
    const list = spyList();
    jest.spyOn(customerApi, 'listCustomers').mockResolvedValue([{ user_uuid: 'c1', name: 'করিম' }]);
    jest.spyOn(purchasingApi, 'listSuppliers').mockResolvedValue({ items: [{ supplier_uuid: 's1', name: 'আলম ট্রেডার্স' }] });
    render(<ContactsPage />);
    await userEvent.click(await screen.findByRole('button', { name: `ফাইল: ${name}` }));
    expect(await screen.findByText('কোনো ফাইল নেই')).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith(type, uuid);
  });

  it('purchase order: in its details', async () => {
    const list = spyList();
    const order = { po_uuid: 'po1', po_number: 'PO-1', supplier_name: 'আলম', total_amount: '10', status: 'pending', purchase_date: '2026-11-28' };
    jest.spyOn(purchasingApi, 'listPurchaseOrders').mockResolvedValue([order]);
    jest.spyOn(purchasingApi, 'getPurchaseOrder').mockResolvedValue({ ...order, items: [], payments: [] });
    jest.spyOn(purchasingApi, 'listGoodsReceipts').mockResolvedValue([]);
    render(<PurchasePage />);
    const row = await screen.findByRole('row', { name: /PO-1/ });
    await userEvent.click(within(row).getByRole('button', { name: 'দেখুন' }));
    expect(await screen.findByText('কোনো ফাইল নেই')).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith('purchase_order', 'po1');
  });
});
