const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

/**
 * Compute VAT breakdown for one line item using Bangladesh VAT modes:
 * - exempt: 0% VAT
 * - exclusive: VAT added on top of unitPrice * quantity
 * - inclusive: VAT extracted from MRP (unitPrice * quantity includes VAT)
 */
function computeLineVat({ unitPrice = 0, quantity = 0, vatRate = 0, taxType = 'exclusive' } = {}) {
  const gross = round2(Number(unitPrice || 0) * Number(quantity || 0));
  const rate = Number(vatRate || 0);
  if (taxType === 'exempt' || !Number.isFinite(rate) || rate <= 0) {
    return { taxable_value: gross, vat_amount: 0, total: gross, vat_rate: 0 };
  }
  if (taxType === 'inclusive') {
    const taxable = round2(gross / (1 + rate / 100));
    const vat = round2(gross - taxable);
    return { taxable_value: taxable, vat_amount: vat, total: gross, vat_rate: rate };
  }
  const vat = round2((gross * rate) / 100);
  return { taxable_value: gross, vat_amount: vat, total: round2(gross + vat), vat_rate: rate };
}

/** Aggregate output VAT (sales), input VAT (purchases), and rate-wise breakdown for a period. */
function summarizeVatPeriod({ business = {}, sales = [], purchases = [], period = {} } = {}) {
  let outputVat = 0;
  let taxableSales = 0;
  let exemptSales = 0;
  let totalSales = 0;
  const byRateMap = new Map();

  for (const s of sales) {
    totalSales = round2(totalSales + Number(s.total_amount || 0));
    outputVat = round2(outputVat + Number(s.tax_amount || 0));
    const lines = Array.isArray(s.items) ? s.items : [];
    if (lines.length > 0) {
      for (const l of lines) {
        const rate = round2(l.tax_percentage || 0);
        const lineSub = round2(l.subtotal ?? (Number(l.unit_price || 0) * Number(l.quantity || 0)));
        if (rate > 0) {
          taxableSales = round2(taxableSales + lineSub);
        } else {
          exemptSales = round2(exemptSales + lineSub);
        }
        const prev = byRateMap.get(rate) || { rate, taxable_amount: 0, vat_amount: 0, item_count: 0 };
        prev.taxable_amount = round2(prev.taxable_amount + lineSub);
        prev.vat_amount = round2(prev.vat_amount + round2((lineSub * rate) / 100));
        prev.item_count += 1;
        byRateMap.set(rate, prev);
      }
    } else if (Number(s.tax_amount || 0) > 0) {
      taxableSales = round2(taxableSales + Number(s.subtotal || s.total_amount || 0));
    } else {
      exemptSales = round2(exemptSales + Number(s.subtotal || s.total_amount || 0));
    }
  }

  let inputVat = 0;
  let totalPurchases = 0;
  for (const p of purchases) {
    totalPurchases = round2(totalPurchases + Number(p.total_amount || 0));
    inputVat = round2(inputVat + Number(p.tax_amount || 0));
  }

  return {
    period,
    business_name: business.business_name || business.business_name_en || '',
    bin_number: business.tin_number || null,
    output_vat: outputVat,
    input_vat: inputVat,
    net_vat_payable: round2(outputVat - inputVat),
    taxable_sales: taxableSales,
    exempt_sales: exemptSales,
    total_sales: totalSales,
    total_purchases: totalPurchases,
    sales_count: sales.length,
    purchase_count: purchases.length,
    by_rate: Array.from(byRateMap.values()).sort((a, b) => b.rate - a.rate),
  };
}

/** Build NBR Mushak-6.3 Tax Invoice structure for one sale order. */
function buildMushak63({ business = {}, order = {}, items = [], settings = {} } = {}) {
  let taxableTotal = 0;
  let vatTotal = 0;

  const formattedItems = (items || []).map((item, idx) => {
    const qty = round2(item.quantity || 0);
    const unitPrice = round2(item.unit_price || 0);
    const lineSub = round2(item.subtotal ?? qty * unitPrice);
    const rate = round2(item.tax_percentage || 0);
    const vatAmt = round2((lineSub * rate) / 100);
    const withVat = round2(lineSub + vatAmt);
    taxableTotal = round2(taxableTotal + lineSub);
    vatTotal = round2(vatTotal + vatAmt);
    return {
      sl: idx + 1,
      product_name: item.product_name || item.name || '',
      sku: item.sku || '',
      quantity: qty,
      unit_price: unitPrice,
      taxable_value: lineSub,
      vat_rate: rate,
      vat_amount: vatAmt,
      total_with_vat: withVat,
    };
  });

  const orderVat = round2(order.tax_amount || vatTotal);
  const grandTotal = round2(order.total_amount || (taxableTotal + orderVat - Number(order.discount_amount || 0)));

  return {
    form_code: 'MUSHAK-6.3',
    form_title_bn: 'কর চালানপত্র (মূসক-৬.৩)',
    invoice_number: order.order_number || '',
    issue_date: order.order_date ? String(order.order_date).slice(0, 10) : '',
    seller: {
      name: business.business_name || business.business_name_en || '',
      name_en: business.business_name_en || '',
      bin_number: business.tin_number || '',
      address: business.address || '',
      phone: business.phone || '',
      receipt_header: settings.receipt_header || '',
    },
    buyer: {
      name: order.customer_name || 'সাধারণ ক্রেতা',
      phone: order.customer_phone || '',
      address: order.customer_address || '',
    },
    items: formattedItems,
    totals: {
      taxable_value: taxableTotal,
      discount_amount: round2(order.discount_amount || 0),
      vat_amount: orderVat,
      grand_total: grandTotal,
    },
  };
}

module.exports = { computeLineVat, summarizeVatPeriod, buildMushak63, round2 };
