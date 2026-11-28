import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  normalizeDueRow, normalizeStatement, buildCollectPayload, collectProblem, eventLabel, buildCustomerPayload, customerProblem,
} from '../halkhataData';
import CollectDueDialog from '../CollectDueDialog';
import CreditCustomerPicker from '../CreditCustomerPicker';
import HalkhataPage from '../HalkhataPage';
import { financeApi, customerApi } from '../../services/ErpApiService';
import { buildPosSalePayload } from '../../pos/posCheckout';

const C = '99999999-9999-4999-8999-999999999999';
// Shapes exactly as the backend returns them.
const dueRow = (over = {}) => ({
  id: C, customer_uuid: C, name: 'রহিম মিয়া', phone: '01712345678', customer_code: 'CUS-00001',
  due: 1500.5, credit_limit: 5000, last_payment: '2026-11-20', ...over,
});
const statement = {
  start: '2026-11-01', end: '2026-11-21',
  customer: { customer_uuid: C, name: 'রহিম মিয়া', phone: '01712345678', customer_code: 'CUS-00001', credit_limit: 5000, opening_due: 100 },
  opening: 100,
  lines: [
    { date: '2026-11-02', kind: 'credit_sale', ref: 'POS-261102-11111', charge: 2000, credit: 0, due: 2100 },
    { date: '2026-11-05', kind: 'sale_return', ref: 'RET-1', charge: 0, credit: 100, due: 2000 },
    { date: '2026-11-10', kind: 'collection', ref: 'PAY-202611-0004', charge: 0, credit: 499.5, due: 1500.5 },
  ],
  totals: { charges: 2000, credits: 599.5 }, closing: 1500.5,
};
const customerRow = (over = {}) => ({
  user_uuid: C, customer_code: 'CUS-00001', name: 'রহিম মিয়া', phone: '01712345678', email: null,
  credit_limit: '5000.00', opening_due: '100.00', is_active: true, ...over,
});

const amount = (n) => new RegExp(`${Number(n).toLocaleString('bn-BD')}|${Number(n).toLocaleString('en-US')}`);

// ── Data ─────────────────────────────────────────────────────────────────────
describe('halkhata data', () => {
  it('maps a dues row', () => {
    expect(normalizeDueRow(dueRow())).toEqual({
      id: C, name: 'রহিম মিয়া', phone: '01712345678', code: 'CUS-00001', due: 1500.5, creditLimit: 5000, lastPayment: '2026-11-20',
    });
    expect(normalizeDueRow(dueRow({ last_payment: null, credit_limit: 0 }))).toMatchObject({ lastPayment: '', creditLimit: 0 });
  });

  it('labels statement lines', () => {
    expect(eventLabel('credit_sale')).toBe('বাকিতে বিক্রয়');
    expect(eventLabel('sale_return')).toBe('ফেরত');
    expect(eventLabel('collection')).toBe('আদায়');
  });

  it('maps a statement', () => {
    const st = normalizeStatement(statement);
    expect(st).toMatchObject({ opening: 100, closing: 1500.5, totals: { charges: 2000, credits: 599.5 } });
    expect(st.lines[2]).toEqual({ date: '2026-11-10', kind: 'collection', ref: 'PAY-202611-0004', charge: 0, credit: 499.5, due: 1500.5 });
    expect(st.customer).toMatchObject({ name: 'রহিম মিয়া', phone: '01712345678' });
  });

  it('collect: mirrors the server (amount > 0, at most the due) and builds the body', () => {
    expect(collectProblem({ amount: '', due: 100 })).toMatch(/পরিমাণ/);
    expect(collectProblem({ amount: '0', due: 100 })).toMatch(/পরিমাণ/);
    expect(collectProblem({ amount: '100.01', due: 100 })).toMatch(/বাকির চেয়ে বেশি/);
    expect(collectProblem({ amount: '100', due: 100 })).toBeNull();
    expect(buildCollectPayload({ customerId: C, amount: '250', method: 'mobile_banking', date: '2026-11-21', reference: ' TX9 ', note: '' }))
      .toEqual({ customer_uuid: C, amount: 250, method: 'mobile_banking', payment_date: '2026-11-21', transaction_id: 'TX9' });
  });

  it('new customer: name required, phone digits, money >= 0', () => {
    expect(customerProblem({ name: ' ', phone: '' })).toMatch(/নাম/);
    expect(customerProblem({ name: 'রহিম', phone: '0171' })).toMatch(/ফোন/);
    expect(customerProblem({ name: 'রহিম', phone: '01712345678', openingDue: '-1' })).toMatch(/আগের বাকি/);
    expect(customerProblem({ name: 'রহিম', phone: '01712345678', creditLimit: 'x' })).toMatch(/সীমা/);
    expect(customerProblem({ name: 'রহিম', phone: '01712-345678' })).toBeNull();
    expect(buildCustomerPayload({ name: ' রহিম ', phone: ' 01712345678 ', openingDue: '300', creditLimit: '' }))
      .toEqual({ name: 'রহিম', phone: '01712345678', opening_due: 300 });
  });
});

