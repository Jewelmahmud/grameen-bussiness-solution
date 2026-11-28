import { renderHook, act, waitFor } from '@testing-library/react';
import { normalizePosProduct, buildPosSalePayload } from '../posCheckout';
import { usePosCheckout, usePosProducts } from '../usePos';

const ROW = {
  product_uuid: 'p-1', name: 'মসুর ডাল', sku: 'D1', barcode: '8901', selling_price: 120,
  stock_quantity: 7, primary_image_url: 'https://cdn/x.jpg', category_uuid: 'c-1', track_inventory: true,
};

describe('normalizePosProduct', () => {
  it('maps the POS API row to the cart product', () => {
    expect(normalizePosProduct(ROW)).toEqual({
      id: 'p-1', name: 'মসুর ডাল', sku: 'D1', barcode: '8901', price: 120, stock: 7,
      image: 'https://cdn/x.jpg', categoryId: 'c-1', trackInventory: true,
      hasWarranty: false, warrantyMonths: 0, requiresSerial: false,
    });
  });

  it('carries warranty and serial flags', () => {
    expect(normalizePosProduct({ ...ROW, has_warranty: true, warranty_period: 12, requires_serial: true }))
      .toMatchObject({ hasWarranty: true, warrantyMonths: 12, requiresSerial: true });
  });

  it('copes with missing barcode, image and stock', () => {
    expect(normalizePosProduct({ ...ROW, barcode: null, primary_image_url: null, stock_quantity: null }))
      .toMatchObject({ barcode: '', image: null, stock: 0 });
  });
});

describe('buildPosSalePayload', () => {
  const cart = [
    { id: 'p-1', name: 'ডাল', price: 120, quantity: 2 },
    { id: 'p-2', name: 'চাল', price: 65, quantity: 1 },
  ];

  it('builds the sale for POST /sales/pos with the client sale id', () => {
    expect(buildPosSalePayload({ cart, discountAmount: 5, paymentMethod: 'cash', clientUuid: 'cid' })).toEqual({
      client_uuid: 'cid',
      channel: 'pos',
      items: [
        { productId: 'p-1', quantity: 2, unitPrice: 120 },
        { productId: 'p-2', quantity: 1, unitPrice: 65 },
      ],
      subtotal: 305,
      discount_amount: 5,
      total_amount: 300,
      payment_method: 'cash',
    });
  });

  it.each([['mobile', 'mobile_banking'], ['card', 'card'], ['cash', 'cash']])('records payment method %s as %s', (method, stored) => {
    expect(buildPosSalePayload({ cart, discountAmount: 0, paymentMethod: method, clientUuid: 'c' }).payment_method).toBe(stored);
  });

  it('adds serials per line and the customer contact when given', () => {
    const body = buildPosSalePayload({
      cart, discountAmount: 0, paymentMethod: 'cash', clientUuid: 'c',
      serials: { 'p-1': [{ imei: '352099001761481' }, { serial_number: 'S2' }] },
      customer: { name: 'রহিম', phone: '01712345678' },
    });
    expect(body.items[0].serials).toEqual([{ imei: '352099001761481' }, { serial_number: 'S2' }]);
    expect(body.items[1]).not.toHaveProperty('serials');
    expect(body.customer_info).toEqual({ name: 'রহিম', phone: '01712345678' });
  });

  it('leaves out an empty customer', () => {
    const body = buildPosSalePayload({ cart, discountAmount: 0, paymentMethod: 'cash', clientUuid: 'c', customer: { name: '', phone: '' } });
    expect(body).not.toHaveProperty('customer_info');
  });

  it('never makes the total negative', () => {
    expect(buildPosSalePayload({ cart, discountAmount: 9999, paymentMethod: 'cash', clientUuid: 'c' }).total_amount).toBe(0);
  });
});

