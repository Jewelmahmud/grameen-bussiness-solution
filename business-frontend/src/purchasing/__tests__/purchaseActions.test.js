import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { normalizePurchase, canApprove, canCancel, canReturn, buildReturnPayload } from '../purchaseData';
import PurchaseReturnDialog from '../PurchaseReturnDialog';
import { purchasingApi } from '../../services/ErpApiService';

const row = (over = {}, itemOver = {}) => ({
  po_uuid: 'po-1', po_number: 'PO-1', status: 'partial',
  items: [{ product_uuid: 'p-1', variant_uuid: null, product_name: 'ডাল', quantity: '10', received_quantity: '6', returned_quantity: '2', unit_cost: '100', total: '1000', ...itemOver }],
  ...over,
});

describe('returned quantities', () => {
  it('knows how much of each item can still go back (received minus returned)', () => {
    expect(normalizePurchase(row()).items[0]).toMatchObject({ received: 6, returned: 2, returnable: 4 });
  });

  it('treats a missing returned_quantity as nothing returned', () => {
    const po = normalizePurchase(row({}, { returned_quantity: undefined }));
    expect(po.items[0]).toMatchObject({ returned: 0, returnable: 6 });
  });
});

describe('what an order allows', () => {
  it('approve only while pending', () => {
    expect(canApprove('pending')).toBe(true);
    ['approved', 'partial', 'received', 'cancelled'].forEach((s) => expect(canApprove(s)).toBe(false));
  });

  it('cancel only while open and nothing has arrived', () => {
    expect(canCancel(normalizePurchase(row({ status: 'pending' }, { received_quantity: '0' })))).toBe(true);
    expect(canCancel(normalizePurchase(row({ status: 'approved' }, { received_quantity: '0' })))).toBe(true);
    expect(canCancel(normalizePurchase(row({ status: 'partial' })))).toBe(false);
    expect(canCancel(normalizePurchase(row({ status: 'cancelled' }, { received_quantity: '0' })))).toBe(false);
  });

  it('return only when something received is still with us', () => {
    expect(canReturn(normalizePurchase(row()))).toBe(true);
    expect(canReturn(normalizePurchase(row({}, { returned_quantity: '6' })))).toBe(false);
    expect(canReturn(normalizePurchase(row({ status: 'pending' }, { received_quantity: '0' })))).toBe(false);
  });
});

describe('buildReturnPayload', () => {
  it('sends the order, the reason and only lines with a quantity (no cost: the server prices from the order)', () => {
    expect(buildReturnPayload({
      poId: 'po-1', reason: ' ত্রুটিপূর্ণ ',
      lines: [{ productId: 'p-1', variantId: null, returnNow: 2 }, { productId: 'p-2', variantId: 'v-1', returnNow: 1 }, { productId: 'p-3', returnNow: 0 }],
    })).toEqual({
      po_uuid: 'po-1', reason: 'ত্রুটিপূর্ণ',
      items: [{ product_uuid: 'p-1', quantity: 2 }, { product_uuid: 'p-2', variant_uuid: 'v-1', quantity: 1 }],
    });
  });
});

describe('PurchaseReturnDialog', () => {
  const po = normalizePurchase(row());
  const make = () => ({ createPurchaseReturn: jest.fn().mockResolvedValue({ return_uuid: 'r-1' }) });

  it('limits each line to what can go back and creates the return', async () => {
    const api = make();
    const onReturned = jest.fn();
    render(<PurchaseReturnDialog open po={po} api={api} onClose={() => {}} onReturned={onReturned} />);
    const input = within(await screen.findByRole('row', { name: /ডাল/ })).getByLabelText('এখন ফেরত');
    await userEvent.clear(input);
    await userEvent.type(input, '9');
    expect(input).toHaveValue(4);
    await userEvent.clear(input);
    await userEvent.type(input, '3');
    await userEvent.type(screen.getByLabelText('কারণ'), 'ত্রুটিপূর্ণ');
    await userEvent.click(screen.getByRole('button', { name: 'ফেরত দিন' }));
    await waitFor(() => expect(api.createPurchaseReturn).toHaveBeenCalledWith({
      po_uuid: 'po-1', reason: 'ত্রুটিপূর্ণ', items: [{ product_uuid: 'p-1', quantity: 3 }],
    }));
    expect(onReturned).toHaveBeenCalled();
  });

  it('cannot submit with nothing to return', async () => {
    render(<PurchaseReturnDialog open po={po} api={make()} onClose={() => {}} onReturned={() => {}} />);
    await screen.findByRole('row', { name: /ডাল/ });
    expect(screen.getByRole('button', { name: 'ফেরত দিন' })).toBeDisabled();
  });

  it('shows the server message when it is refused', async () => {
    const api = make();
    api.createPurchaseReturn.mockRejectedValue({ response: { data: { message: 'ফেরত গৃহীত পণ্যের চেয়ে বেশি' } } });
    render(<PurchaseReturnDialog open po={po} api={api} onClose={() => {}} onReturned={() => {}} />);
    await userEvent.type(within(await screen.findByRole('row', { name: /ডাল/ })).getByLabelText('এখন ফেরত'), '1');
    await userEvent.click(screen.getByRole('button', { name: 'ফেরত দিন' }));
    expect(await screen.findByText('ফেরত গৃহীত পণ্যের চেয়ে বেশি')).toBeInTheDocument();
  });
});

describe('real client has what the page calls', () => {
  it.each(['createPurchaseReturn', 'updatePurchaseOrderStatus'])('%s', (fn) => {
    expect(typeof purchasingApi[fn]).toBe('function');
  });
});