// ── POS payload ──────────────────────────────────────────────────────────────
describe('POS credit sale payload', () => {
  const cart = [{ id: 'p-1', price: 100, quantity: 2 }];
  it('sends halkhata with the customer id', () => {
    const body = buildPosSalePayload({ cart, discountAmount: 0, paymentMethod: 'halkhata', clientUuid: 'x', creditCustomerId: C });
    expect(body.payment_method).toBe('halkhata');
    expect(body.customer_uuid).toBe(C);
  });
  it('a cash sale sends no customer id', () => {
    const body = buildPosSalePayload({ cart, discountAmount: 0, paymentMethod: 'cash', clientUuid: 'x', creditCustomerId: C });
    expect(body.payment_method).toBe('cash');
    expect(body.customer_uuid).toBeUndefined();
  });
});

// ── Collect dialog ───────────────────────────────────────────────────────────
describe('CollectDueDialog', () => {
  const customer = normalizeDueRow(dueRow());
  const make = () => ({ collectDue: jest.fn().mockResolvedValue({ payment_number: 'PAY-202611-0005', new_due: 1000.5 }) });

  it('starts at the whole due, caps at it, and collects with method and reference', async () => {
    const api = make();
    const onSaved = jest.fn();
    render(<CollectDueDialog customer={customer} api={api} onClose={() => {}} onSaved={onSaved} />);
    const field = screen.getByLabelText('আদায়ের পরিমাণ');
    expect(field).toHaveValue(1500.5);
    await userEvent.clear(field);
    await userEvent.type(field, '1600');
    expect(screen.getByRole('button', { name: 'আদায় করুন' })).toBeDisabled();
    expect(screen.getByText(/বাকির চেয়ে বেশি/)).toBeInTheDocument();
    await userEvent.clear(field);
    await userEvent.type(field, '500');
    await userEvent.selectOptions(screen.getByLabelText('পদ্ধতি'), 'mobile_banking');
    await userEvent.type(screen.getByLabelText('রেফারেন্স (ঐচ্ছিক)'), 'TX9');
    await userEvent.click(screen.getByRole('button', { name: 'আদায় করুন' }));
    await waitFor(() => expect(api.collectDue).toHaveBeenCalledWith(expect.objectContaining({
      customer_uuid: C, amount: 500, method: 'mobile_banking', transaction_id: 'TX9',
    })));
    expect(onSaved).toHaveBeenCalledWith({ payment_number: 'PAY-202611-0005', new_due: 1000.5 });
  });

  it('shows the server message when refused', async () => {
    const api = { collectDue: jest.fn().mockRejectedValue({ response: { data: { message: 'এই গ্রাহকের কোনো বাকি নেই' } } }) };
    render(<CollectDueDialog customer={customer} api={api} onClose={() => {}} onSaved={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'আদায় করুন' }));
    expect(await screen.findByText('এই গ্রাহকের কোনো বাকি নেই')).toBeInTheDocument();
  });
});

// ── POS customer picker ──────────────────────────────────────────────────────
describe('CreditCustomerPicker', () => {
  const make = (over = {}) => ({
    listCustomers: jest.fn().mockResolvedValue([customerRow()]),
    getCustomer: jest.fn().mockResolvedValue({ ...customerRow(), due: '1500.50' }),
    createCustomer: jest.fn().mockResolvedValue(customerRow({ user_uuid: 'new-1', name: 'করিম', phone: '01811111111', credit_limit: '0' })),
    ...over,
  });

  it('finds a customer by phone and shows their due and limit', async () => {
    const api = make();
    const onChange = jest.fn();
    render(<CreditCustomerPicker value={null} onChange={onChange} api={api} />);
    await userEvent.type(screen.getByLabelText('গ্রাহকের ফোন'), '01712-345678');
    await userEvent.click(screen.getByRole('button', { name: 'খুঁজুন' }));
    await waitFor(() => expect(api.listCustomers).toHaveBeenCalledWith({ phone: '01712345678' }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ id: C, name: 'রহিম মিয়া', due: 1500.5, creditLimit: 5000 })));
  });

  it('shows the chosen customer with due and limit, and can change', async () => {
    const onChange = jest.fn();
    render(<CreditCustomerPicker value={{ id: C, name: 'রহিম মিয়া', phone: '01712345678', due: 1500.5, creditLimit: 5000 }} onChange={onChange} api={make()} />);
    expect(screen.getByText(/রহিম মিয়া/)).toBeInTheDocument();
    expect(screen.getByTestId('picked-customer')).toHaveTextContent(amount(1500.5));
    await userEvent.click(screen.getByRole('button', { name: 'বদলান' }));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('no customer with that phone: adds a new one by name and selects them', async () => {
    const api = make({ listCustomers: jest.fn().mockResolvedValue([]) });
    const onChange = jest.fn();
    render(<CreditCustomerPicker value={null} onChange={onChange} api={api} />);
    await userEvent.type(screen.getByLabelText('গ্রাহকের ফোন'), '01811111111');
    await userEvent.click(screen.getByRole('button', { name: 'খুঁজুন' }));
    expect(await screen.findByText(/এই ফোনে কোনো গ্রাহক নেই/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('নতুন গ্রাহকের নাম'), 'করিম');
    await userEvent.click(screen.getByRole('button', { name: 'গ্রাহক যোগ করুন' }));
    await waitFor(() => expect(api.createCustomer).toHaveBeenCalledWith({ name: 'করিম', phone: '01811111111' }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ id: 'new-1', name: 'করিম', due: 0 })));
  });
});

