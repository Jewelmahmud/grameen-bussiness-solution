import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import DistributionPage from '../DistributionPage';
import JewelleryPage from '../JewelleryPage';
import AppointmentsRecurringPage from '../AppointmentsRecurringPage';
import OnlineChannelPage from '../OnlineChannelPage';
import { PACK_SCREENS } from '../lazyPackScreens';
import {
  distributionApi, jewelleryApi, appointmentApi, recurringApi, onlineChannelApi,
} from '../../services/ErpApiService';

describe('Phase 7 Pack Screens & Registry', () => {
  test('lazyPackScreens registers all Phase 7 packs and default APIs export every method used by screens', () => {
    expect(PACK_SCREENS.restaurant_kitchen.RestaurantPage).toBeDefined();
    expect(PACK_SCREENS.distribution_dealer.DistributionPage).toBeDefined();
    expect(PACK_SCREENS.precious_metals.JewelleryPage).toBeDefined();
    expect(PACK_SCREENS.appointment_queue.AppointmentsRecurringPage).toBeDefined();
    expect(PACK_SCREENS.subscription_recurring_billing.AppointmentsRecurringPage).toBeDefined();
    expect(PACK_SCREENS.online_marketplace_channel.OnlineChannelPage).toBeDefined();

    ['listTerritories', 'createTerritory', 'listReps', 'createRep', 'listDealers', 'createDealer', 'listOrders', 'createOrder', 'createCollection'].forEach((m) => {
      expect(typeof distributionApi[m]).toBe('function');
    });
    ['listRates', 'upsertRate', 'calculate', 'listTransactions', 'createTransaction'].forEach((m) => {
      expect(typeof jewelleryApi[m]).toBe('function');
    });
    ['listBookings', 'createBooking', 'updateStatus'].forEach((m) => {
      expect(typeof appointmentApi[m]).toBe('function');
    });
    ['listPlans', 'createPlan', 'listSubscriptions', 'createSubscription', 'listInvoices', 'generateInvoice', 'markInvoicePaid'].forEach((m) => {
      expect(typeof recurringApi[m]).toBe('function');
    });
    ['listOrders', 'createOrder', 'updateStatus', 'assignCourier'].forEach((m) => {
      expect(typeof onlineChannelApi[m]).toBe('function');
    });
  });

  test('DistributionPage renders dealers, switches tabs, and creates territory', async () => {
    const api = {
      listTerritories: jest.fn().mockResolvedValue([{ territory_uuid: 'tr1', code: 'DHK-N', name: 'Dhaka North', region: 'Dhaka' }]),
      createTerritory: jest.fn().mockResolvedValue({ territory_uuid: 'tr2' }),
      listReps: jest.fn().mockResolvedValue([{ rep_uuid: 'r1', name: 'Kamal', phone: '01722', territory_name: 'Dhaka North', monthly_target: 100000, commission_rate: 2 }]),
      listDealers: jest.fn().mockResolvedValue([{ dealer_uuid: 'd1', dealer_code: 'D-01', name: 'M/S Rahim', phone: '01711', credit_limit: 50000, current_due: 5000, commission_rate: 5 }]),
      listOrders: jest.fn().mockResolvedValue([{ order_uuid: 'o1', order_number: 'DLR-202611-0001', order_date: '2026-11-28', dealer_name: 'M/S Rahim', subtotal: 10000, commission_amount: 500, net_amount: 9500, paid_amount: 5000 }]),
    };
    render(<DistributionPage api={api} />);
    expect(await screen.findByText('D-01')).toBeInTheDocument();

    fireEvent.click(screen.getByText(/ডিলার অর্ডার \(1\)/));
    expect(await screen.findByText('DLR-202611-0001')).toBeInTheDocument();

    fireEvent.click(screen.getByText(/বিক্রয় প্রতিনিধি \(1\)/));
    expect(await screen.findByText('Kamal')).toBeInTheDocument();

    fireEvent.click(screen.getByText(/টেরিটরি \(1\)/));
    expect(await screen.findByText('DHK-N')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'নতুন টেরিটরি' }));
    fireEvent.change(screen.getByLabelText(/কোড/), { target: { value: 'CTG-S' } });
    fireEvent.change(screen.getByLabelText('নাম'), { target: { value: 'Chattogram South' } });
    fireEvent.click(screen.getByRole('button', { name: 'সংরক্ষণ' }));

    await waitFor(() => expect(api.createTerritory).toHaveBeenCalledWith({
      code: 'CTG-S',
      name: 'Chattogram South',
      region: '',
    }));
    expect(await screen.findByText('টেরিটরি যোগ হয়েছে')).toBeInTheDocument();
  });

  test('JewelleryPage calculates quote, saves transaction, and switches tabs', async () => {
    const api = {
      listRates: jest.fn().mockResolvedValue([{ rate_uuid: 'rt1', rate_date: '2026-11-28', metal_type: 'gold', karat: '22K', rate_per_gram: 12000, rate_per_bhori: 139968 }]),
      upsertRate: jest.fn().mockResolvedValue({ rate_uuid: 'rt2' }),
      listTransactions: jest.fn().mockResolvedValue([{ tx_uuid: 'tx1', tx_number: 'JWL-202611-0001', tx_date: '2026-11-28', customer_name: 'Nadia', karat: '22K', net_weight_gram: 11.664, net_payable: 152216 }]),
      calculate: jest.fn().mockResolvedValue({ netWeightGram: 11.664, netWeightBhori: 1, metalValue: 139968, vatAmount: 7248.4, netPayable: 152216.4 }),
      createTransaction: jest.fn().mockResolvedValue({ tx_uuid: 'tx2', tx_number: 'JWL-202611-0002' }),
    };
    render(<JewelleryPage api={api} />);
    expect(await screen.findByText(/স্বর্ণ ও অলংকার/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'হিসাব দেখুন' }));
    await waitFor(() => expect(api.calculate).toHaveBeenCalled());
    expect(await screen.findByText(/11\.664g \(1 ভরি\)/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'বিল সংরক্ষণ করুন' }));
    await waitFor(() => expect(api.createTransaction).toHaveBeenCalled());
    expect(await screen.findByText('JWL-202611-0001')).toBeInTheDocument();

    fireEvent.click(screen.getByText(/আজকের বাজার দর/));
    expect(await screen.findByText('22K')).toBeInTheDocument();
  });

  test('AppointmentsRecurringPage updates booking status and bills/pays recurring invoices', async () => {
    const aApi = {
      listBookings: jest.fn().mockResolvedValue([
        { booking_uuid: 'b1', token_number: 'Q-001', customer_name: 'Sadia', service_name: 'Cut', booking_date: '2026-11-28', fee: 500, status: 'waiting' },
      ]),
      createBooking: jest.fn().mockResolvedValue({ booking_uuid: 'b2' }),
      updateStatus: jest.fn().mockResolvedValue({ booking_uuid: 'b1', status: 'in_service' }),
    };
    const rApi = {
      listPlans: jest.fn().mockResolvedValue([{ plan_uuid: 'p1', name: 'Monthly Gym', billing_interval: 'monthly', amount: 1500 }]),
      listSubscriptions: jest.fn().mockResolvedValue([
        { subscription_uuid: 's1', customer_name: 'Arif', plan_name: 'Monthly Gym', billing_interval: 'monthly', amount: 1500, next_billing_date: '2026-12-01' },
      ]),
      listInvoices: jest.fn().mockResolvedValue([
        { invoice_uuid: 'i1', invoice_number: 'REC-202611-0001', customer_name: 'Arif', plan_name: 'Monthly Gym', billing_date: '2026-11-28', amount: 1500, status: 'unpaid' },
      ]),
      generateInvoice: jest.fn().mockResolvedValue({ invoice_uuid: 'i2' }),
      markInvoicePaid: jest.fn().mockResolvedValue({ invoice_uuid: 'i1', status: 'paid' }),
    };

    render(<AppointmentsRecurringPage aApi={aApi} rApi={rApi} />);
    expect(await screen.findByText('Q-001')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'শুরু' }));
    await waitFor(() => expect(aApi.updateStatus).toHaveBeenCalledWith('b1', { status: 'in_service' }));

    fireEvent.click(screen.getByText(/সাবস্ক্রিপশন \(1\)/));
    fireEvent.click(await screen.findByRole('button', { name: 'বিল তৈরি করুন' }));
    await waitFor(() => expect(rApi.generateInvoice).toHaveBeenCalledWith('s1'));

    fireEvent.click(screen.getByText(/রিকারিং বিল \(1\)/));
    fireEvent.click(await screen.findByRole('button', { name: 'পরিশোধ' }));
    await waitFor(() => expect(rApi.markInvoicePaid).toHaveBeenCalledWith('i1'));
  });

  test('OnlineChannelPage renders orders, assigns courier, and marks shipped order delivered', async () => {
    const api = {
      listOrders: jest.fn().mockResolvedValue([
        { order_uuid: 'o1', order_number: 'FC-202611-0001', channel: 'facebook', customer_name: 'Tania', customer_phone: '017', delivery_address: 'Dhaka', subtotal: 1000, delivery_charge: 60, cod_amount: 1060, status: 'new' },
        { order_uuid: 'o2', order_number: 'FC-202611-0002', channel: 'whatsapp', customer_name: 'Rafi', customer_phone: '018', delivery_address: 'Sylhet', subtotal: 500, delivery_charge: 120, cod_amount: 620, courier_name: 'steadfast', tracking_code: 'SF-99', status: 'shipped' },
      ]),
      createOrder: jest.fn().mockResolvedValue({ order_uuid: 'o3' }),
      assignCourier: jest.fn().mockResolvedValue({ order_uuid: 'o1', status: 'shipped' }),
      updateStatus: jest.fn().mockResolvedValue({ order_uuid: 'o2', status: 'delivered' }),
    };
    render(<OnlineChannelPage api={api} />);
    expect(await screen.findByText('FC-202611-0001')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'কুরিয়ার' }));
    fireEvent.change(screen.getByLabelText('ট্র্যাকিং কোড'), { target: { value: 'SF-100' } });
    fireEvent.click(screen.getByRole('button', { name: 'শিপ করুন' }));
    await waitFor(() => expect(api.assignCourier).toHaveBeenCalledWith('o1', {
      courier_name: 'steadfast',
      tracking_code: 'SF-100',
    }));
    expect(await screen.findByText('কুরিয়ার অ্যাসাইন ও শিপড করা হয়েছে')).toBeInTheDocument();

    fireEvent.click(await screen.findByRole('button', { name: 'ডেলিভার্ড' }));
    await waitFor(() => expect(api.updateStatus).toHaveBeenCalledWith('o2', { status: 'delivered' }));
  });
});
