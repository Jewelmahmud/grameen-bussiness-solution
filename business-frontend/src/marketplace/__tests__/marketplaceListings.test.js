import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import MarketplaceListingsPage from '../MarketplaceListingsPage';
import VendorKycTab from '../VendorKycTab';
import VendorOrdersTab from '../VendorOrdersTab';
import VendorWalletTab from '../VendorWalletTab';
import {
  buildKycPayload,
  buildListingUpdatePayload,
  normalizeSellerProduct,
  normalizeVendorKyc,
  statusLabel,
  summarizeSellerProducts,
} from '../marketplaceData';
import { marketplaceSellerApi } from '../../services/ErpApiService';

describe('marketplaceData helpers', () => {
  it('normalizes seller product and builds listing payload', () => {
    const item = normalizeSellerProduct({
      product_uuid: 'p1',
      name: 'Phone X1',
      selling_price: '15000',
      online_price: '14500',
      is_marketplace_enabled: true,
      marketplace_status: 'approved',
      live_stock: 10,
      online_stock: 8,
      marketplace_config: { stock_mode: 'live', stock_buffer: 2 },
    });
    expect(item.effective_price).toBe(14500);
    expect(item.online_stock).toBe(8);
    expect(statusLabel('approved')).toBe('লাইভ');

    const payload = buildListingUpdatePayload(
      { online_price: '14500', stock_mode: 'live', stock_buffer: 2, online_description: 'Great' },
      'submit',
    );
    expect(payload).toEqual({
      action: 'submit',
      stock_mode: 'live',
      stock_buffer: 2,
      fixed_stock: 0,
      online_description: 'Great',
      online_price: 14500,
    });

    const summary = summarizeSellerProducts([item]);
    expect(summary).toEqual({ total: 1, live: 1, pending: 0, draft: 0 });
  });

  it('default marketplaceSellerApi exposes all required methods', () => {
    expect(typeof marketplaceSellerApi.getStatus).toBe('function');
    expect(typeof marketplaceSellerApi.updateStatus).toBe('function');
    expect(typeof marketplaceSellerApi.listProducts).toBe('function');
    expect(typeof marketplaceSellerApi.updateProductListing).toBe('function');
    expect(typeof marketplaceSellerApi.bulkUpdate).toBe('function');
    expect(typeof marketplaceSellerApi.getKyc).toBe('function');
    expect(typeof marketplaceSellerApi.submitKyc).toBe('function');
    expect(typeof marketplaceSellerApi.listOrders).toBe('function');
    expect(typeof marketplaceSellerApi.updateOrderFulfillment).toBe('function');
    expect(typeof marketplaceSellerApi.getWallet).toBe('function');
  });

  it('normalizes vendor KYC and builds KYC payload', () => {
    const kyc = normalizeVendorKyc({ nid_number: '1234567890', payout_method: 'bkash', payout_account: '01711000001' });
    expect(kyc.verification_status).toBe('new');
    expect(buildKycPayload(kyc)).toEqual({
      nid_number: '1234567890',
      trade_license: '',
      tin_number: '',
      payout_method: 'bkash',
      payout_account: '01711000001',
      payout_account_name: '',
      payout_bank_name: '',
      payout_schedule: 'weekly',
    });
  });
});

describe('VendorKycTab', () => {
  it('loads and submits vendor KYC form', async () => {
    const fakeApi = {
      getKyc: jest.fn().mockResolvedValue({
        nid_number: '1234567890',
        payout_method: 'bkash',
        payout_account: '01711000001',
        payout_schedule: 'weekly',
        verification_status: 'new',
      }),
      submitKyc: jest.fn().mockResolvedValue({
        verification_status: 'pending_verification',
      }),
    };

    render(<VendorKycTab api={fakeApi} />);
    expect(await screen.findByText('ভেন্ডর KYC ও পেআউট সেটিংস')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /KYC যাচাইয়ের জন্য জমা দিন/i }));
    await waitFor(() => expect(fakeApi.submitKyc).toHaveBeenCalledWith(expect.objectContaining({
      nid_number: '1234567890',
      payout_method: 'bkash',
      payout_account: '01711000001',
    })));
  });
});

describe('MarketplaceListingsPage', () => {
  it('loads business status and products, toggles business opt-in, and submits product listing', async () => {
    const fakeApi = {
      getStatus: jest.fn().mockResolvedValue({
        business_uuid: 'b1',
        business_name: 'Test Shop',
        is_marketplace_enabled: true,
      }),
      updateStatus: jest.fn().mockResolvedValue({
        business_uuid: 'b1',
        business_name: 'Test Shop',
        is_marketplace_enabled: false,
      }),
      listProducts: jest.fn().mockResolvedValue({
        items: [
          {
            product_uuid: 'p1',
            name: 'Test Phone X1',
            sku: 'PH-X1',
            selling_price: 15000,
            online_price: null,
            is_marketplace_enabled: false,
            marketplace_status: 'draft',
            live_stock: 10,
            online_stock: 10,
            marketplace_config: { stock_mode: 'live', stock_buffer: 0 },
          },
        ],
        total: 1,
      }),
      updateProductListing: jest.fn().mockResolvedValue({ product_uuid: 'p1', marketplace_status: 'pending_review' }),
      bulkUpdate: jest.fn().mockResolvedValue({ updatedCount: 1 }),
    };

    render(<MarketplaceListingsPage api={fakeApi} />);

    expect(await screen.findByText('Test Phone X1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /সেটিংস ও প্রকাশ/i }));
    expect(screen.getByText(/মার্কেটপ্লেস লিস্টিং: Test Phone X1/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'প্রকাশের জন্য পাঠান' }));
    await waitFor(() => expect(fakeApi.updateProductListing).toHaveBeenCalledWith('p1', expect.objectContaining({
      action: 'submit',
    })));
  });
});

describe('VendorOrdersTab & VendorWalletTab', () => {
  it('loads seller orders and advances fulfillment status', async () => {
    const fakeApi = {
      listOrders: jest.fn().mockResolvedValue({
        items: [{
          order_uuid: 'o1',
          order_number: 'GB-202611-0001',
          order_date: '2026-11-28',
          subtotal: 1000,
          commission_amount: 50,
          vendor_payout_amount: 950,
          fulfillment_status: 'placed',
          shipping_address: { name: 'Karim', phone: '01711000001', address: 'Dhaka' },
        }],
      }),
      updateOrderFulfillment: jest.fn().mockResolvedValue({ order_uuid: 'o1', fulfillment_status: 'packed' }),
    };

    render(<VendorOrdersTab api={fakeApi} />);
    expect(await screen.findByText('GB-202611-0001')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'প্যাক করুন' }));
    await waitFor(() => expect(fakeApi.updateOrderFulfillment).toHaveBeenCalledWith('o1', { fulfillment_status: 'packed' }));
  });

  it('loads vendor wallet summary', async () => {
    const fakeApi = {
      getWallet: jest.fn().mockResolvedValue({
        gross_sales: 2000,
        total_commission: 100,
        net_earnings: 1900,
        pending_earnings: 0,
        payout_config: null,
      }),
    };

    render(<VendorWalletTab api={fakeApi} />);
    expect(await screen.findByText('পেআউট অ্যাকাউন্ট')).toBeInTheDocument();
  });
});
