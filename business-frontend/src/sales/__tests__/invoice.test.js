import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { buildInvoiceHtml, invoiceTexts, saleCustomer } from '../invoiceHtml';
import { shareLinks, shareText } from '../shareInvoice';
import InvoiceDialog from '../InvoiceDialog';
import { withShopDetails } from '../useInvoiceBusiness';

const business = {
  business_name: 'রহিম মোবাইল শপ', business_name_en: 'Rahim Mobile', address: 'মিরপুর, ঢাকা', phone: '01811000222',
  tin_number: '1234567',
};
const order = {
  order_uuid: 'o1', order_number: 'DHK-261128-12345', order_date: '2026-11-28', status: 'completed',
  customer_name: 'করিম', customer_phone: '01711-000111', salesperson_name: 'সেলিম', payment_method: 'cash',
  subtotal: '1000.00', discount_amount: '50.00', tax_amount: '0.00', total_amount: '950.00',
  paid_amount: '900.00', due_amount: '50.00', notes: null,
  items: [{ product_name: 'ফোন <X1>', quantity: '2.000', unit_price: '500.00', discount_amount: '0', total: '1000.00' }],
};
const texts = { header: 'বিসমিল্লাহ', footer: 'আবার আসবেন', terms: '৭ দিনের মধ্যে বদল' };

describe('invoiceTexts', () => {
  it('takes the business texts, falling back to the receipt texts of the account settings', () => {
    expect(invoiceTexts(
      { settings: { invoice_header: 'ক', invoice_footer: null, invoice_terms: 'শ' } },
      { receipt_header: 'খ', receipt_footer: 'গ' },
    )).toEqual({ header: 'ক', footer: 'গ', terms: 'শ' });
    expect(invoiceTexts(null, null)).toEqual({ header: '', footer: '', terms: '' });
  });
});

describe('saleCustomer', () => {
  it('uses the walk-in name saved with the sale when there is no customer account', () => {
    expect(saleCustomer({ notes: 'x\n[customer] {"name":"হাসান","phone":"01911000333"}' }))
      .toEqual({ name: 'হাসান', phone: '01911000333' });
    expect(saleCustomer({ notes: '[customer] {broken' })).toEqual({ name: '', phone: '' });
    expect(saleCustomer({ customer_name: 'করিম', customer_phone: '017', notes: '[customer] {"name":"x"}' }))
      .toEqual({ name: 'করিম', phone: '017' });
  });
});

describe('buildInvoiceHtml', () => {
  const html = buildInvoiceHtml(order, business, texts);

  it('is an A4 invoice of this business with its own header, footer and terms', () => {
    expect(html).toContain('size: A4');
    ['রহিম মোবাইল শপ', 'মিরপুর, ঢাকা', '01811000222', 'বিসমিল্লাহ', 'আবার আসবেন', '৭ দিনের মধ্যে বদল', 'DHK-261128-12345']
      .forEach((text) => expect(html).toContain(text));
    expect(html).not.toContain('হাবিব ট্রেডার্স');
  });

  it('lists the item lines and the server\'s amounts, escaped', () => {
    expect(html).toContain('ফোন &lt;X1&gt;');
    expect(html).not.toContain('<X1>');
    ['২৮/১১/২০২৬', 'করিম', 'সেলিম', '৳৫০০.০০', '৳১,০০০.০০', '৳৯৫০.০০', '৳৯০০.০০', '৳৫০.০০', 'নগদ']
      .forEach((text) => expect(html).toContain(text));
  });

  it('says the paid and due amounts are those of the day of the sale, since later collections are not on the sale', () => {
    expect(html).toContain('বিক্রয়ের সময় পরিশোধিত');
    expect(html).toContain('বিক্রয়ের সময় বাকি');
    const text = shareText(order, business);
    expect(text).toContain('বিক্রয়ের সময় পরিশোধিত: ৳৯০০');
    expect(text).toContain('বিক্রয়ের সময় বাকি: ৳৫০');
  });

  it('marks a cancelled sale', () => {
    expect(buildInvoiceHtml({ ...order, status: 'cancelled' }, business, texts)).toContain('বাতিল');
    expect(html).not.toContain('বাতিল');
  });

  it('works without a business profile or any texts', () => {
    expect(() => buildInvoiceHtml({ ...order, items: [] }, null, undefined)).not.toThrow();
  });
});

describe('sharing', () => {
  it('writes a text summary with no link or file', () => {
    const text = shareText(order, business);
    ['রহিম মোবাইল শপ', 'DHK-261128-12345', '৳৯৫০', 'বাকি', '৳৫০'].forEach((part) => expect(text).toContain(part));
    expect(text).not.toMatch(/https?:|www\./);
    expect(shareText({ ...order, due_amount: '0' }, business)).not.toContain('বাকি');
  });

  it.each([
    ['01711-000111', '8801711000111'],
    ['+880 1711 000111', '8801711000111'],
    ['০১৭১১০০০১১১', '8801711000111'],
    ['8801711000111', '8801711000111'],
  ])('sends %s to %s', (phone, number) => {
    const links = shareLinks(phone, 'হিসাব & বাকি');
    expect(links.number).toBe(number);
    expect(links.whatsapp).toBe(`https://wa.me/${number}?text=${encodeURIComponent('হিসাব & বাকি')}`);
    expect(links.sms).toBe(`sms:+${number}?body=${encodeURIComponent('হিসাব & বাকি')}`);
  });

  it('leaves the receiver to be chosen when the number is unusable', () => {
    const links = shareLinks('12345', 'x');
    expect(links.number).toBeNull();
    expect(links.whatsapp).toBe('https://wa.me/?text=x');
    expect(links.sms).toBe('sms:?body=x');
  });
});

