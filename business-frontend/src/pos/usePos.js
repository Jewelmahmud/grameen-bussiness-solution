import { useCallback, useEffect, useRef, useState } from 'react';
import { posApi } from '../services/ErpApiService';
import { buildPosSalePayload, newClientUuid, normalizePosProduct } from './posCheckout';

/**
 * Saves a POS sale. One client sale id per sale: a retry after a failure reuses it,
 * so the server stores the sale once; after success the next sale gets a new id.
 */
export function usePosCheckout(api = posApi) {
  const clientUuid = useRef(null);
  const fingerprint = useRef(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const submit = useCallback(async ({
    cart,
    discountAmount,
    paymentMethod,
    serials,
    customer,
    customerId,
    creditCustomerId,
    creditDueDate,
    loyaltyRedeemPoints,
    notes,
    salespersonUuid,
  }) => {
    if (!cart || cart.length === 0) throw new Error('কার্টে কোন পণ্য নেই');
    const payload = buildPosSalePayload({
      cart,
      discountAmount,
      paymentMethod,
      clientUuid: null,
      serials,
      customer,
      customerId,
      creditCustomerId,
      creditDueDate,
      loyaltyRedeemPoints,
      notes,
      salespersonUuid,
    });
    // A retry reuses the sale id only for the very same sale; a changed cart is a new sale
    // (otherwise the server would answer "duplicate" with the old order and drop the new items).
    const print = JSON.stringify(payload);
    if (!clientUuid.current || fingerprint.current !== print) {
      clientUuid.current = newClientUuid();
      fingerprint.current = print;
    }
    setSubmitting(true);
    setError(null);
    try {
      const order = await api.createPosSale({ ...payload, client_uuid: clientUuid.current });
      clientUuid.current = null;
      fingerprint.current = null;
      return order;
    } catch (e) {
      setError(e);
      throw e;
    } finally {
      setSubmitting(false);
    }
  }, [api]);

  return { submit, submitting, error };
}

/** POS products with current stock from GET /pos/products. */
export function usePosProducts(api = posApi) {
  const [state, setState] = useState({ products: [], loading: true, error: null });

  const reload = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const rows = await api.listPosProducts();
      setState({ products: (rows || []).map(normalizePosProduct), loading: false, error: null });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e }));
    }
  }, [api]);

  useEffect(() => { reload(); }, [reload]);

  return { ...state, reload };
}
