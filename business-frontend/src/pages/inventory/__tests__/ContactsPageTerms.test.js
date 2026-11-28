/**
 * Contacts page: suppliers are listed, and customers / suppliers have a payment term.
 * Design: docs/superpowers/specs/2026-11-26-due-dates-payment-terms-design.md
 */
import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ContactsPage from '../ContactsPage';
import { customerApi, purchasingApi } from '../../../services/ErpApiService';

jest.mock('../../../services/ErpApiService', () => ({
  customerApi: { listCustomers: jest.fn(), createCustomer: jest.fn(), updateCustomer: jest.fn() },
  purchasingApi: { listSuppliers: jest.fn(), createSupplier: jest.fn(), updateSupplier: jest.fn(), deleteSupplier: jest.fn() },
}));

const SUPPLIER = { supplier_uuid: 's-1', name: 'রহিম ট্রেডার্স', phone: '01700000000', payment_terms_days: 30 };
const TERM = 'বাকির মেয়াদ (দিন)';

// A whole page with a dialog: slow when every suite runs at once.
jest.setTimeout(20000);

beforeEach(() => {
  customerApi.listCustomers.mockResolvedValue([]);
  customerApi.createCustomer.mockResolvedValue({ user_uuid: 'c-1', name: 'করিম', phone: '01811111111', payment_terms_days: 7 });
  purchasingApi.listSuppliers.mockResolvedValue({ items: [SUPPLIER], total: 1 });
  purchasingApi.updateSupplier.mockResolvedValue({ ...SUPPLIER, payment_terms_days: null });
});

const editSupplier = async () => {
  render(<ContactsPage />);
  const row = await screen.findByRole('row', { name: /রহিম ট্রেডার্স/ });
  await userEvent.click(within(row).getByRole('button', { name: 'সম্পাদনা' }));
  return screen.findByRole('dialog');
};
const save = (dialog) => userEvent.click(within(dialog).getByRole('button', { name: 'সংরক্ষণ করুন' }));

it('lists suppliers from the { items, total } answer', async () => {
  render(<ContactsPage />);
  expect(await screen.findByText('রহিম ট্রেডার্স')).toBeInTheDocument();
});

it("shows a supplier's term and clears it when emptied", async () => {
  const dialog = await editSupplier();
  expect(within(dialog).getByLabelText(TERM)).toHaveValue(30);
  await userEvent.clear(within(dialog).getByLabelText(TERM));
  await save(dialog);
  await waitFor(() => expect(purchasingApi.updateSupplier).toHaveBeenCalledWith('s-1', expect.objectContaining({ payment_terms_days: null })));
});

it('keeps an untouched term as it is', async () => {
  const dialog = await editSupplier();
  await save(dialog);
  await waitFor(() => expect(purchasingApi.updateSupplier).toHaveBeenCalledWith('s-1', expect.objectContaining({ payment_terms_days: 30 })));
});

it('does not save a term over 365 days', async () => {
  const dialog = await editSupplier();
  await userEvent.clear(within(dialog).getByLabelText(TERM));
  await userEvent.type(within(dialog).getByLabelText(TERM), '366');
  await save(dialog);
  expect(await screen.findByText(/০ থেকে ৩৬৫ দিন/, { selector: '.MuiAlert-message' })).toBeInTheDocument();
  expect(purchasingApi.updateSupplier).not.toHaveBeenCalled();
});

it('adds a customer with a term', async () => {
  render(<ContactsPage />);
  await screen.findByText('রহিম ট্রেডার্স');
  await userEvent.click(screen.getByRole('button', { name: 'নতুন পরিচিতি যোগ করুন' }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.type(within(dialog).getByLabelText(/^নাম/), 'করিম');
  await userEvent.type(within(dialog).getByLabelText(/^ফোন নম্বর/), '01811111111');
  await userEvent.type(within(dialog).getByLabelText(TERM), '7');
  await save(dialog);
  await waitFor(() => expect(customerApi.createCustomer).toHaveBeenCalledWith(expect.objectContaining({ payment_terms_days: 7 })));
});
