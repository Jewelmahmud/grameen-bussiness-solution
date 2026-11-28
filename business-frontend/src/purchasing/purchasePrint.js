const taka = (v) => Number(v || 0).toFixed(2);

/** What utils/printReport prints for one purchase order (a normalized order from the API). */
export function purchasePrintOptions(order) {
  const total = (label, value) => ['', '', '', label, taka(value)];
  return {
    title: `ক্রয় আদেশ ${order.number}`,
    subtitle: [
      `তারিখ: ${order.date}`,
      `সরবরাহকারী: ${order.supplierName}`,
      order.warehouseName ? `গুদাম: ${order.warehouseName}` : null,
    ].filter(Boolean).join(' · '),
    headers: ['পণ্য', 'অর্ডার', 'গৃহীত', 'দর', 'মোট'],
    rows: [
      ...order.items.map((i) => [i.name, i.ordered, i.received, taka(i.unitCost), taka(i.total)]),
      total('মোট', order.total),
      total('পরিশোধিত', order.paid),
      total('বাকি', order.payable),
    ],
  };
}
