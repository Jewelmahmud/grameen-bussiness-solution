import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ProformaTab from '../ProformaTab';
import DeliveriesDialog from '../DeliveriesDialog';
import SalespersonSelect from '../SalespersonSelect';
import SalesListPage from '../../pages/inventory/SalesListPage';
import { buildDocumentPayload, documentPrintOptions } from '../salesDocData';
import { buildPosSalePayload } from '../../pos/posCheckout';
import { attachmentApi, businessSettingsApi, salesApi, settingsApi } from '../../services/ErpApiService';

const PRODUCTS = [
  { product_uuid: 'p-1', name: 'রড', selling_price: '500' },
  { product_uuid: 'p-2', name: 'সিমেন্ট', selling_price: '450' },
];

const deps = (api = {}) => ({
  api: {
    listProformas: jest.fn().mockResolvedValue([
      { order_uuid: 'o-1', order_number: 'PRO-202611-0001', order_date: '2026-11-28', customer_name: 'করিম', item_count: 1, total_amount: '1000', salesperson_name: 'রফিক' },
    ]),
    createProforma: jest.fn().mockResolvedValue({ order_number: 'PRO-202611-0002' }),
    listSalespeople: jest.fn().mockResolvedValue([{ uuid: 's-1', name: 'রফিক', kind: 'staff' }]),
    getSale: jest.fn().mockResolvedValue({
      order_number: 'PRO-202611-0001', order_date: '2026-11-28', customer_name: 'করিম', total_amount: '1000', discount_amount: '0', tax_amount: '0',
      items: [{ product_name: 'রড', quantity: '2', unit_price: '500', total: '1000' }],
    }),
    ...api,
  },
  catalog: { listProducts: jest.fn().mockResolvedValue(PRODUCTS) },
  customers: { listCustomers: jest.fn().mockResolvedValue([{ user_uuid: 'c-1', name: 'করিম', phone: '017' }]) },
});

describe('buildDocumentPayload', () => {
  it('sends only filled lines and chosen parties; the server works out the amounts', () => {
    expect(buildDocumentPayload({
      customerUuid: '', salespersonUuid: 's-1', discount: '50', note: ' ',
      lines: [{ productId: 'p-1', quantity: '2', price: '500' }, { productId: '', quantity: '1', price: '1' }],
    })).toEqual({ salesperson_uuid: 's-1', discount_amount: 50, items: [{ product_uuid: 'p-1', quantity: 2, unit_price: 500 }] });
  });

  it('puts lines and total on the printed document', () => {
    const doc = documentPrintOptions('প্রোফর্মা ইনভয়েস', {
      order_number: 'PRO-1', order_date: '2026-11-28', total_amount: '950', discount_amount: '50', tax_amount: '0',
      items: [{ product_name: 'রড', quantity: '2', unit_price: '500', total: '1000' }],
    });
    expect(doc.title).toBe('প্রোফর্মা ইনভয়েস PRO-1');
    expect(doc.rows[0][0]).toBe('রড');
    expect(doc.rows.map((r) => r[0])).toEqual(['রড', 'ছাড়', 'সর্বমোট']);
  });
});

