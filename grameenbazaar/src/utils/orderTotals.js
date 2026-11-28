/**
 * Order charges shown in the cart and at checkout. The server decides what is charged
 * (business-backend/src/marketplace/marketplaceOrderRules.js): a flat delivery fee for
 * each seller, because each seller ships separately. There is no discount.
 */
export const DELIVERY_FEE_PER_SELLER = 60;

/** Cart lines grouped by seller, in cart order. */
export const groupBySeller = (items) => {
  const groups = new Map();
  items.forEach((item) => {
    const key = item.sellerId || 'unknown';
    if (!groups.has(key)) groups.set(key, { name: item.sellerName || 'বিক্রেতা', items: [] });
    groups.get(key).items.push(item);
  });
  return [...groups.values()];
};

export const deliveryCharge = (items) => groupBySeller(items).length * DELIVERY_FEE_PER_SELLER;