describe('usePosCheckout', () => {
  const cart = [{ id: 'p-1', price: 100, quantity: 1 }];

  it('saves the sale and starts a new sale id afterwards', async () => {
    const api = { createPosSale: jest.fn().mockResolvedValue({ order_number: 'POS-1' }) };
    const { result } = renderHook(() => usePosCheckout(api));
    let order;
    await act(async () => { order = await result.current.submit({ cart, discountAmount: 0, paymentMethod: 'cash' }); });
    expect(order).toEqual({ order_number: 'POS-1' });
    const firstId = api.createPosSale.mock.calls[0][0].client_uuid;
    expect(firstId).toMatch(/^[0-9a-f-]{36}$/);
    await act(async () => { await result.current.submit({ cart, discountAmount: 0, paymentMethod: 'cash' }); });
    expect(api.createPosSale.mock.calls[1][0].client_uuid).not.toBe(firstId);
  });

  it('keeps the same sale id when retrying after a failure (no double sale)', async () => {
    const api = { createPosSale: jest.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ order_number: 'POS-2' }) };
    const { result } = renderHook(() => usePosCheckout(api));
    await act(async () => { await result.current.submit({ cart, discountAmount: 0, paymentMethod: 'cash' }).catch(() => {}); });
    expect(result.current.error).toBeTruthy();
    await act(async () => { await result.current.submit({ cart, discountAmount: 0, paymentMethod: 'cash' }); });
    expect(api.createPosSale.mock.calls[0][0].client_uuid).toBe(api.createPosSale.mock.calls[1][0].client_uuid);
    expect(result.current.error).toBeNull();
  });

  it('sends confirmed serials and customer with the sale', async () => {
    const api = { createPosSale: jest.fn().mockResolvedValue({}) };
    const { result } = renderHook(() => usePosCheckout(api));
    await act(async () => {
      await result.current.submit({
        cart, discountAmount: 0, paymentMethod: 'cash',
        serials: { 'p-1': [{ imei: '352099001761481' }] }, customer: { phone: '01712345678' },
      });
    });
    const body = api.createPosSale.mock.calls[0][0];
    expect(body.items[0].serials).toEqual([{ imei: '352099001761481' }]);
    expect(body.customer_info).toEqual({ phone: '01712345678' });
  });

  it('a changed cart after a failure is a new sale, not a "duplicate" of the old one', async () => {
    const api = { createPosSale: jest.fn().mockRejectedValueOnce(new Error('timeout')).mockResolvedValue({}) };
    const { result } = renderHook(() => usePosCheckout(api));
    await act(async () => { await result.current.submit({ cart, discountAmount: 0, paymentMethod: 'cash' }).catch(() => {}); });
    const bigger = [...cart, { id: 'p-2', price: 50, quantity: 1 }];
    await act(async () => { await result.current.submit({ cart: bigger, discountAmount: 0, paymentMethod: 'cash' }); });
    expect(api.createPosSale.mock.calls[1][0].client_uuid).not.toBe(api.createPosSale.mock.calls[0][0].client_uuid);
  });

  it('refuses an empty cart without calling the API', async () => {
    const api = { createPosSale: jest.fn() };
    const { result } = renderHook(() => usePosCheckout(api));
    await act(async () => {
      await expect(result.current.submit({ cart: [], discountAmount: 0, paymentMethod: 'cash' })).rejects.toThrow();
    });
    expect(api.createPosSale).not.toHaveBeenCalled();
  });

  it('shows submitting while the sale is being saved', async () => {
    let resolve;
    const api = { createPosSale: jest.fn(() => new Promise((r) => { resolve = r; })) };
    const { result } = renderHook(() => usePosCheckout(api));
    let pending;
    act(() => { pending = result.current.submit({ cart, discountAmount: 0, paymentMethod: 'cash' }); });
    expect(result.current.submitting).toBe(true);
    await act(async () => { resolve({}); await pending; });
    expect(result.current.submitting).toBe(false);
  });
});

describe('usePosProducts', () => {
  it('loads POS products with stock', async () => {
    const api = { listPosProducts: jest.fn().mockResolvedValue([ROW]) };
    const { result } = renderHook(() => usePosProducts(api));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.products).toEqual([normalizePosProduct(ROW)]);
  });

  it('reports errors and reloads on request', async () => {
    const api = { listPosProducts: jest.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce([ROW]) };
    const { result } = renderHook(() => usePosProducts(api));
    await waitFor(() => expect(result.current.error).toBeTruthy());
    await act(() => result.current.reload());
    expect(result.current.products).toHaveLength(1);
    expect(result.current.error).toBeNull();
  });
});
