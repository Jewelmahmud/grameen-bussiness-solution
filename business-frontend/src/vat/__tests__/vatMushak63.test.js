import React from 'react';
import { render, screen } from '@testing-library/react';
import VatSummaryTab from '../VatSummaryTab';
import Mushak63Dialog from '../Mushak63Dialog';

describe('Bangladesh VAT & Mushak 6.3 Frontend', () => {
  it('VatSummaryTab renders BIN chip, output/input/net VAT cards, and rate rows', async () => {
    const api = {
      getVatSummary: jest.fn().mockResolvedValue({
        period: { start_date: '2026-11-01', end_date: '2026-11-26' },
        business_name: 'গ্রামীণ স্টোর',
        bin_number: '123456789-0101',
        output_vat: 1500,
        input_vat: 400,
        net_vat_payable: 1100,
        taxable_sales: 10000,
        exempt_sales: 2000,
        total_sales: 13500,
        total_purchases: 3000,
        by_rate: [{ rate: 15, taxable_amount: 10000, vat_amount: 1500, item_count: 5 }],
      }),
    };
    render(<VatSummaryTab api={api} />);
    expect(await screen.findByText(/123456789-0101/)).toBeInTheDocument();
    expect(screen.getByTestId('vat-net')).toHaveTextContent(/1,100|১,১০০/);
  });

  it('Mushak63Dialog renders official Mushak-6.3 invoice details for an order', async () => {
    const api = {
      getMushak63: jest.fn().mockResolvedValue({
        form_code: 'MUSHAK-6.3',
        form_title_bn: 'কর চালানপত্র (মূসক-৬.৩)',
        invoice_number: 'POS-261126-0005',
        issue_date: '2026-11-26',
        seller: { name: 'গ্রামীণ স্টোর', bin_number: '123456789-0101', address: 'ঢাকা', phone: '01700000000' },
        buyer: { name: 'রহিম', phone: '01800000001' },
        items: [{ sl: 1, product_name: 'স্যামসাং ফোন', sku: 'SAM-1', quantity: 1, unit_price: 10000, taxable_value: 10000, vat_rate: 15, vat_amount: 1500, total_with_vat: 11500 }],
        totals: { taxable_value: 10000, vat_amount: 1500, grand_total: 11500 },
      }),
    };
    render(<Mushak63Dialog open orderUuid="ord-1" api={api} onClose={() => {}} />);
    expect(await screen.findByText(/POS-261126-0005/)).toBeInTheDocument();
    expect(screen.getByText('স্যামসাং ফোন')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'প্রিন্ট করুন' })).toBeInTheDocument();
  });
});
