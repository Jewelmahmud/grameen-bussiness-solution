/**
 * Phase 5 S7: the header bell (live alerts) and the header search, and list pages that open at what was found.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import NotificationBell from '../NotificationBell';
import HeaderSearch from '../HeaderSearch';
import { canSearch, searchOptions } from '../searchData';
import SalesListPage from '../../pages/inventory/SalesListPage';
import ContactsPage from '../../pages/inventory/ContactsPage';
import ProductsPage from '../../pages/inventory/ProductsPage';
import PurchasePage from '../../pages/inventory/PurchasePage';
import {
  alertApi, attachmentApi, businessSettingsApi, catalogApi, customerApi, purchasingApi, salesApi, settingsApi,
} from '../../services/ErpApiService';

jest.setTimeout(20000);
afterEach(() => jest.restoreAllMocks());

const Where = () => { const l = useLocation(); return <div data-testid="where">{`${l.pathname}${l.search}`}</div>; };
const inRouter = (ui, at = '/') => render(
  <MemoryRouter initialEntries={[at]}>
    {ui}
    <Routes><Route path="*" element={<Where />} /></Routes>
  </MemoryRouter>,
);

const ALERTS = {
  total: 3,
  failed: [],
  items: [
    { type: 'low_stock', title: 'স্টক কম', count: 2, samples: ['চাল (২)', 'ডাল (০)'], path: '/business/dashboard/stock?tab=reports' },
    { type: 'approvals', title: 'অনুমোদনের অপেক্ষায়', count: 1, samples: ['ভাড়া'], path: '/business/dashboard/approvals' },
  ],
};

describe('the default API', () => {
  it('asks the alerts route', async () => {
    const get = jest.spyOn(axios, 'get').mockResolvedValue({ data: { data: ALERTS } });
    await expect(alertApi.list()).resolves.toEqual(ALERTS);
    expect(get.mock.calls[0][0]).toMatch(/\/alerts$/);
  });
});

describe('NotificationBell', () => {
  it('shows how many things wait and opens the page of the one chosen', async () => {
    const api = { list: jest.fn().mockResolvedValue(ALERTS) };
    inRouter(<NotificationBell api={api} />);

    const bell = await screen.findByRole('button', { name: 'বিজ্ঞপ্তি: ৩' });
    await userEvent.click(bell);
    expect(await screen.findByText('চাল (২), ডাল (০)')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('menuitem', { name: /স্টক কম/ }));

    expect(screen.getByTestId('where')).toHaveTextContent('/business/dashboard/stock?tab=reports');
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  });

  it('asks again each time it is opened', async () => {
    const api = { list: jest.fn().mockResolvedValue({ total: 0, items: [], failed: [] }) };
    inRouter(<NotificationBell api={api} />);
    await waitFor(() => expect(api.list).toHaveBeenCalledTimes(1));
    await userEvent.click(screen.getByRole('button', { name: 'বিজ্ঞপ্তি' }));
    expect(await screen.findByText('কোনো বিজ্ঞপ্তি নেই')).toBeInTheDocument();
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it('says when some of it could not be read', async () => {
    const api = { list: jest.fn().mockResolvedValue({ ...ALERTS, failed: ['supplier_due'] }) };
    inRouter(<NotificationBell api={api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'বিজ্ঞপ্তি: ৩' }));
    expect(await screen.findByText('কিছু তথ্য আনা যায়নি')).toBeInTheDocument();
  });

  it('does not appear for someone the server refuses', async () => {
    const api = { list: jest.fn().mockRejectedValue({ response: { status: 403 } }) };
    inRouter(<NotificationBell api={api} />);
    await waitFor(() => expect(screen.queryByRole('button', { name: /বিজ্ঞপ্তি/ })).not.toBeInTheDocument());
  });

  it('keeps the bell when the server cannot be reached', async () => {
    const api = { list: jest.fn().mockRejectedValue(new Error('offline')) };
    inRouter(<NotificationBell api={api} />);
    await userEvent.click(screen.getByRole('button', { name: 'বিজ্ঞপ্তি' }));
    expect(await screen.findByText('বিজ্ঞপ্তি আনা যায়নি')).toBeInTheDocument();
  });
});

const FOUND = {
  products: [{ product_uuid: 'p1', name: 'Test Phone X1', sku: 'TP-1', selling_price: '15000' }],
  customers: [{ customer_uuid: 'c1', name: 'করিম', phone: '01999000555' }],
  suppliers: [{ supplier_uuid: 's1', name: 'আলম ট্রেডার্স', phone: '01700000000' }],
  orders: [
    { order_uuid: 'o1', order_number: 'POS-1', sale_type: 'pos', total_amount: '100' },
    { order_uuid: 'o2', order_number: 'PRO-1', sale_type: 'proforma', total_amount: '50' },
    { order_uuid: 'o3', order_number: 'SO-1', sale_type: 'sales_order', total_amount: '60' },
    { order_uuid: 'o4', order_number: 'QTN-1', sale_type: 'quotation', total_amount: '70' },
  ],
};

describe('search results', () => {
  it('point at the page that shows each thing', () => {
    expect(searchOptions(FOUND).map((o) => [o.group, o.label, o.path])).toEqual([
      ['পণ্য', 'Test Phone X1', '/business/dashboard/products?q=Test%20Phone%20X1'],
      ['ক্রেতা', 'করিম', '/business/dashboard/contacts?q=01999000555'],
      ['সরবরাহকারী', 'আলম ট্রেডার্স', `/business/dashboard/contacts?q=${encodeURIComponent('আলম ট্রেডার্স')}`],
      ['বিক্রয় ও ডকুমেন্ট', 'POS-1', '/business/dashboard/sales?q=POS-1&invoice=o1'],
      ['বিক্রয় ও ডকুমেন্ট', 'PRO-1', '/business/dashboard/sales?tab=proformas'],
      ['বিক্রয় ও ডকুমেন্ট', 'SO-1', '/business/dashboard/sales?tab=orders'],
      ['বিক্রয় ও ডকুমেন্ট', 'QTN-1', '/business/dashboard/sales?tab=quotations'],
    ]);
    expect(searchOptions(null)).toEqual([]);
  });

  it('is offered only to someone who may read reports in their plan', () => {
    expect(canSearch(null)).toBe(true);
    expect(canSearch({ features: ['sales'] })).toBe(false);
    expect(canSearch({ features: ['reports'] })).toBe(true);
    expect(canSearch({ features: ['reports'], member: { role: 'cashier', permissions: { sales: ['read'] } } })).toBe(false);
    expect(canSearch({ features: ['reports'], member: { role: 'manager', permissions: { reports: ['read'] } } })).toBe(true);
  });
});

describe('HeaderSearch', () => {
  it('searches as the user types and opens what is chosen', async () => {
    const api = { globalSearch: jest.fn().mockResolvedValue(FOUND) };
    inRouter(<HeaderSearch api={api} delay={0} />);
    const box = screen.getByRole('combobox', { name: 'খুঁজুন' });

    await userEvent.type(box, 'ক');
    expect(api.globalSearch).not.toHaveBeenCalled();
    await userEvent.type(box, 'র');
    await userEvent.click(await screen.findByRole('option', { name: /করিম/ }));

    expect(api.globalSearch).toHaveBeenLastCalledWith('কর');
    expect(screen.getByTestId('where')).toHaveTextContent('/business/dashboard/contacts?q=01999000555');
    expect(box).toHaveValue('');
  });

  it('says when nothing is found or the search fails', async () => {
    const api = { globalSearch: jest.fn().mockResolvedValueOnce({}).mockRejectedValue(new Error('x')) };
    inRouter(<HeaderSearch api={api} delay={0} />);
    const box = screen.getByRole('combobox', { name: 'খুঁজুন' });
    await userEvent.type(box, 'zz');
    expect(await screen.findByText('কিছু পাওয়া যায়নি')).toBeInTheDocument();
    await userEvent.type(box, 'q');
    expect(await screen.findByText('খোঁজা যায়নি')).toBeInTheDocument();
  });
});

describe('pages open at what the address says', () => {
  it('the sales list searches the number and opens that invoice', async () => {
    jest.spyOn(salesApi, 'listSales').mockResolvedValue([
      { order_uuid: 'o1', order_number: 'POS-1', total_amount: '100', status: 'completed', sale_type: 'pos' },
      { order_uuid: 'o9', order_number: 'POS-9', total_amount: '900', status: 'completed', sale_type: 'pos' },
    ]);
    const getSale = jest.spyOn(salesApi, 'getSale').mockResolvedValue({ order_uuid: 'o1', order_number: 'POS-1', items: [] });
    jest.spyOn(attachmentApi, 'list').mockResolvedValue([]);
    jest.spyOn(settingsApi, 'getBusinessProfile').mockResolvedValue({});
    jest.spyOn(settingsApi, 'getTenantSettings').mockResolvedValue({});
    jest.spyOn(businessSettingsApi, 'get').mockResolvedValue({});
    render(<MemoryRouter initialEntries={['/s?q=POS-1&invoice=o1']}><SalesListPage /></MemoryRouter>);

    expect(await screen.findByTitle('ইনভয়েস প্রিভিউ')).toBeInTheDocument();
    expect(getSale).toHaveBeenCalledWith('o1');
    expect(screen.getByDisplayValue('POS-1')).toBeInTheDocument();
    expect(screen.queryByText('POS-9')).not.toBeInTheDocument();
  });

  it('the sales list opens the asked tab, also when already on the page', async () => {
    jest.spyOn(salesApi, 'listSales').mockResolvedValue([]);
    jest.spyOn(salesApi, 'listProformas').mockResolvedValue([]);
    jest.spyOn(salesApi, 'listSalesOrders').mockResolvedValue([]);
    const Go = () => { const go = useNavigate(); return <button type="button" onClick={() => go('/s?tab=orders')}>go</button>; };
    render(<MemoryRouter initialEntries={['/s?tab=proformas']}><Go /><SalesListPage /></MemoryRouter>);
    expect(await screen.findByRole('tab', { name: 'প্রোফর্মা', selected: true })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'go' }));
    expect(await screen.findByRole('tab', { name: 'সেলস অর্ডার', selected: true })).toBeInTheDocument();
  });

  it('contacts shows the searched person, reading up to 500 customers', async () => {
    const list = jest.spyOn(customerApi, 'listCustomers').mockResolvedValue([
      { user_uuid: 'c1', name: 'করিম', phone: '01999000555' }, { user_uuid: 'c2', name: 'রহিম', phone: '01888000555' },
    ]);
    jest.spyOn(purchasingApi, 'listSuppliers').mockResolvedValue({ items: [] });
    render(<MemoryRouter initialEntries={['/c?q=01999000555']}><ContactsPage /></MemoryRouter>);
    expect(await screen.findByText('করিম')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('রহিম')).not.toBeInTheDocument());
    expect(list).toHaveBeenCalledWith({ limit: 500 });
  });

  it('products shows the searched product even beyond the first page of the catalog', async () => {
    const first = Array.from({ length: 100 }, (_, i) => ({ product_uuid: `p${i}`, name: `পণ্য ${i}`, sku: `S-${i}` }));
    jest.spyOn(catalogApi, 'listProducts').mockImplementation(async ({ page } = {}) => (page === 1 ? first : [{ product_uuid: 'last', name: 'শেষ পণ্য', sku: 'LAST' }]));
    jest.spyOn(catalogApi, 'listCategories').mockResolvedValue([]);
    jest.spyOn(catalogApi, 'listUnits').mockResolvedValue([]);
    render(<MemoryRouter initialEntries={['/p?q=LAST']}><ProductsPage /></MemoryRouter>);
    expect(await screen.findByText('শেষ পণ্য')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('পণ্য 0')).not.toBeInTheDocument());
  });

  it('purchasing opens the supplier dues tab', async () => {
    jest.spyOn(purchasingApi, 'listPurchaseOrders').mockResolvedValue([]);
    jest.spyOn(purchasingApi, 'getSupplierBalances').mockResolvedValue({ items: [], totals: {} });
    render(<MemoryRouter initialEntries={['/p?tab=payables']}><PurchasePage /></MemoryRouter>);
    expect(await screen.findByRole('tab', { name: 'সরবরাহকারী দেনা ও বকেয়া', selected: true })).toBeInTheDocument();
  });
});