describe('ProformaTab', () => {
  it('lists proformas and saves a new one with two lines', async () => {
    const d = deps();
    render(<ProformaTab {...d} />);
    expect(await screen.findByText('PRO-202611-0001')).toBeInTheDocument();
    expect(screen.getByText('রফিক')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'নতুন প্রোফর্মা' }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByRole('option', { name: /করিম/ });
    await userEvent.selectOptions(within(dialog).getByLabelText('ক্রেতা'), 'c-1');
    await userEvent.selectOptions(await within(dialog).findByLabelText('বিক্রয়কর্মী'), 's-1');
    await userEvent.selectOptions(within(dialog).getByLabelText('পণ্য'), 'p-1');
    await userEvent.type(within(dialog).getByLabelText('পরিমাণ'), '2');
    await userEvent.click(within(dialog).getByRole('button', { name: 'আরেকটি পণ্য' }));
    await userEvent.selectOptions(within(dialog).getAllByLabelText('পণ্য')[1], 'p-2');
    await userEvent.type(within(dialog).getAllByLabelText('পরিমাণ')[1], '3');
    await userEvent.click(within(dialog).getByRole('button', { name: 'প্রোফর্মা সংরক্ষণ করুন' }));

    await waitFor(() => expect(d.api.createProforma).toHaveBeenCalledWith({
      customer_uuid: 'c-1',
      salesperson_uuid: 's-1',
      discount_amount: 0,
      items: [{ product_uuid: 'p-1', quantity: 2, unit_price: 500 }, { product_uuid: 'p-2', quantity: 3, unit_price: 450 }],
    }));
  });

  it('shows why a proforma was refused and keeps the dialog open', async () => {
    const d = deps({ createProforma: jest.fn().mockRejectedValue({ response: { data: { message: 'গ্রাহক পাওয়া যায়নি' } } }) });
    render(<ProformaTab {...d} />);
    await userEvent.click(await screen.findByRole('button', { name: 'নতুন প্রোফর্মা' }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByRole('option', { name: /রড/ });
    await userEvent.selectOptions(within(dialog).getByLabelText('পণ্য'), 'p-1');
    await userEvent.type(within(dialog).getByLabelText('পরিমাণ'), '1');
    await userEvent.click(within(dialog).getByRole('button', { name: 'প্রোফর্মা সংরক্ষণ করুন' }));
    expect(await within(dialog).findByText('গ্রাহক পাওয়া যায়নি')).toBeInTheDocument();
  });

  it('prints a proforma with its lines', async () => {
    const d = deps();
    const print = jest.fn().mockReturnValue(true);
    render(<ProformaTab {...d} print={print} />);
    await userEvent.click(await screen.findByRole('button', { name: 'প্রিন্ট: PRO-202611-0001' }));
    await waitFor(() => expect(print).toHaveBeenCalled());
    expect(d.api.getSale).toHaveBeenCalledWith('o-1');
    expect(print.mock.calls[0][0].rows[0][0]).toBe('রড');
  });
});

describe('DeliveriesDialog', () => {
  const state = {
    order: { order_number: 'POS-1' },
    items: [
      { product_uuid: 'p-1', product_name: 'রড', ordered_quantity: 10, delivered_quantity: 4, remaining_quantity: 6 },
      { product_uuid: 'p-2', product_name: 'সিমেন্ট', ordered_quantity: 2, delivered_quantity: 2, remaining_quantity: 0 },
    ],
    challans: [{ challan_uuid: 'ch-1', challan_number: 'CHN-202611-0001', delivery_date: '2026-11-27', driver_name: 'জসিম', items: [{ product_name: 'রড', quantity: 4 }] }],
  };

  it('shows what is left and past challans, and writes a new challan', async () => {
    const api = {
      listDeliveries: jest.fn().mockResolvedValue(state),
      createPartialDelivery: jest.fn().mockResolvedValue({ challan_number: 'CHN-202611-0002' }),
    };
    render(<DeliveriesDialog open orderUuid="o-1" api={api} onClose={() => {}} />);
    expect(await screen.findByText('CHN-202611-0001')).toBeInTheDocument();
    expect(screen.queryByLabelText('এবার দেবেন: সিমেন্ট')).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('এবার দেবেন: রড'), '5');
    await userEvent.type(screen.getByLabelText('চালকের নাম'), 'জসিম');
    await userEvent.click(screen.getByRole('button', { name: 'চালান তৈরি করুন' }));
    await waitFor(() => expect(api.createPartialDelivery).toHaveBeenCalledWith('o-1', {
      items: [{ product_uuid: 'p-1', quantity: 5 }], driver_name: 'জসিম',
    }));
    expect(await screen.findByText(/CHN-202611-0002/)).toBeInTheDocument();
    expect(api.listDeliveries).toHaveBeenCalledTimes(2);
  });

  it('prints a past challan without prices', async () => {
    const print = jest.fn().mockReturnValue(true);
    render(<DeliveriesDialog open orderUuid="o-1" api={{ listDeliveries: jest.fn().mockResolvedValue(state) }} print={print} onClose={() => {}} />);
    await userEvent.click(await screen.findByRole('button', { name: 'চালান প্রিন্ট: CHN-202611-0001' }));
    expect(print.mock.calls[0][0].headers).toEqual(['পণ্য', 'পরিমাণ']);
    expect(print.mock.calls[0][0].rows).toEqual([['রড', 4]]);
  });
});

describe('salesperson', () => {
  it('is offered from the business and hidden when there is nobody to choose', async () => {
    const onChange = jest.fn();
    const { rerender } = render(<SalespersonSelect value="" onChange={onChange} api={{ listSalespeople: jest.fn().mockResolvedValue([{ uuid: 's-1', name: 'রফিক' }]) }} />);
    await userEvent.selectOptions(await screen.findByLabelText('বিক্রয়কর্মী'), 's-1');
    expect(onChange).toHaveBeenCalledWith('s-1');
    const empty = { listSalespeople: jest.fn().mockResolvedValue([]) };
    rerender(<SalespersonSelect value="" onChange={onChange} api={empty} />);
    await waitFor(() => expect(screen.queryByLabelText('বিক্রয়কর্মী')).not.toBeInTheDocument());
  });

  it('goes with a POS sale', () => {
    const body = buildPosSalePayload({ cart: [{ id: 'p-1', quantity: 1, price: 10 }], paymentMethod: 'cash', salespersonUuid: 's-1' });
    expect(body.salesperson_uuid).toBe('s-1');
    expect(buildPosSalePayload({ cart: [], paymentMethod: 'cash' })).not.toHaveProperty('salesperson_uuid');
  });

  it('opens the real invoice of a sale, and the list can be printed or exported', async () => {
    jest.spyOn(salesApi, 'listSales').mockResolvedValue([
      { order_uuid: 'o-9', order_number: 'POS-261128-11111', order_date: '2026-11-28', total_amount: 1000, item_count: 1, status: 'completed', sale_type: 'pos' },
    ]);
    const getSale = jest.spyOn(salesApi, 'getSale').mockResolvedValue({
      order_uuid: 'o-9', order_number: 'POS-261128-11111', order_date: '2026-11-28', total_amount: '1000', paid_amount: '1000', due_amount: '0', status: 'completed',
      items: [{ product_name: 'Test Phone X1', quantity: 1, unit_price: 1000, total: 1000 }],
    });
    jest.spyOn(attachmentApi, 'list').mockResolvedValue([]);
    jest.spyOn(settingsApi, 'getBusinessProfile').mockResolvedValue({ business_name: 'টেস্ট মোবাইল শপ' });
    jest.spyOn(settingsApi, 'getTenantSettings').mockResolvedValue({});
    jest.spyOn(businessSettingsApi, 'get').mockResolvedValue({ settings: {} });
    render(<SalesListPage />);

    const row = await screen.findByRole('row', { name: /POS-261128-11111/ });
    expect(within(row).getByText('২৮/১১/২০২৬')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'প্রিন্ট' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'CSV' })).toBeEnabled();

    await userEvent.click(within(row).getByRole('button', { name: 'ইনভয়েস: POS-261128-11111' }));

    const preview = await screen.findByTitle('ইনভয়েস প্রিভিউ');
    expect(getSale).toHaveBeenCalledWith('o-9');
    expect(preview.getAttribute('srcdoc')).toContain('টেস্ট মোবাইল শপ');
    expect(preview.getAttribute('srcdoc')).toContain('Test Phone X1');
    expect(document.body.textContent).not.toContain('হাবিব ট্রেডার্স');
  });

  it('is listed with each sale, with the item count the server sends', async () => {
    jest.spyOn(salesApi, 'listSales').mockResolvedValue([
      { order_uuid: 'o-9', order_number: 'POS-261128-11111', order_date: '2026-11-28', total_amount: 1000, item_count: 3, salesperson_name: 'রফিক', status: 'completed', sale_type: 'pos' },
      { order_uuid: 'o-8', order_number: 'PRO-202611-0001', order_date: '2026-11-28', total_amount: 50, sale_type: 'proforma' },
    ]);
    render(<SalesListPage />);
    expect(await screen.findByText('POS-261128-11111')).toBeInTheDocument();
    expect(screen.getByText('রফিক')).toBeInTheDocument();
    expect(screen.getByText('3 টি আইটেম')).toBeInTheDocument();
    expect(screen.queryByText('PRO-202611-0001')).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'প্রোফর্মা' })).toBeInTheDocument();
  });
});
