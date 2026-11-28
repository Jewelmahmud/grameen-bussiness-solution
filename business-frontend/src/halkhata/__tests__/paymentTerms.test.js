/**
 * Payment terms and due dates: entering them in the POS, a new purchase and a new customer.
 * Design: docs/superpowers/specs/2026-11-26-due-dates-payment-terms-design.md
 */
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { termProblem, termValue, defaultDueDate } from '../paymentTerms';
import { buildCustomerPayload, customerProblem, pickedCustomer } from '../halkhataData';
import CreditCustomerPicker from '../CreditCustomerPicker';
import HalkhataPage from '../HalkhataPage';
import NewPurchaseDialog from '../../purchasing/NewPurchaseDialog';
import { buildPurchasePayload } from '../../purchasing/purchaseData';
import { buildPosSalePayload } from '../../pos/posCheckout';
import { usePosCheckout } from '../../pos/usePos';
import { todayInDhaka } from '../../finance/financeData';

const CART = [{ id: 'p-1', price: 100, quantity: 1 }];
const sale = (extra) => buildPosSalePayload({ cart: CART, discountAmount: 0, paymentMethod: 'halkhata', creditCustomerId: 'c-1', ...extra });

describe('rules the screens mirror', () => {
  it('counts a term from a date', () => {
    expect(defaultDueDate(15, '2026-02-20')).toBe('2026-03-07');
    expect(defaultDueDate(0, '2026-11-26')).toBe('2026-11-26');
    expect(defaultDueDate(null, '2026-11-26')).toBe('');
    expect(defaultDueDate(undefined)).toBe('');
    expect(defaultDueDate(0)).toBe(todayInDhaka());
  });

  it('accepts an empty term or whole days from 0 to 365', () => {
    ['', null, undefined, '0', '15', 365].forEach((v) => expect(termProblem(v)).toBeNull());
    ['15.5', '-1', '366', 'abc'].forEach((v) => expect(typeof termProblem(v)).toBe('string'));
    expect(termValue('')).toBeNull();
    expect(termValue('7')).toBe(7);
  });

  it('puts a term on a new customer only when filled, and refuses a bad one', () => {
    const base = { name: 'জামাল', phone: '01911111111' };
    expect(buildCustomerPayload({ ...base, termDays: '' })).not.toHaveProperty('payment_terms_days');
    expect(buildCustomerPayload({ ...base, termDays: '0' }).payment_terms_days).toBe(0);
    expect(customerProblem({ ...base, termDays: '400' })).toMatch(/মেয়াদ/);
  });

  it('keeps the customer term with the picked customer', () => {
    expect(pickedCustomer({ user_uuid: 'c-1', payment_terms_days: 7 }, 0).termDays).toBe(7);
    expect(pickedCustomer({ user_uuid: 'c-1' }, 0).termDays).toBeNull();
  });

  it('sends a due date only when one was entered, and only for a credit sale', () => {
    expect(sale({})).not.toHaveProperty('due_date');
    expect(sale({ creditDueDate: '' })).not.toHaveProperty('due_date');
    expect(sale({ creditDueDate: '2026-12-01' }).due_date).toBe('2026-12-01');
    expect(sale({ paymentMethod: 'cash', creditDueDate: '2026-12-01' })).not.toHaveProperty('due_date');
    const po = { supplierUuid: 's-1', warehouseUuid: 'w-1', lines: [], notes: '' };
    expect(buildPurchasePayload(po)).not.toHaveProperty('due_date');
    expect(buildPurchasePayload({ ...po, dueDate: '2026-12-01' }).due_date).toBe('2026-12-01');
  });

  it('the POS checkout passes the entered date to the server', async () => {
    const api = { createPosSale: jest.fn().mockResolvedValue({}) };
    let checkout;
    const Probe = () => { checkout = usePosCheckout(api); return null; };
    render(<Probe />);
    await waitFor(() => expect(checkout).toBeDefined());
    await require('react-dom/test-utils').act(() => checkout.submit({
      cart: CART, discountAmount: 0, paymentMethod: 'halkhata', creditCustomerId: 'c-1', creditDueDate: '2026-12-01',
    }));
    expect(api.createPosSale).toHaveBeenCalledWith(expect.objectContaining({ due_date: '2026-12-01' }));
  });
});

