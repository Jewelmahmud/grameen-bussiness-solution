import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SalesOrdersTab from '../SalesOrdersTab';
import QuotationsTab from '../QuotationsTab';
import { salesApi } from '../../services/ErpApiService';

const ORDER = {
  order_uuid: 'so-1', order_number: 'SO-202611-0001', order_date: '2026-11-28', customer_name: 'করিম',
  total_amount: '2000', ordered_quantity: 4, delivered_quantity: 1, state: 'partial',
};
const DETAIL = {
  order: ORDER,
  items: [
    { product_uuid: 'p-1', product_name: 'রড', ordered_quantity: 4, delivered_quantity: 1, remaining_quantity: 3, requires_serial: false },
  ],
  deliveries: [{ challan_uuid: 'ch-1', challan_number: 'CHN-202611-0001', delivery_date: '2026-11-27', sale_number: 'POS-1', sale_total: '500', items: [{ product_name: 'রড', quantity: 1 }] }],
};

const deps = (api = {}) => ({
  api: {
    listSalesOrders: jest.fn().mockResolvedValue([ORDER, { ...ORDER, order_uuid: 'so-2', order_number: 'SO-202611-0002', state: 'delivered' }]),
    getSalesOrder: jest.fn().mockResolvedValue(DETAIL),
    createSalesOrder: jest.fn().mockResolvedValue({ order_number: 'SO-202611-0003' }),
    deliverSalesOrder: jest.fn().mockResolvedValue({ sale: { order_number: 'POS-2', total_amount: 1000 }, challan: { challan_number: 'CHN-202611-0002' }, complete: false }),
    cancelSalesOrder: jest.fn().mockResolvedValue({ status: 'cancelled' }),
    listSalespeople: jest.fn().mockResolvedValue([]),
    getSale: jest.fn().mockResolvedValue({ order_number: 'SO-202611-0001', items: [], total_amount: '2000' }),
    ...api,
  },
  catalog: { listProducts: jest.fn().mockResolvedValue([{ product_uuid: 'p-1', name: 'রড', selling_price: '500' }]) },
  customers: { listCustomers: jest.fn().mockResolvedValue([]) },
});

it('the default API has every call the sales order screens make', () => {
  ['listSalesOrders', 'getSalesOrder', 'createSalesOrder', 'deliverSalesOrder', 'cancelSalesOrder', 'quotationToOrder', 'getSale', 'listSalespeople']
    .forEach((fn) => expect(typeof salesApi[fn]).toBe('function'));
});

it('lists orders with their state; a finished order offers no delivery or cancel', async () => {
  render(<SalesOrdersTab {...deps()} />);
  expect(await screen.findByText('SO-202611-0001')).toBeInTheDocument();
  expect(screen.getByText('আংশিক ডেলিভারি')).toBeInTheDocument();
  expect(screen.getByText('ডেলিভারি সম্পন্ন')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'ডেলিভারি: SO-202611-0001' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'বাতিল: SO-202611-0002' })).not.toBeInTheDocument();
});

it('takes a new order', async () => {
  const d = deps();
  render(<SalesOrdersTab {...d} />);
  await userEvent.click(await screen.findByRole('button', { name: 'নতুন সেলস অর্ডার' }));
  const dialog = await screen.findByRole('dialog');
  await within(dialog).findByRole('option', { name: /রড/ });
  await userEvent.selectOptions(within(dialog).getByLabelText('পণ্য'), 'p-1');
  await userEvent.type(within(dialog).getByLabelText('পরিমাণ'), '4');
  await userEvent.click(within(dialog).getByRole('button', { name: 'অর্ডার সংরক্ষণ করুন' }));
  await waitFor(() => expect(d.api.createSalesOrder).toHaveBeenCalledWith({ discount_amount: 0, items: [{ product_uuid: 'p-1', quantity: 4, unit_price: 500 }] }));
});

it('delivers part of an order with a payment method and shows the sale it made', async () => {
  const d = deps();
  render(<SalesOrdersTab {...d} />);
  await userEvent.click(await screen.findByRole('button', { name: 'ডেলিভারি: SO-202611-0001' }));
  const dialog = await screen.findByRole('dialog');
  expect(await within(dialog).findByText('CHN-202611-0001')).toBeInTheDocument();
  const input = within(dialog).getByLabelText('এবার দেবেন: রড');
  await userEvent.type(input, '2');
  await userEvent.selectOptions(within(dialog).getByLabelText('পেমেন্ট পদ্ধতি'), 'mobile_banking');
  await userEvent.click(within(dialog).getByRole('button', { name: 'ডেলিভারি দিন ও বিক্রয় করুন' }));
  await waitFor(() => expect(d.api.deliverSalesOrder).toHaveBeenCalledWith('so-1', {
    items: [{ product_uuid: 'p-1', quantity: 2 }], payment_method: 'mobile_banking',
  }));
  expect(await within(dialog).findByText(/POS-2/)).toBeInTheDocument();
});

it('asks for serial numbers before delivering a serial-tracked product', async () => {
  const d = deps({ getSalesOrder: jest.fn().mockResolvedValue({ ...DETAIL, items: [{ ...DETAIL.items[0], requires_serial: true }] }) });
  render(<SalesOrdersTab {...d} />);
  await userEvent.click(await screen.findByRole('button', { name: 'ডেলিভারি: SO-202611-0001' }));
  await userEvent.type(await screen.findByLabelText('এবার দেবেন: রড'), '1');
  await userEvent.click(screen.getByRole('button', { name: 'ডেলিভারি দিন ও বিক্রয় করুন' }));
  expect(await screen.findByText('Warranty details')).toBeInTheDocument();
  expect(d.api.deliverSalesOrder).not.toHaveBeenCalled();
});

it('cancels an order after a confirmation', async () => {
  const d = deps();
  render(<SalesOrdersTab {...d} />);
  await userEvent.click(await screen.findByRole('button', { name: 'বাতিল: SO-202611-0001' }));
  await userEvent.click(await screen.findByRole('button', { name: 'অর্ডার বাতিল করুন' }));
  await waitFor(() => expect(d.api.cancelSalesOrder).toHaveBeenCalledWith('so-1'));
});

it('turns a quotation into a sales order', async () => {
  const api = {
    listQuotations: jest.fn().mockResolvedValue([{ order_uuid: 'q-1', order_number: 'QTN-1', status: 'pending', total_amount: '10' }]),
    quotationToOrder: jest.fn().mockResolvedValue({ order_number: 'SO-9' }),
  };
  render(<QuotationsTab api={api} />);
  await userEvent.click(await screen.findByRole('button', { name: 'অর্ডারে রূপান্তর: QTN-1' }));
  await waitFor(() => expect(api.quotationToOrder).toHaveBeenCalledWith('q-1'));
  expect(await screen.findByText(/SO-9/)).toBeInTheDocument();
});
