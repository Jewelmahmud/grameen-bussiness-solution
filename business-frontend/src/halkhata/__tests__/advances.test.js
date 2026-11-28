import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { normalizeDueRow, collectProblem, buildCollectPayload } from '../halkhataData';
import CollectDueDialog from '../CollectDueDialog';
import HalkhataPage from '../HalkhataPage';

const C = '99999999-9999-4999-8999-999999999999';
const owing = { id: C, name: 'রহিম', phone: '01712345678', due: 500 };
const ahead = {
  id: C, customer_uuid: C, name: 'করিম', phone: '01812345678', customer_code: 'CUS-00002',
  due: -300, advance: 300, credit_limit: 0, last_payment: null,
};

describe('customer advance data', () => {
  it('keeps the advance of a row that has one', () => {
    expect(normalizeDueRow(ahead).advance).toBe(300);
    expect(normalizeDueRow({ ...ahead, due: 10, advance: 0 })).not.toHaveProperty('advance');
  });
  it('allows more than the due only for an advance', () => {
    expect(collectProblem({ amount: 900, due: 500 })).toMatch(/বেশি/);
    expect(collectProblem({ amount: 900, due: 500, advance: true })).toBeNull();
    expect(collectProblem({ amount: 0, due: 0, advance: true })).toMatch(/পরিমাণ/);
  });
  it('sends the advance flag only when set', () => {
    expect(buildCollectPayload({ customerId: C, amount: 900, advance: true })).toMatchObject({ advance: true, amount: 900 });
    expect(buildCollectPayload({ customerId: C, amount: 9 })).not.toHaveProperty('advance');
  });
});

describe('CollectDueDialog advance', () => {
  it('lets the cashier take more than the due after ticking advance', async () => {
    const api = { collectDue: jest.fn().mockResolvedValue({ new_due: -400, advance_balance: 400 }) };
    const onSaved = jest.fn();
    render(<CollectDueDialog customer={owing} api={api} onClose={() => {}} onSaved={onSaved} />);
    const amount = screen.getByLabelText('আদায়ের পরিমাণ');
    await userEvent.clear(amount);
    await userEvent.type(amount, '900');
    expect(screen.getByRole('button', { name: 'আদায় করুন' })).toBeDisabled();
    await userEvent.click(screen.getByLabelText(/অগ্রিম হিসেবে/));
    await userEvent.click(screen.getByRole('button', { name: 'আদায় করুন' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.collectDue).toHaveBeenCalledWith(expect.objectContaining({ amount: 900, advance: true }));
  });

  it('starts as an advance with an empty amount when nothing is owed', () => {
    render(<CollectDueDialog customer={{ ...owing, due: 0 }} api={{}} onClose={() => {}} onSaved={() => {}} />);
    expect(screen.getByLabelText(/অগ্রিম হিসেবে/)).toBeChecked();
    expect(screen.getByLabelText('আদায়ের পরিমাণ')).toHaveValue(null);
  });
});

describe('HalkhataPage advance tab', () => {
  const api = () => ({
    listHalkhata: jest.fn(async (params = {}) => (params.view === 'advance' ? [ahead] : [])),
    collectDue: jest.fn(),
    getDueStatement: jest.fn(),
  });

  it('lists customers whose money the shop holds and takes more from them', async () => {
    const a = api();
    render(<HalkhataPage api={a} />);
    await userEvent.click(screen.getByRole('tab', { name: 'অগ্রিম জমা' }));
    expect(await screen.findByText('করিম')).toBeInTheDocument();
    expect(a.listHalkhata).toHaveBeenCalledWith({ view: 'advance' });
    expect(screen.getByTestId('total-advance').textContent).toMatch(/৩০০|300/);
    await userEvent.click(screen.getByRole('button', { name: 'অগ্রিম নিন: করিম' }));
    expect(screen.getByLabelText(/অগ্রিম হিসেবে/)).toBeChecked();
  });

  it('offers to take an advance from any customer found by phone', async () => {
    render(<HalkhataPage api={api()} />);
    await userEvent.click(screen.getByRole('tab', { name: 'অগ্রিম জমা' }));
    await userEvent.click(await screen.findByRole('button', { name: 'গ্রাহক থেকে অগ্রিম নিন' }));
    expect(screen.getByLabelText('গ্রাহকের ফোন')).toBeInTheDocument();
  });
});
