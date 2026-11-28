import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  RECEIPT_PROFILES,
  buildReceiptData,
  buildThermalReceiptHtml,
  escapeHtml,
  getStoredReceiptProfile,
  saveReceiptProfile,
  printHtmlDocument,
} from '../thermalReceipt';
import ThermalReceiptDialog from '../ThermalReceiptDialog';

beforeEach(() => {
  localStorage.clear();
});

describe('thermalReceipt utilities', () => {
  it('escapes HTML special characters safely', () => {
    expect(escapeHtml('<script>alert("x&y")</script>')).toBe('&lt;script&gt;alert(&quot;x&amp;y&quot;)&lt;/script&gt;');
  });

  it('persists receipt paper width profile per business (defaults to 80mm)', () => {
    expect(getStoredReceiptProfile('biz-1')).toBe('80mm');
    saveReceiptProfile('biz-1', '58mm');
    expect(getStoredReceiptProfile('biz-1')).toBe('58mm');
    expect(getStoredReceiptProfile('biz-2')).toBe('80mm');
    // Invalid profile falls back to 80mm
    saveReceiptProfile('biz-1', '999mm');
    expect(getStoredReceiptProfile('biz-1')).toBe('80mm');
  });

  it('builds normalized receipt data including split tenders and serials', () => {
    const receipt = buildReceiptData({
      order: { order_number: 'ORD-202611-0042', total_amount: 950, created_at: '2026-11-28T10:30:00+06:00' },
      cart: [
        { id: 'p-1', name: 'Test Phone X1', price: 1000, quantity: 1 },
      ],
      discountAmount: 50,
      paymentMethod: 'split',
      splitTenders: [
        { method: 'cash', amount: 500 },
        { method: 'mobile_banking', amount: 450 },
      ],
      serials: { 'p-1': ['IMEI-123456789'] },
      customer: { name: 'করিম উদ্দিন', phone: '01711000111' },
      business: { business_name_bn: 'রহিম মোবাইল শপ', address: 'ঢাকা', phone: '01811000222' },
    });

    expect(receipt.orderNumber).toBe('ORD-202611-0042');
    expect(receipt.businessName).toBe('রহিম মোবাইল শপ');
    expect(receipt.subtotal).toBe(1000);
    expect(receipt.discount).toBe(50);
    expect(receipt.total).toBe(950);
    expect(receipt.items).toHaveLength(1);
    expect(receipt.items[0].serials).toEqual(['IMEI-123456789']);
    expect(receipt.splitBreakdown).toHaveLength(2);
    expect(receipt.customerName).toBe('করিম উদ্দিন');
  });

  it('generates 80mm and 58mm thermal print HTML with @page sizing and escaped values', () => {
    const receipt = buildReceiptData({
      order: { order_number: 'ORD-01' },
      cart: [{ id: 'p-1', name: 'চাল <প্রিমিয়াম>', price: 75, quantity: 2 }],
      discountAmount: 10,
      paymentMethod: 'cash',
      business: { business_name_en: 'Grameen Mart' },
    });

    const html80 = buildThermalReceiptHtml(receipt, '80mm');
    expect(html80).toContain('size: 80mm auto');
    expect(html80).toContain('width: 80mm');
    expect(html80).toContain('ORD-01');
    expect(html80).toContain('চাল &lt;প্রিমিয়াম&gt;');
    expect(html80).toContain('Grameen Mart');

    const html58 = buildThermalReceiptHtml(receipt, '58mm');
    expect(html58).toContain('size: 58mm auto');
    expect(html58).toContain('width: 58mm');
    expect(Object.keys(RECEIPT_PROFILES)).toEqual(['80mm', '58mm']);
  });

  it('printHtmlDocument writes HTML and triggers print on the opened window', () => {
    const fakeWin = {
      document: { open: jest.fn(), write: jest.fn(), close: jest.fn() },
      focus: jest.fn(),
      print: jest.fn(),
      close: jest.fn(),
    };
    const ok = printHtmlDocument('<html><body>Test</body></html>', () => fakeWin);
    expect(ok).toBe(true);
    expect(fakeWin.document.write).toHaveBeenCalledWith('<html><body>Test</body></html>');
    expect(fakeWin.print).toHaveBeenCalledTimes(1);
  });
});

describe('ThermalReceiptDialog UI', () => {
  it('renders receipt preview, switches paper width profile, and prints', async () => {
    const receipt = buildReceiptData({
      order: { order_number: 'ORD-202611-0099' },
      cart: [{ id: 'p-1', name: 'মিনিকেট চাল', price: 80, quantity: 3 }],
      discountAmount: 20,
      paymentMethod: 'cash',
      business: { business_name_bn: 'গ্রামীণ স্টোর' },
    });
    const onPrint = jest.fn();
    const onClose = jest.fn();

    render(
      <ThermalReceiptDialog
        open
        receipt={receipt}
        businessId="biz-1"
        onPrintHtml={onPrint}
        onClose={onClose}
      />,
    );

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('গ্রামীণ স্টোর')).toBeInTheDocument();
    expect(within(dialog).getByText(/ORD-202611-0099/)).toBeInTheDocument();
    expect(within(dialog).getByText(/মিনিকেট চাল/)).toBeInTheDocument();

    // Switch to 58mm profile
    await userEvent.click(within(dialog).getByRole('button', { name: /৫৮ মিমি/ }));
    expect(getStoredReceiptProfile('biz-1')).toBe('58mm');

    // Click Print
    await userEvent.click(within(dialog).getByRole('button', { name: /রসিদ প্রিন্ট করুন/ }));
    expect(onPrint).toHaveBeenCalledTimes(1);
    expect(onPrint.mock.calls[0][0]).toContain('size: 58mm auto');
  });
});
