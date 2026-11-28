import React from 'react';
import { render, screen, renderHook, act, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { normalizeReturn, buildReturnPayload } from '../returnsData';
import { useReturns } from '../useReturns';
import NewReturnDialog from '../NewReturnDialog';

const ROW = {
  return_uuid: 'r-1', return_number: 'RET-1', return_date: '2026-11-19', created_at: '2026-11-19T05:30:00.000Z',
  status: 'pending', reason: 'ত্রুটিপূর্ণ', notes: null, total_amount: '100.00', refund_amount: '0.00',
  order_number: 'POS-9', order_uuid: 'o-1',
  items: [{ product_uuid: 'p-1', name: 'ডাল', quantity: '2.000', unit_price: '50.00', total: '100.00', condition: 'good' }],
};

describe('normalizeReturn', () => {
  it('maps an API return to what the Returns page shows', () => {
    expect(normalizeReturn(ROW)).toEqual({
      id: 'r-1', returnNumber: 'RET-1', originalInvoice: 'POS-9', orderId: 'o-1',
      date: '2026-11-19', time: expect.any(String), reason: 'ত্রুটিপূর্ণ', notes: '',
      customerName: '—', customerPhone: '',
      items: [{ productId: 'p-1', name: 'ডাল', quantity: 2, returnedQuantity: 2, price: 50, total: 100, unit: '', condition: 'good' }],
      subtotal: 100, refundAmount: 0, status: 'pending', approvedBy: '', approvedDate: '',
    });
  });
});

describe('buildReturnPayload', () => {
  it('sends only lines with a quantity', () => {
    expect(buildReturnPayload({
      orderUuid: 'o-1', reason: 'ভুল পণ্য',
      lines: [{ productId: 'p-1', quantity: 1, condition: 'damaged' }, { productId: 'p-2', quantity: 0, condition: 'good' }],
    })).toEqual({ order_uuid: 'o-1', reason: 'ভুল পণ্য', items: [{ product_uuid: 'p-1', quantity: 1, condition: 'damaged' }] });
  });
});

describe('useReturns', () => {
  const api = (overrides = {}) => ({
    listReturns: jest.fn().mockResolvedValue([ROW]),
    approveReturn: jest.fn().mockResolvedValue({ ...ROW, status: 'approved', refund_amount: '100.00' }),
    rejectReturn: jest.fn().mockResolvedValue({ ...ROW, status: 'rejected' }),
    ...overrides,
  });

  it('loads returns', async () => {
    const a = api();
    const { result } = renderHook(() => useReturns(a));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.returns.map((r) => r.returnNumber)).toEqual(['RET-1']);
  });

  it.each([['approve', 'approveReturn', 'approved'], ['reject', 'rejectReturn', 'rejected']])('%s updates the row', async (action, apiFn, status) => {
    const a = api();
    const { result } = renderHook(() => useReturns(a));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(() => result.current[action]('r-1'));
    expect(a[apiFn]).toHaveBeenCalledWith('r-1');
    expect(result.current.returns[0].status).toBe(status);
  });

  it('reports errors', async () => {
    const a = api({ listReturns: jest.fn().mockRejectedValue(new Error('down')) });
    const { result } = renderHook(() => useReturns(a));
    await waitFor(() => expect(result.current.error).toBeTruthy());
  });
});

describe('NewReturnDialog', () => {
  const SALES = [{ order_uuid: 'o-1', order_number: 'POS-9', total_amount: '150', created_at: '2026-11-19T05:00:00Z' }];
  const SALE = {
    order_uuid: 'o-1', order_number: 'POS-9',
    items: [{ product_uuid: 'p-1', product_name: 'ডাল', quantity: '3', unit_price: '50' }],
  };
  const makeApi = () => ({
    listSales: jest.fn().mockResolvedValue(SALES),
    getSale: jest.fn().mockResolvedValue(SALE),
    createReturn: jest.fn().mockResolvedValue({ return_uuid: 'r-2' }),
  });

  it('picks a sale, chooses quantities and creates the return', async () => {
    const api = makeApi();
    const onCreated = jest.fn();
    render(<NewReturnDialog open api={api} onClose={() => {}} onCreated={onCreated} />);
    await userEvent.click(await screen.findByRole('button', { name: /POS-9/ }));
    const row = await screen.findByRole('row', { name: /ডাল/ });
    await userEvent.clear(within(row).getByLabelText('ফেরতের পরিমাণ'));
    await userEvent.type(within(row).getByLabelText('ফেরতের পরিমাণ'), '2');
    await userEvent.type(screen.getByLabelText('কারণ'), 'ত্রুটিপূর্ণ');
    await userEvent.click(screen.getByRole('button', { name: 'ফেরত তৈরি করুন' }));
    await waitFor(() => expect(api.createReturn).toHaveBeenCalledWith({
      order_uuid: 'o-1', reason: 'ত্রুটিপূর্ণ', items: [{ product_uuid: 'p-1', quantity: 2, condition: 'good' }],
    }));
    expect(onCreated).toHaveBeenCalled();
  });

  it('does not allow more than was sold', async () => {
    render(<NewReturnDialog open api={makeApi()} onClose={() => {}} onCreated={() => {}} />);
    await userEvent.click(await screen.findByRole('button', { name: /POS-9/ }));
    const input = within(await screen.findByRole('row', { name: /ডাল/ })).getByLabelText('ফেরতের পরিমাণ');
    await userEvent.clear(input);
    await userEvent.type(input, '9');
    expect(input).toHaveValue(3);
  });

  it('cannot submit without any quantity', async () => {
    render(<NewReturnDialog open api={makeApi()} onClose={() => {}} onCreated={() => {}} />);
    await userEvent.click(await screen.findByRole('button', { name: /POS-9/ }));
    await screen.findByRole('row', { name: /ডাল/ });
    expect(screen.getByRole('button', { name: 'ফেরত তৈরি করুন' })).toBeDisabled();
  });

  it('shows the server message when the return is refused', async () => {
    const api = makeApi();
    api.createReturn.mockRejectedValue({ response: { data: { message: 'বিক্রি হওয়া পরিমাণের বেশি' } } });
    render(<NewReturnDialog open api={api} onClose={() => {}} onCreated={() => {}} />);
    await userEvent.click(await screen.findByRole('button', { name: /POS-9/ }));
    const input = within(await screen.findByRole('row', { name: /ডাল/ })).getByLabelText('ফেরতের পরিমাণ');
    await userEvent.type(input, '1');
    await userEvent.click(screen.getByRole('button', { name: 'ফেরত তৈরি করুন' }));
    expect(await screen.findByText('বিক্রি হওয়া পরিমাণের বেশি')).toBeInTheDocument();
  });
});
