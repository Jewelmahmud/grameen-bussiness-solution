const keyFor = (businessId) => `pos_held_bills_${businessId || 'default'}`;

export function listHeldBills(businessId) {
  try {
    const raw = localStorage.getItem(keyFor(businessId));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function holdBill(businessId, { cart = [], discountAmount = 0, note = '' } = {}) {
  const existing = listHeldBills(businessId);
  const subtotal = cart.reduce((s, item) => s + Number(item.price || 0) * Number(item.quantity || 0), 0);
  const entry = {
    holdId: `hold-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    heldAt: new Date().toISOString(),
    cart,
    discountAmount: Number(discountAmount || 0),
    subtotal,
    itemCount: cart.reduce((s, i) => s + Number(i.quantity || 0), 0),
    note: String(note || '').trim() || `হোল্ড #${existing.length + 1}`,
  };
  const next = [entry, ...existing].slice(0, 20);
  try {
    localStorage.setItem(keyFor(businessId), JSON.stringify(next));
  } catch {
    /* storage full or unavailable */
  }
  return entry;
}

export function removeHeldBill(businessId, holdId) {
  const next = listHeldBills(businessId).filter((b) => b.holdId !== holdId);
  try {
    localStorage.setItem(keyFor(businessId), JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}
