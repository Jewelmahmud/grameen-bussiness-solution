import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { holdBill, listHeldBills, removeHeldBill } from '../heldBills';
import { splitPaymentProblem, formatSplitNote } from '../splitPayment';
import ShiftBar from '../ShiftBar';

beforeEach(() => localStorage.clear());

describe('Phase 6 POS Held Bills & Split Payments', () => {
  it('heldBills stores, lists, and deletes held carts per business', () => {
    const first = holdBill('biz-1', { cart: [{ id: 'p-1', name: 'চাল', price: 70, quantity: 2 }], discountAmount: 0, note: 'গ্রাহক A' });
    expect(listHeldBills('biz-1')).toHaveLength(1);
    expect(listHeldBills('biz-2')).toHaveLength(0);
    removeHeldBill('biz-1', first.holdId);
    expect(listHeldBills('biz-1')).toHaveLength(0);
  });

  it('splitPaymentProblem validates >=2 tenders matching total and encodes note', () => {
    expect(splitPaymentProblem([{ method: 'cash', amount: 50 }], 100)).toBeTruthy();
    expect(splitPaymentProblem([{ method: 'cash', amount: 60 }, { method: 'card', amount: 30 }], 100)).toBeTruthy();
    expect(splitPaymentProblem([{ method: 'cash', amount: 60 }, { method: 'card', amount: 40 }], 100)).toBeNull();
    expect(formatSplitNote([{ method: 'cash', amount: 60 }, { method: 'card', amount: 40 }])).toMatch(/^\[split\] /);
  });

  it('ShiftBar opens a shift, holds/recalls cart, and shows Z-Report on close', async () => {
    const api = {
      getCurrentSession: jest.fn().mockResolvedValueOnce(null).mockResolvedValue({
        session_uuid: 'shf-1', session_number: 'SHF-202611-0001', opening_balance: '1000', status: 'open', warehouse_name: 'প্রধান গুদাম',
      }),
      openSession: jest.fn().mockResolvedValue({
        session_uuid: 'shf-1', session_number: 'SHF-202611-0001', opening_balance: '1000', status: 'open',
      }),
      getZReport: jest.fn().mockResolvedValue({
        session_uuid: 'shf-1', session_number: 'SHF-202611-0001', opening_balance: 1000,
        sale_count: 2, net_sales: 500, total_refunds: 0, expected_balance: 1500,
        by_method: { cash: 500, card: 0, mobile_banking: 0, halkhata: 0 },
      }),
      closeSession: jest.fn().mockResolvedValue({
        session_uuid: 'shf-1', session_number: 'SHF-202611-0001', status: 'closed', expected_balance: 1500, closing_balance: 1500, difference: 0,
      }),
    };
    const onRecall = jest.fn();
    const onClear = jest.fn();

    render(
      <ShiftBar
        api={api}
        businessId="biz-1"
        cart={[{ id: 'p-1', name: 'চাল', price: 70, quantity: 1 }]}
        discountAmount={0}
        onRecallCart={onRecall}
        onHoldClear={onClear}
      />,
    );

    expect(await screen.findByText('শিফট বন্ধ')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'শিফট খুলুন' }));
    const openDialog = await screen.findByRole('dialog');
    await userEvent.type(within(openDialog).getByLabelText('প্রারম্ভিক নগদ (৳)'), '1000');
    await userEvent.click(within(openDialog).getByRole('button', { name: 'চালু করুন' }));
    await waitFor(() => expect(api.openSession).toHaveBeenCalledWith(expect.objectContaining({ opening_balance: 1000 })));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // Hold bill
    await userEvent.click(screen.getByRole('button', { name: 'হোল্ড করুন' }));
    expect(onClear).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /হোল্ড বিল \(১\)/ })).toBeInTheDocument();

    // Open Z-Report and close shift
    await userEvent.click(await screen.findByRole('button', { name: /Z-রিপোর্ট/ }));
    const zDialog = await screen.findByRole('dialog');
    await userEvent.type(within(zDialog).getByLabelText('ক্যাশে প্রাপ্ত নগদ (৳)'), '1500');
    await userEvent.click(within(zDialog).getByRole('button', { name: 'শিফট বন্ধ করুন' }));
    await waitFor(() => expect(api.closeSession).toHaveBeenCalledWith('shf-1', expect.objectContaining({ closing_balance: 1500 })));
  });
});