describe('InvoiceDialog', () => {
  const apis = () => ({
    sales: { getSale: jest.fn().mockResolvedValue(order) },
    profile: {
      getBusinessProfile: jest.fn().mockResolvedValue(business),
      getTenantSettings: jest.fn().mockResolvedValue({ receipt_footer: 'পুরনো ফুটার' }),
    },
    settings: { get: jest.fn().mockResolvedValue({ settings: { invoice_header: 'বিসমিল্লাহ' } }) },
  });

  it('loads the sale with its lines and prints the A4 invoice', async () => {
    const api = apis();
    const print = jest.fn(() => true);
    render(<InvoiceDialog orderUuid="o1" onClose={() => {}} api={api} print={print} />);

    const preview = await screen.findByTitle('ইনভয়েস প্রিভিউ');
    expect(api.sales.getSale).toHaveBeenCalledWith('o1');
    expect(preview.getAttribute('srcdoc')).toContain('ফোন &lt;X1&gt;');
    expect(preview.getAttribute('srcdoc')).toContain('পুরনো ফুটার');

    fireEvent.click(screen.getByRole('button', { name: 'A4 প্রিন্ট / PDF' }));
    expect(print.mock.calls[0][0]).toContain('বিসমিল্লাহ');
  });

  it('offers WhatsApp and SMS links to the customer\'s number', async () => {
    render(<InvoiceDialog orderUuid="o1" onClose={() => {}} api={apis()} />);
    const whatsapp = await screen.findByRole('link', { name: 'WhatsApp' });
    expect(whatsapp.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/8801711000111\?text=/);
    expect(screen.getByRole('link', { name: 'SMS' }).getAttribute('href')).toMatch(/^sms:\+8801711000111\?body=/);
  });

  it('opens the POS receipt of the same sale with the business texts', async () => {
    render(<InvoiceDialog orderUuid="o1" onClose={() => {}} api={apis()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'POS রসিদ' }));

    const receipt = await screen.findByRole('dialog', { name: /থার্মাল রসিদ/ });
    expect(within(receipt).getByText('রহিম মোবাইল শপ')).toBeInTheDocument();
    expect(within(receipt).getByText('বিসমিল্লাহ')).toBeInTheDocument();
    expect(within(receipt).getByText('পুরনো ফুটার')).toBeInTheDocument();
  });

  it('still shows the invoice when the profile or settings cannot be read', async () => {
    const api = apis();
    api.profile.getBusinessProfile.mockRejectedValue(new Error('403'));
    api.settings.get.mockRejectedValue(new Error('403'));
    render(<InvoiceDialog orderUuid="o1" onClose={() => {}} api={api} />);
    expect(await screen.findByTitle('ইনভয়েস প্রিভিউ')).toBeInTheDocument();
  });

  it('shows the server message when the sale cannot be loaded', async () => {
    const api = apis();
    api.sales.getSale.mockRejectedValue({ response: { data: { message: 'বিক্রয় পাওয়া যায়নি' } } });
    render(<InvoiceDialog orderUuid="o1" onClose={() => {}} api={api} />);
    expect(await screen.findByText('বিক্রয় পাওয়া যায়নি')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTitle('ইনভয়েস প্রিভিউ')).not.toBeInTheDocument());
  });

  it('renders nothing without a sale', () => {
    const api = apis();
    render(<InvoiceDialog orderUuid={null} onClose={() => {}} api={api} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.sales.getSale).not.toHaveBeenCalled();
  });
});

describe('withShopDetails', () => {
  const receipt = { orderNumber: 'POS-1', businessName: 'গ্রামীণ বিজনেস', businessAddress: '', businessPhone: '', headerNote: '', footerNote: 'ধন্যবাদ! আবার আসবেন।' };

  it('puts the business profile and invoice texts on a counter receipt', () => {
    const out = withShopDetails(receipt, { business, texts });
    expect(out).toMatchObject({
      orderNumber: 'POS-1', businessName: 'রহিম মোবাইল শপ', businessAddress: 'মিরপুর, ঢাকা', businessPhone: '01811000222',
      headerNote: 'বিসমিল্লাহ', footerNote: 'আবার আসবেন',
    });
  });

  it('keeps what the receipt has when nothing is set, and no receipt stays none', () => {
    expect(withShopDetails(receipt, { business: null, texts: { header: '', footer: '', terms: '' } })).toEqual(receipt);
    expect(withShopDetails(null, { business, texts })).toBeNull();
  });
});
