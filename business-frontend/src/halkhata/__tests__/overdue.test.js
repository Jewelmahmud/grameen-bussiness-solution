/**
 * Showing what is late: both ageing tabs, both statements and the purchase order detail.
 * Design: docs/superpowers/specs/2026-11-26-due-dates-payment-terms-design.md
 */
import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ReceivableAgeingTab from '../ReceivableAgeingTab';
import HalkhataPage from '../HalkhataPage';
import { money } from '../halkhataData';
import SupplierPayablesTab from '../../purchasing/SupplierPayablesTab';
import SupplierStatementDialog from '../../purchasing/SupplierStatementDialog';
import PurchasePage from '../../pages/inventory/PurchasePage';
import { purchasingApi } from '../../services/ErpApiService';
import { downloadCsv } from '../../utils/csvExport';

jest.mock('../../utils/csvExport', () => ({ downloadCsv: jest.fn() }));
// Whole pages with dialogs: slow when every suite runs at once.
jest.setTimeout(20000);

const ageing = (id, key, name, total, overdue) => ({
  [key]: id, name, phone: '', total, current: total, days_31_60: 0, days_61_90: 0, over_90: 0,
  overdue, oldest_due_date: overdue ? '2026-11-01' : null,
});
const report = (key) => ({
  items: [ageing('1', key, 'দেরি করেছে', 900, 400), ageing('2', key, 'সময় আছে', 100, 0)],
  totals: { count: 2, total: 1000, current: 1000, days_31_60: 0, days_61_90: 0, over_90: 0, overdue: 400 },
});

const tabs = [
  ['customer ageing', () => <ReceivableAgeingTab api={{ getReceivableAgeing: jest.fn().mockResolvedValue(report('customer_uuid')) }} />, 'ageing-overdue'],
  ['supplier ageing', () => <SupplierPayablesTab api={{ getSupplierBalances: jest.fn().mockResolvedValue(report('supplier_uuid')) }} />, 'payables-overdue'],
];

describe.each(tabs)('%s', (_label, element, testId) => {
  beforeEach(() => downloadCsv.mockClear());

  it('shows the late total and each late amount', async () => {
    render(element());
    const row = await screen.findByRole('row', { name: /দেরি করেছে/ });
    expect(screen.getByTestId(testId)).toHaveTextContent(money(400));
    expect(screen.getByRole('columnheader', { name: 'মেয়াদোত্তীর্ণ' })).toBeInTheDocument();
    expect(within(row).getByText(money(400))).toBeInTheDocument();
  });

  it('can show and export only the late ones', async () => {
    render(element());
    await screen.findByText('সময় আছে');
    await userEvent.click(screen.getByRole('checkbox', { name: 'শুধু মেয়াদোত্তীর্ণ' }));
    expect(screen.queryByText('সময় আছে')).not.toBeInTheDocument();
    expect(screen.getByText('দেরি করেছে')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'CSV এক্সপোর্ট' }));
    const [{ rows, columns }] = downloadCsv.mock.calls[0];
    expect(rows.map((r) => r.name)).toEqual(['দেরি করেছে']);
    expect(columns.map((c) => c.key)).toEqual(expect.arrayContaining(['overdue', 'oldest_due_date']));
  });
});

describe('statements show the due date', () => {
  it('of a credit sale', async () => {
    const api = {
      listHalkhata: jest.fn().mockResolvedValue([{ customer_uuid: 'c-1', name: 'রহিম', phone: '017', due: 100 }]),
      getDueStatement: jest.fn().mockResolvedValue({
        customer: { customer_uuid: 'c-1', name: 'রহিম' }, start: '2026-11-01', end: '2026-11-30', opening: 0, closing: 100,
        lines: [{ date: '2026-11-02', kind: 'credit_sale', ref: 'POS-1', charge: 100, credit: 0, due: 100, due_date: '2026-11-17' }],
      }),
    };
    render(<HalkhataPage api={api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'হিসাব: রহিম' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('2026-11-17')).toBeInTheDocument();
    expect(within(dialog).getByRole('columnheader', { name: 'পরিশোধের তারিখ' })).toBeInTheDocument();
  });

  it('of a purchase order', async () => {
    const api = {
      getSupplierStatement: jest.fn().mockResolvedValue({
        opening: 0, closing: 100,
        lines: [{ date: '2026-11-02', kind: 'purchase_order', ref: 'PO-1', charge: 100, credit: 0, balance: 100, due_date: '2026-11-17' }],
      }),
    };
    render(<SupplierStatementDialog supplier={{ supplier_uuid: 's-1', name: 'আলী' }} api={api} onClose={() => {}} />);
    expect(await screen.findByText('2026-11-17')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'পরিশোধের তারিখ' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'CSV এক্সপোর্ট' }));
    const [{ columns }] = downloadCsv.mock.calls[downloadCsv.mock.calls.length - 1];
    expect(columns.map((c) => c.key)).toContain('due_date');
  });
});

describe('purchase order detail', () => {
  const row = (extra) => ({
    po_uuid: 'po-1', po_number: 'PO-202611-0001', supplier_name: 'আলী', supplier_phone: '017', warehouse_name: 'গুদাম',
    purchase_date: '2026-11-02', total_amount: '100', paid_amount: '0', due_amount: '100', payable: '100', status: 'pending', ...extra,
  });
  const open = async (extra) => {
    jest.spyOn(purchasingApi, 'listPurchaseOrders').mockResolvedValue([row(extra)]);
    jest.spyOn(purchasingApi, 'getPurchaseOrder').mockResolvedValue({ ...row(extra), items: [] });
    jest.spyOn(purchasingApi, 'listPurchasePayments').mockResolvedValue([]);
    render(<PurchasePage />);
    await userEvent.click(await screen.findByRole('button', { name: 'দেখুন' }));
    return screen.findByRole('dialog');
  };
  afterEach(() => jest.restoreAllMocks());

  it('shows when it is to be paid', async () => {
    const dialog = await open({ due_date: '2026-11-17' });
    const shown = new Date('2026-11-17').toLocaleDateString('bn-BD');
    expect(within(dialog).getByText(`পরিশোধের তারিখ: ${shown}`)).toBeInTheDocument();
  });

  it('says nothing without a due date', async () => {
    const dialog = await open({ due_date: null });
    expect(within(dialog).queryByText(/পরিশোধের তারিখ/)).not.toBeInTheDocument();
  });
});
