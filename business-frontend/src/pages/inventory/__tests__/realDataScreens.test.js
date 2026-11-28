/**
 * "Remove all the fake data and use only what is real" (owner, 2026-11-28): screens show what the
 * API returns, say plainly when something is not available, and offer no control that does nothing.
 */
import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import TransactionHistory from '../TransactionHistory';
import POSConfiguration from '../POSConfiguration';
import GeneralSettingsPage from '../GeneralSettingsPage';
import ProductThumb from '../../../pos/ProductThumb';
import { purchasePrintOptions } from '../../../purchasing/purchasePrint';

const SALES = [
  {
    order_uuid: 'o-1', order_number: 'POS-261128-1', order_date: '2026-11-28', created_at: '2026-11-28T09:30:00Z',
    sale_type: 'pos', status: 'completed', payment_method: 'mobile_banking', customer_name: 'করিম', customer_phone: '01999000555',
    total_amount: '1500.00', paid_amount: '1500.00', due_amount: '0.00', item_count: 2,
  },
  {
    order_uuid: 'o-2', order_number: 'POS-261128-2', order_date: '2026-11-28', sale_type: 'pos', status: 'completed',
    payment_method: 'halkhata', customer_name: null, total_amount: '800.00', paid_amount: '0.00', due_amount: '800.00', item_count: 1,
  },
  { order_uuid: 'q-1', order_number: 'QTN-202611-0001', sale_type: 'quotation', total_amount: '999.00' },
  { order_uuid: 'p-1', order_number: 'PRO-202611-0001', sale_type: 'proforma', total_amount: '555.00' },
];

describe('TransactionHistory', () => {
  const api = (rows) => ({ listSales: jest.fn().mockResolvedValue(rows) });

  it('lists the real sales with how they were paid, leaving out quotations and proformas', async () => {
    render(<TransactionHistory api={api(SALES)} />);
    const row = await screen.findByRole('row', { name: /POS-261128-1/ });
    expect(within(row).getByText('করিম')).toBeInTheDocument();
    expect(within(row).getByText('মোবাইল ব্যাংকিং')).toBeInTheDocument();
    expect(screen.getByText('বাকি (হালখাতা)')).toBeInTheDocument();
    expect(screen.queryByText('QTN-202611-0001')).not.toBeInTheDocument();
    expect(screen.queryByText('PRO-202611-0001')).not.toBeInTheDocument();
    expect(screen.queryByText(/DBBL|TXN00/)).not.toBeInTheDocument();
  });

  it('adds up what is listed and finds a sale by receipt number or phone', async () => {
    render(<TransactionHistory api={api(SALES)} />);
    await screen.findByText('POS-261128-1');
    expect(screen.getByTestId('sales-total')).toHaveTextContent('২,৩০০');
    await userEvent.type(screen.getByLabelText('রসিদ, গ্রাহক বা ফোন দিয়ে খুঁজুন'), '01999');
    expect(screen.queryByText('POS-261128-2')).not.toBeInTheDocument();
    expect(screen.getByTestId('sales-total')).toHaveTextContent('১,৫০০');
  });

  it('asks the server for the chosen dates', async () => {
    const service = api([]);
    render(<TransactionHistory api={service} />);
    expect(await screen.findByText('কোনো লেনদেন নেই')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('শুরুর তারিখ'), { target: { value: '2026-11-01' } });
    expect(service.listSales).toHaveBeenLastCalledWith(expect.objectContaining({ start_date: '2026-11-01' }));
  });

  it('shows an error instead of rows when the list cannot be read', async () => {
    render(<TransactionHistory api={{ listSales: jest.fn().mockRejectedValue(new Error('x')) }} />);
    expect(await screen.findByText('লেনদেন লোড করা যায়নি')).toBeInTheDocument();
    expect(screen.queryByText('কোনো লেনদেন নেই')).not.toBeInTheDocument();
  });
});

describe('POSConfiguration', () => {
  it('says card terminals are not connected yet and offers nothing that only pretends', () => {
    render(<MemoryRouter><POSConfiguration /></MemoryRouter>);
    expect(screen.getByText('কার্ড মেশিন সংযোগ এখনো চালু হয়নি')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /সেভ|পরীক্ষা/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/মার্চেন্ট/)).not.toBeInTheDocument();
  });
});

describe('GeneralSettingsPage', () => {
  beforeEach(() => localStorage.clear());

  it('offers only settings that take effect', () => {
    render(<GeneralSettingsPage dataService={{}} />);
    expect(screen.getByRole('button', { name: 'ডাটা ইমপোর্ট করুন' })).toBeInTheDocument();
    [/থিম/, /ফন্ট সাইজ/, /দুই-ফ্যাক্টর/, /স্বয়ংক্রিয় ব্যাকআপ/, /সময় অঞ্চল/, /নোটিফিকেশন/, /গ্রামীণ ডেলিভারি/]
      .forEach((label) => expect(screen.queryByText(label)).not.toBeInTheDocument());
  });

  it('saves the language on this device at once and says so', () => {
    const changed = jest.fn();
    window.addEventListener('preferredLanguageChanged', changed);
    render(<GeneralSettingsPage dataService={{}} />);
    fireEvent.change(screen.getByLabelText('ভাষা'), { target: { value: 'en' } });
    expect(localStorage.getItem('preferredLanguage')).toBe('en');
    expect(changed).toHaveBeenCalled();
    expect(screen.getByText('এই ডিভাইসে ভাষা সংরক্ষণ হয়েছে')).toBeInTheDocument();
    window.removeEventListener('preferredLanguageChanged', changed);
  });
});

describe('ProductThumb', () => {
  it('shows the product\'s own picture', () => {
    render(<ProductThumb src="/uploads/x.jpg" name="চাল" />);
    expect(screen.getByRole('img', { name: 'চাল' })).toHaveAttribute('src', '/uploads/x.jpg');
  });
  it('shows an empty picture box, never a stock photo, when there is none or it fails', () => {
    const { rerender } = render(<ProductThumb src={null} name="চাল" />);
    expect(screen.getByRole('img', { name: 'চাল (ছবি নেই)' })).not.toHaveAttribute('src');
    rerender(<ProductThumb src="/uploads/gone.jpg" name="চাল" />);
    fireEvent.error(screen.getByRole('img', { name: 'চাল' }));
    expect(screen.getByRole('img', { name: 'চাল (ছবি নেই)' })).toBeInTheDocument();
  });
});

describe('purchasePrintOptions', () => {
  it('prints the order the server returned', () => {
    const options = purchasePrintOptions({
      number: 'PO-202611-0004', date: '2026-11-28', supplierName: 'করিম ট্রেডার্স', warehouseName: 'প্রধান গুদাম',
      total: 120, paid: 20, payable: 100,
      items: [{ name: 'চাল', ordered: 2, received: 1, unitCost: 60, total: 120 }],
    });
    expect(options.title).toBe('ক্রয় আদেশ PO-202611-0004');
    expect(options.subtitle).toBe('তারিখ: 2026-11-28 · সরবরাহকারী: করিম ট্রেডার্স · গুদাম: প্রধান গুদাম');
    expect(options.headers).toEqual(['পণ্য', 'অর্ডার', 'গৃহীত', 'দর', 'মোট']);
    expect(options.rows).toEqual([
      ['চাল', 2, 1, '60.00', '120.00'],
      ['', '', '', 'মোট', '120.00'],
      ['', '', '', 'পরিশোধিত', '20.00'],
      ['', '', '', 'বাকি', '100.00'],
    ]);
  });
});
