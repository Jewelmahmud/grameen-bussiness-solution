import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  normalizePurchase, normalizePayment, canPay, buildPaymentPayload, PAYMENT_METHODS,
} from '../purchaseData';
import PayPurchaseDialog from '../PayPurchaseDialog';
import { purchasingApi } from '../../services/ErpApiService';

const row = (over = {}) => ({
  po_uuid: 'po-1', po_number: 'PO-1', status: 'approved', total_amount: '1000.00', paid_amount: '300.00', due_amount: '700.00', payable: '500.00', items: [], ...over,
});

describe('what we owe', () => {
  it('uses the payable the server worked out (it already counts goods sent back)', () => {
    expect(normalizePurchase(row())).toMatchObject({ total: 1000, paid: 300, payable: 500 });
  });

  it('falls back to the balance due when the server sends no payable', () => {
    expect(normalizePurchase(row({ payable: undefined })).payable).toBe(700);
  });

  it('can pay while something is owed on an order that is not cancelled', () => {
    expect(canPay(normalizePurchase(row()))).toBe(true);
    expect(canPay(normalizePurchase(row({ payable: '0.00' })))).toBe(false);
    expect(canPay(normalizePurchase(row({ status: 'cancelled' })))).toBe(false);
  });
});

describe('payments', () => {
  it('maps a payment row for the history table', () => {
    expect(normalizePayment({
      payment_uuid: 'pay-1', payment_number: 'PAY-202611-0001', payment_date: '2026-11-20T00:00:00.000Z', amount: '200.00',
      method: 'cash', method_name: 'নগদ', transaction_id: 'TX9', notes: 'প্রথম কিস্তি',
    })).toEqual({ id: 'pay-1', number: 'PAY-202611-0001', date: '2026-11-20', amount: 200, methodName: 'নগদ', reference: 'TX9', notes: 'প্রথম কিস্তি' });
  });

  it('offers the five methods the server accepts', () => {
    expect(PAYMENT_METHODS.map((m) => m.value).sort()).toEqual(['bank_transfer', 'card', 'cash', 'cheque', 'mobile_banking']);
  });

  it('builds the request: amount and method, plus reference and note only when given', () => {
    expect(buildPaymentPayload({ amount: '250', method: 'cash', reference: ' ', notes: '' })).toEqual({ amount: 250, method: 'cash' });
    expect(buildPaymentPayload({ amount: 250, method: 'bank_transfer', reference: ' TX1 ', notes: ' কিস্তি ' }))
      .toEqual({ amount: 250, method: 'bank_transfer', transaction_id: 'TX1', notes: 'কিস্তি' });
  });
});

describe('PayPurchaseDialog', () => {
  const po = normalizePurchase(row());
  const make = () => ({ payPurchaseOrder: jest.fn().mockResolvedValue({ payment: {}, order: {} }) });

  it('starts with the full amount owed and pays it by the chosen method', async () => {
    const api = make();
    const onPaid = jest.fn();
    render(<PayPurchaseDialog open po={po} api={api} onClose={() => {}} onPaid={onPaid} />);
    expect(await screen.findByLabelText('পরিমাণ')).toHaveValue(500);
    await userEvent.selectOptions(screen.getByLabelText('পদ্ধতি'), 'mobile_banking');
    await userEvent.type(screen.getByLabelText('ট্রানজেকশন / রেফারেন্স'), 'BK1');
    await userEvent.click(screen.getByRole('button', { name: 'পেমেন্ট করুন' }));
    await waitFor(() => expect(api.payPurchaseOrder).toHaveBeenCalledWith('po-1', { amount: 500, method: 'mobile_banking', transaction_id: 'BK1' }));
    expect(onPaid).toHaveBeenCalled();
  });

  it('does not allow more than is owed', async () => {
    render(<PayPurchaseDialog open po={po} api={make()} onClose={() => {}} onPaid={() => {}} />);
    const input = await screen.findByLabelText('পরিমাণ');
    await userEvent.clear(input);
    await userEvent.type(input, '9999');
    expect(input).toHaveValue(500);
  });

  it('cannot submit with no amount', async () => {
    render(<PayPurchaseDialog open po={po} api={make()} onClose={() => {}} onPaid={() => {}} />);
    await userEvent.clear(await screen.findByLabelText('পরিমাণ'));
    expect(screen.getByRole('button', { name: 'পেমেন্ট করুন' })).toBeDisabled();
  });

  it('shows the server message when the payment is refused', async () => {
    const api = make();
    api.payPurchaseOrder.mockRejectedValue({ response: { data: { message: 'পরিশোধ বাকির চেয়ে বেশি' } } });
    render(<PayPurchaseDialog open po={po} api={api} onClose={() => {}} onPaid={() => {}} />);
    await userEvent.click(await screen.findByRole('button', { name: 'পেমেন্ট করুন' }));
    expect(await screen.findByText('পরিশোধ বাকির চেয়ে বেশি')).toBeInTheDocument();
  });
});

describe('real client has what the page calls', () => {
  it.each(['payPurchaseOrder', 'listPurchasePayments'])('%s', (fn) => {
    expect(typeof purchasingApi[fn]).toBe('function');
  });
});