describe('CreditCustomerPicker: due date', () => {
  const picked = { id: 'c-1', name: 'রহিম', phone: '01712345678', due: 0, creditLimit: 0, termDays: 15 };

  it("shows the date the customer's term gives, without choosing it for the server", () => {
    const onChange = jest.fn();
    render(<CreditCustomerPicker value={picked} onChange={onChange} api={{}} />);
    expect(screen.getByLabelText('বাকি পরিশোধের তারিখ')).toHaveValue(defaultDueDate(15));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('hands an edited date to the sale', () => {
    const onChange = jest.fn();
    render(<CreditCustomerPicker value={picked} onChange={onChange} api={{}} />);
    fireEvent.change(screen.getByLabelText('বাকি পরিশোধের তারিখ'), { target: { value: '2027-01-31' } });
    expect(onChange).toHaveBeenCalledWith({ ...picked, dueDate: '2027-01-31' });
  });

  it('is empty for a customer without a term', () => {
    render(<CreditCustomerPicker value={{ ...picked, termDays: null }} onChange={() => {}} api={{}} />);
    expect(screen.getByLabelText('বাকি পরিশোধের তারিখ')).toHaveValue('');
  });
});

describe('NewPurchaseDialog: due date', () => {
  const make = () => ({
    listSuppliers: jest.fn().mockResolvedValue({ items: [{ supplier_uuid: 's-1', name: 'রহিম ট্রেডার্স', payment_terms_days: 30 }] }),
    listWarehouses: jest.fn().mockResolvedValue([{ warehouse_uuid: 'w-1', name: 'প্রধান গুদাম' }]),
    listProducts: jest.fn().mockResolvedValue([{ product_uuid: 'p-1', name: 'ডাল' }]),
    createPurchaseOrder: jest.fn().mockResolvedValue({}),
  });
  const fill = async () => {
    await screen.findByRole('option', { name: 'রহিম ট্রেডার্স' });
    await userEvent.selectOptions(screen.getByLabelText('সরবরাহকারী'), 's-1');
    await userEvent.selectOptions(screen.getByLabelText('পণ্য'), 'p-1');
    await userEvent.type(screen.getByLabelText('পরিমাণ'), '5');
  };
  const submit = () => userEvent.click(screen.getByRole('button', { name: 'ক্রয় তৈরি করুন' }));

  it("shows the supplier's term date and leaves it to the server when untouched", async () => {
    const api = make();
    render(<NewPurchaseDialog open api={api} onClose={() => {}} onCreated={() => {}} />);
    await fill();
    expect(screen.getByLabelText('পরিশোধের তারিখ')).toHaveValue(defaultDueDate(30));
    await submit();
    await waitFor(() => expect(api.createPurchaseOrder).toHaveBeenCalled());
    expect(api.createPurchaseOrder.mock.calls[0][0]).not.toHaveProperty('due_date');
  });

  it('sends an edited date', async () => {
    const api = make();
    render(<NewPurchaseDialog open api={api} onClose={() => {}} onCreated={() => {}} />);
    await fill();
    fireEvent.change(screen.getByLabelText('পরিশোধের তারিখ'), { target: { value: '2027-01-31' } });
    await submit();
    await waitFor(() => expect(api.createPurchaseOrder).toHaveBeenCalledWith(expect.objectContaining({ due_date: '2027-01-31' })));
  });
});

describe('HalkhataPage: new customer term', () => {
  it('saves the term typed in the new customer dialog', async () => {
    const api = {
      listHalkhata: jest.fn().mockResolvedValue([]),
      createCustomer: jest.fn().mockResolvedValue({}),
    };
    render(<HalkhataPage api={api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'নতুন গ্রাহক' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('নাম'), 'জামাল');
    await userEvent.type(within(dialog).getByLabelText('ফোন'), '01911111111');
    await userEvent.type(within(dialog).getByLabelText('বাকির মেয়াদ (দিন)'), '15');
    await userEvent.click(within(dialog).getByRole('button', { name: 'গ্রাহক যোগ করুন' }));
    await waitFor(() => expect(api.createCustomer).toHaveBeenCalledWith({ name: 'জামাল', phone: '01911111111', payment_terms_days: 15 }));
  });
});