// ── Page ─────────────────────────────────────────────────────────────────────
describe('HalkhataPage', () => {
  const make = (over = {}) => ({
    listHalkhata: jest.fn().mockResolvedValue([dueRow(), dueRow({ id: 'c-2', customer_uuid: 'c-2', name: 'করিম', due: 499.5, phone: '01811111111' })]),
    collectDue: jest.fn().mockResolvedValue({ payment_number: 'PAY-1', new_due: 0 }),
    getDueStatement: jest.fn().mockResolvedValue(statement),
    createCustomer: jest.fn().mockResolvedValue(customerRow()),
    ...over,
  });

  it('shows the total due, the customer count and every customer with what they owe', async () => {
    render(<HalkhataPage api={make()} />);
    expect(await screen.findByText('রহিম মিয়া')).toBeInTheDocument();
    expect(screen.getByTestId('total-due')).toHaveTextContent(amount(2000));
    expect(screen.getByTestId('customer-count')).toHaveTextContent(/2|২/);
    const row = screen.getByRole('row', { name: /রহিম মিয়া/ });
    expect(within(row).getByText(amount(1500.5))).toBeInTheDocument();
  });

  it('searches on the server', async () => {
    const api = make();
    render(<HalkhataPage api={api} />);
    await screen.findByText('রহিম মিয়া');
    await userEvent.type(screen.getByLabelText('খুঁজুন (নাম, ফোন, কোড)'), 'করিম');
    await waitFor(() => expect(api.listHalkhata).toHaveBeenLastCalledWith({ search: 'করিম' }));
  });

  it('collects from a customer and reloads the list', async () => {
    const api = make();
    render(<HalkhataPage api={api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'আদায়: রহিম মিয়া' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'আদায় করুন' }));
    await waitFor(() => expect(api.collectDue).toHaveBeenCalledWith(expect.objectContaining({ customer_uuid: C, amount: 1500.5 })));
    await waitFor(() => expect(api.listHalkhata).toHaveBeenCalledTimes(2));
  });

  it('opens a customer\'s statement with running due', async () => {
    const api = make();
    render(<HalkhataPage api={api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'হিসাব: রহিম মিয়া' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('PAY-202611-0004')).toBeInTheDocument();
    expect(api.getDueStatement).toHaveBeenCalledWith(C, { start_date: expect.any(String), end_date: expect.any(String) });
    expect(within(dialog).getByTestId('statement-closing')).toHaveTextContent(amount(1500.5));
    expect(within(dialog).getByText('বাকিতে বিক্রয়')).toBeInTheDocument();
  });

  it('adds a customer with an earlier due', async () => {
    const api = make();
    render(<HalkhataPage api={api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'নতুন গ্রাহক' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('নাম'), 'জামাল');
    await userEvent.type(within(dialog).getByLabelText('ফোন'), '01911111111');
    await userEvent.type(within(dialog).getByLabelText('আগের বাকি (৳)'), '750');
    await userEvent.type(within(dialog).getByLabelText('বাকির সীমা (৳, 0 = সীমা নেই)'), '3000');
    await userEvent.click(within(dialog).getByRole('button', { name: 'গ্রাহক যোগ করুন' }));
    await waitFor(() => expect(api.createCustomer).toHaveBeenCalledWith({ name: 'জামাল', phone: '01911111111', opening_due: 750, credit_limit: 3000 }));
  });

  it('empty state', async () => {
    render(<HalkhataPage api={make({ listHalkhata: jest.fn().mockResolvedValue([]) })} />);
    expect(await screen.findByText('কোনো গ্রাহকের বাকি নেই')).toBeInTheDocument();
  });

  it('shows the server message when the list cannot load', async () => {
    render(<HalkhataPage api={make({ listHalkhata: jest.fn().mockRejectedValue({ response: { data: { message: 'এই প্যাকেজে হালখাতা নেই' } } }) })} />);
    expect(await screen.findByText('এই প্যাকেজে হালখাতা নেই')).toBeInTheDocument();
  });
});

describe('real clients have what the screens call', () => {
  it.each(['listHalkhata', 'collectDue', 'getDueStatement'])('financeApi.%s', (fn) => expect(typeof financeApi[fn]).toBe('function'));
  it.each(['listCustomers', 'getCustomer', 'createCustomer'])('customerApi.%s', (fn) => expect(typeof customerApi[fn]).toBe('function'));
});
