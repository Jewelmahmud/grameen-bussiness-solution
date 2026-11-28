/**
 * Pure helpers for the web POS: API rows → cart products, cart → sale payload.
 */

/** Row from GET /pos/products → product used by the POS grid and cart. */
export function normalizePosProduct(row) {
  return {
    id: row.product_uuid,
    name: row.name,
    sku: row.sku,
    barcode: row.barcode || '',
    price: Number(row.selling_price) || 0,
    stock: Number(row.stock_quantity) || 0,
    image: row.primary_image_url || null,
    categoryId: row.category_uuid || null,
    trackInventory: row.track_inventory !== false,
    hasWarranty: row.has_warranty === true && Number(row.warranty_period) > 0,
    warrantyMonths: Number(row.warranty_period) || 0,
    requiresSerial: row.requires_serial === true,
  };
}

// POS dialog choices → sales.orders.payment_method
const PAYMENT_METHODS = { cash: 'cash', card: 'card', mobile: 'mobile_banking', halkhata: 'halkhata', split: 'split' };

/**
 * Body for POST /sales/pos. `clientUuid` makes a retried upload count once.
 * `serials` maps product id → one { serial_number?, imei? } per unit; `customer` is { name?, phone? }.
 * A credit (halkhata) sale names the customer who owes it: `creditCustomerId`.
 */
export function buildPosSalePayload({
  cart,
  discountAmount,
  paymentMethod,
  clientUuid,
  serials = {},
  customer = null,
  customerId = null,
  creditCustomerId = null,
  creditDueDate = null,
  loyaltyRedeemPoints = 0,
  notes = null,
  salespersonUuid = null,
}) {
  const subtotal = cart.reduce((sum, item) => sum + Number(item.price) * Number(item.quantity), 0);
  const discount = Math.max(0, Number(discountAmount) || 0);
  const body = {
    client_uuid: clientUuid,
    channel: 'pos',
    items: cart.map((item) => {
      const line = { productId: item.id, quantity: Number(item.quantity), unitPrice: Number(item.price) };
      if (serials && serials[item.id]) line.serials = serials[item.id];
      return line;
    }),
    subtotal,
    discount_amount: discount,
    total_amount: Math.max(0, subtotal - discount),
    payment_method: PAYMENT_METHODS[paymentMethod] || 'cash',
  };
  const resolvedCustomerId = (paymentMethod === 'halkhata' && creditCustomerId) ? creditCustomerId : customerId;
  if (resolvedCustomerId) {
    body.customer_uuid = resolvedCustomerId;
  }
  if (paymentMethod === 'halkhata' && creditCustomerId) {
    // Only a date the cashier entered; without one the server counts the customer's term.
    if (creditDueDate) body.due_date = creditDueDate;
  }
  if (Number(loyaltyRedeemPoints) > 0) {
    body.loyalty_redeem_points = Math.floor(Number(loyaltyRedeemPoints));
  }
  if (customer) {
    const info = {};
    if (String(customer.name || '').trim()) info.name = String(customer.name).trim();
    if (String(customer.phone || '').trim()) info.phone = String(customer.phone).trim();
    if (Object.keys(info).length) body.customer_info = info;
  }
  if (notes && String(notes).trim()) {
    body.notes = String(notes).trim();
  }
  if (salespersonUuid) body.salesperson_uuid = salespersonUuid;
  return body;
}

/** Random UUID v4 for a new sale. */
export function newClientUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}
