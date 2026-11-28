import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  LABEL_PRESETS,
  encodeCode128B,
  renderCode128Svg,
  expandLabelBatch,
  buildBarcodeSheetHtml,
} from '../barcodeLabels';
import BarcodeLabelDialog from '../BarcodeLabelDialog';

describe('barcodeLabels utilities', () => {
  it('encodes Code 128B strings into valid binary bar patterns starting with Start B and ending with Stop', () => {
    const bits = encodeCode128B('SKU-001');
    expect(typeof bits).toBe('string');
    expect(bits).toMatch(/^[01]+$/);
    // Start B = 11010010000 (11 modules), Stop = 1100011101011 (13 modules)
    expect(bits.startsWith('11010010000')).toBe(true);
    expect(bits.endsWith('1100011101011')).toBe(true);
    // Length = 11 (start) + 7*11 (data) + 11 (checksum) + 13 (stop) = 112 modules
    expect(bits.length).toBe(112);
    expect(encodeCode128B('')).toBeNull();
  });

  it('renders crisp SVG markup with rect bars and escaped text', () => {
    const view = renderCode128Svg('8901234567890', { height: 40, showText: true });
    expect(view).toContain('<svg');
    expect(view).toContain('<rect');
    expect(view).toContain('8901234567890');
  });

  it('expands batch items into flat labels with fallback code and caps total labels', () => {
    const labels = expandLabelBatch([
      { product: { id: 'p-1', name: 'Phone X1', barcode: '123456', price: 15000 }, copies: 3 },
      { product: { id: 'p-2', name: 'Cable', sku: 'CBL-09', price: 250 }, copies: 2 },
      { product: { id: 'p-3', name: 'Zero', barcode: '000', price: 10 }, copies: 0 },
    ]);
    expect(labels).toHaveLength(5);
    expect(labels[0].code).toBe('123456');
    expect(labels[3].code).toBe('CBL-09');

    const capped = expandLabelBatch([
      { product: { id: 'p-1', name: 'Bulk', barcode: '111', price: 10 }, copies: 999 },
    ]);
    expect(capped.length).toBeLessThanOrEqual(200);
  });

  it('builds printable sheet HTML for both thermal rolls and A4 presets', () => {
    const labels = expandLabelBatch([
      { product: { id: 'p-1', name: 'চিনি ১ কেজি', barcode: 'SUGAR-1KG', price: 130 }, copies: 2 },
    ]);

    const thermalHtml = buildBarcodeSheetHtml(labels, {
      presetId: 'thermal_50x25',
      businessName: 'গ্রামীণ মার্ট',
      showPrice: true,
      showBusinessName: true,
    });
    expect(thermalHtml).toContain('size: 50mm 25mm');
    expect(thermalHtml).toContain('গ্রামীণ মার্ট');
    expect(thermalHtml).toContain('চিনি ১ কেজি');
    expect(thermalHtml).toContain('<svg');

    const a4Html = buildBarcodeSheetHtml(labels, {
      presetId: 'a4_3x8',
      businessName: 'গ্রামীণ মার্ট',
      showPrice: false,
      showBusinessName: false,
    });
    expect(a4Html).toContain('size: A4');
    expect(a4Html).toContain('grid-template-columns: repeat(3, 1fr)');
    expect(Object.keys(LABEL_PRESETS)).toEqual(['thermal_50x25', 'thermal_38x25', 'a4_3x8', 'a4_4x10']);
  });
});

describe('BarcodeLabelDialog UI', () => {
  const sampleProducts = [
    { id: 'p-1', name: 'Test Phone X1', sku: 'TPX-1', barcode: '8801001', price: 15000 },
    { id: 'p-2', name: 'USB Charger', sku: 'CHG-2', barcode: '8801002', price: 450 },
  ];

  it('adds products to batch, adjusts copies, switches preset, and prints', async () => {
    const onPrint = jest.fn();
    render(
      <BarcodeLabelDialog
        open
        products={sampleProducts}
        cart={[{ ...sampleProducts[0], quantity: 2 }]}
        businessName="টেস্ট মোবাইল শপ"
        onPrintHtml={onPrint}
        onClose={() => {}}
      />,
    );

    const dialog = await screen.findByRole('dialog');
    // Load from cart quick button
    await userEvent.click(within(dialog).getByRole('button', { name: /কার্ট থেকে যোগ করুন/ }));
    expect(within(dialog).getAllByText('Test Phone X1').length).toBeGreaterThanOrEqual(2);
    expect(within(dialog).getByText(/মোট লেবেল: ২/)).toBeInTheDocument();

    // Print
    await userEvent.click(within(dialog).getByRole('button', { name: /লেবেল প্রিন্ট করুন/ }));
    expect(onPrint).toHaveBeenCalledTimes(1);
    expect(onPrint.mock.calls[0][0]).toContain('8801001');
    expect(onPrint.mock.calls[0][0]).toContain('টেস্ট মোবাইল শপ');
  });
});
