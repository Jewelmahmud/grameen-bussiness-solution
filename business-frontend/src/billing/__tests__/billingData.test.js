import {
  BILLING_STATUS_META,
  BILLING_ACTION_LABELS,
  formatBillingAmount,
  formatBillingDate,
  invoicesToCsvRows,
} from '../billingData';

describe('billingData helpers', () => {
  test('maps every lifecycle state to Bangla label and MUI color', () => {
    expect(BILLING_STATUS_META.active).toEqual({ label: 'সক্রিয়', color: 'success' });
    expect(BILLING_STATUS_META.trial).toEqual({ label: 'ট্রায়াল', color: 'info' });
    expect(BILLING_STATUS_META.grace).toEqual({ label: 'গ্রেস পিরিয়ড', color: 'warning' });
    expect(BILLING_STATUS_META.expired).toEqual({ label: 'মেয়াদোত্তীর্ণ', color: 'error' });
    expect(BILLING_STATUS_META.free).toEqual({ label: 'ফ্রি', color: 'default' });
    expect(BILLING_STATUS_META.legacy).toEqual({ label: 'লিগ্যাসি', color: 'primary' });
  });

  test('maps billing actions to readable Bangla labels', () => {
    expect(BILLING_ACTION_LABELS.upgrade).toBe('আপগ্রেড');
    expect(BILLING_ACTION_LABELS.downgrade).toBe('ডাউনগ্রেড');
    expect(BILLING_ACTION_LABELS.renew).toBe('রিনিউ');
    expect(BILLING_ACTION_LABELS.trial).toBe('ফ্রি ট্রায়াল');
  });

  test('formats BDT amounts and dates', () => {
    expect(formatBillingAmount(1199)).toMatch(/^৳/);
    expect(formatBillingAmount(null)).toBe('৳০');
    expect(formatBillingDate(null)).toBe('—');
    expect(formatBillingDate('2026-11-25')).toContain('২৫');
  });

  test('invoicesToCsvRows builds header and invoice rows', () => {
    const { headers, rows } = invoicesToCsvRows([
      {
        invoice_number: 'INV-SUB-202611-0001',
        plan_code: 'dokandar',
        billing_period: 'monthly',
        billing_action: 'upgrade',
        original_amount: '499.00',
        credit_amount: '100.00',
        net_amount: '399.00',
        status: 'paid',
        period_start: '2026-11-25',
        period_end: '2026-12-25',
      },
    ]);
    expect(headers).toHaveLength(8);
    expect(rows[0][0]).toBe('INV-SUB-202611-0001');
    expect(rows[0][5]).toBe(100);
    expect(rows[0][6]).toBe(399);
  });
});
