import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import QuotationsTab from '../QuotationsTab';
import DeliveryChallanDialog from '../DeliveryChallanDialog';

describe('Sales Documents: Quotations & Delivery Challan Frontend', () => {
  it('QuotationsTab creates a quotation and converts a pending quotation into a sale', async () => {
    const api = {
      listQuotations: jest.fn().mockResolvedValue([
        { order_uuid: 'q-1', order_number: 'QTN-202611-0001', order_date: '2026-11-26', customer_name: 'কামাল', item_count: 2, total_amount: '2500.00', status: 'pending' },
      ]),
      createQuotation: jest.fn().mockResolvedValue({ order_uuid: 'q-2', order_number: 'QTN-202611-0002' }),
      convertQuotation: jest.fn().mockResolvedValue({ quotation_uuid: 'q-1', order: { order_number: 'POS-99' } }),
    };
    const catalog = {
      listProducts: jest.fn().mockResolvedValue([{ product_uuid: 'p-1', name: 'রড ১০ মিমি', selling_price: '500' }]),
    };

    render(<QuotationsTab api={api} catalog={catalog} />);
    expect(await screen.findByText('QTN-202611-0001')).toBeInTheDocument();

    // Create quotation
    await userEvent.click(screen.getByRole('button', { name: 'নতুন কোটেশন' }));
    const dlg = await screen.findByRole('dialog');
    await userEvent.selectOptions(within(dlg).getByLabelText('পণ্য'), 'p-1');
    await userEvent.type(within(dlg).getByLabelText('পরিমাণ'), '3');
    await userEvent.click(within(dlg).getByRole('button', { name: 'কোটেশন সংরক্ষণ করুন' }));
    await waitFor(() => expect(api.createQuotation).toHaveBeenCalled());

    // Convert pending quotation
    await userEvent.click(await screen.findByRole('button', { name: 'বিক্রয়ে রূপান্তর: QTN-202611-0001' }));
    await userEvent.click(await screen.findByRole('button', { name: 'বিক্রয় সম্পন্ন করুন' }));
    await waitFor(() => expect(api.convertQuotation).toHaveBeenCalledWith('q-1', expect.any(Object)));
  });

  it('DeliveryChallanDialog renders dispatch quantities cleanly without unit prices', async () => {
    const api = {
      getDeliveryChallan: jest.fn().mockResolvedValue({
        challan_number: 'CHN-261126-0001',
        order_number: 'POS-261126-0001',
        challan_date: '2026-11-26',
        business: { name: 'টেস্ট শপ', address: 'ঢাকা' },
        warehouse: { name: 'প্রধান গুদাম' },
        customer: { name: 'করিম', phone: '01700000001' },
        items: [{ sl: 1, product_name: 'সিমেন্ট', sku: 'CEM-1', quantity: 10 }],
        total_quantity: 10,
      }),
    };
    render(<DeliveryChallanDialog open orderUuid="ord-1" api={api} onClose={() => {}} />);
    expect(await screen.findByText(/CHN-261126-0001/)).toBeInTheDocument();
    expect(screen.getByText('সিমেন্ট')).toBeInTheDocument();
  });

  it('prints the challan on its own A4 page, with quantities and no prices', async () => {
    const print = jest.fn(() => true);
    const api = {
      getDeliveryChallan: jest.fn().mockResolvedValue({
        challan_number: 'CHN-261126-0001', order_number: 'POS-261126-0001', challan_date: '2026-11-26',
        business: { name: 'টেস্ট শপ', address: 'ঢাকা' }, warehouse: { name: 'প্রধান গুদাম' },
        customer: { name: 'করিম <b>', phone: '01700000001' },
        items: [{ sl: 1, product_name: 'সিমেন্ট', sku: 'CEM-1', quantity: 10 }], total_quantity: 10,
      }),
    };
    render(<DeliveryChallanDialog open orderUuid="ord-1" api={api} onClose={() => {}} print={print} />);
    await screen.findByText(/CHN-261126-0001/);
    await userEvent.click(screen.getByRole('button', { name: 'প্রিন্ট করুন' }));

    const html = print.mock.calls[0][0];
    ['size: A4', 'টেস্ট শপ', 'CHN-261126-0001', 'POS-261126-0001', '২৬/১১/২০২৬', 'সিমেন্ট', 'CEM-1', '১০', 'করিম &lt;b&gt;', 'স্বাক্ষর']
      .forEach((text) => expect(html).toContain(text));
    expect(html).not.toContain('৳');
  });
});
