import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { rangeForPreset, buildSalesAnalyticsCsv, buildBusinessAnalysisCsv } from '../reportData';
import AnalyticsPage from '../../pages/inventory/AnalyticsPage';
import AnalysisPage from '../../pages/inventory/AnalysisPage';

jest.mock('../../utils/csvExport', () => ({
  downloadCsv: jest.fn(),
}));

const { downloadCsv } = require('../../utils/csvExport');

beforeAll(() => {
  global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

describe('reportData helpers', () => {
  it('computes Dhaka calendar ranges for presets', () => {
    const r7 = rangeForPreset('7d', '2026-11-26');
    expect(r7).toEqual({ start: '2026-11-20', end: '2026-11-26' });
    const r30 = rangeForPreset('30d', '2026-11-26');
    expect(r30).toEqual({ start: '2026-10-28', end: '2026-11-26' });
  });

  it('builds CSV headers and rows for sales and analysis reports', () => {
    const salesCsv = buildSalesAnalyticsCsv({
      by_product: [{ product_name: 'কফি', category_name: 'পানীয়', qty_sold: 4, revenue: 800, cost: 400 }],
    });
    expect(salesCsv.rows).toHaveLength(1);
    expect(salesCsv.rows[0][0]).toBe('কফি');

    const analysisCsv = buildBusinessAnalysisCsv({
      top_products: [{ name: 'টি-শার্ট', category_name: 'পোশাক', units: 2, revenue: 1000, cost: 600, profit: 400, margin_pct: 40 }],
    });
    expect(analysisCsv.rows).toHaveLength(1);
    expect(analysisCsv.rows[0][0]).toBe('টি-শার্ট');
  });
});

describe('AnalyticsPage (real reportApi, no mock data)', () => {
  beforeEach(() => downloadCsv.mockClear());

  it('fetches getSalesReport, renders live figures without hardcoded mock products, and exports CSV', async () => {
    const api = {
      getSalesReport: jest.fn().mockResolvedValue({
        summary: { total_sales: 45000, total_orders: 15, average_order_value: 3000, total_discount: 0, total_tax: 0 },
        time_series: [{ period: '2026-11-25', order_count: 5, revenue: 15000 }],
        by_product: [{ product_uuid: 'p-1', product_name: 'ওয়্যারলেস রাউটার', category_name: 'নেটওয়ার্কিং', qty_sold: 10, revenue: 30000, cost: 20000 }],
        by_category: [{ category: 'নেটওয়ার্কিং', sales: 30000, orders: 10, percentage: 66.7 }],
        by_payment_method: [{ method: 'cash', amount: 45000, orders: 15, percentage: 100 }],
      }),
    };

    render(<AnalyticsPage api={api} />);

    expect(await screen.findByText('ওয়্যারলেস রাউটার')).toBeInTheDocument();
    expect(screen.queryByText('মসুর ডাল')).not.toBeInTheDocument();
    expect(screen.getAllByText('৳৪৫,০০০').length).toBeGreaterThanOrEqual(1);

    await userEvent.click(screen.getByRole('button', { name: /রিপোর্ট ডাউনলোড/ }));
    expect(downloadCsv).toHaveBeenCalledTimes(1);
  });
});

describe('AnalysisPage (real reportApi, no mock data)', () => {
  beforeEach(() => downloadCsv.mockClear());

  it('fetches getBusinessAnalysis, renders tabs without mock suppliers, and exports CSV', async () => {
    const api = {
      getBusinessAnalysis: jest.fn().mockResolvedValue({
        period: { start_date: '2026-10-28', end_date: '2026-11-26' },
        metrics: {
          total_revenue: 90000,
          total_cogs: 50000,
          gross_profit: 40000,
          total_expenses: 10000,
          net_profit: 30000,
          profit_margin_pct: 33.3,
          order_count: 30,
          average_order_value: 3000,
          revenue_growth_pct: 12.5,
          expense_growth_pct: 4.0,
          profit_growth_pct: 20.0,
        },
        trend: [{ date: '2026-11-26', sales: 5000, expenses: 500, profit: 4500 }],
        top_products: [{ product_uuid: 'p-1', name: 'সোলার লাইট', category_name: 'ইলেকট্রনিক্স', units: 20, revenue: 60000, cost: 35000, profit: 25000, margin_pct: 41.7 }],
        category_performance: [{ category: 'ইলেকট্রনিক্স', revenue: 90000, cost: 50000, profit: 40000, margin_pct: 44.4 }],
        expense_breakdown: [{ category: 'ভাড়া', amount: 10000, percentage: 100 }],
        purchase_summary: {
          total_purchases: 40000,
          order_count: 4,
          supplier_count: 1,
          average_order_value: 10000,
          top_suppliers: [{ supplier_uuid: 's-1', name: 'বেঙ্গল সাপ্লায়ার্স', purchases: 40000, orders: 4 }],
        },
        return_summary: { total_returns: 1, return_value: 2000, return_rate_pct: 2.2 },
        customer_summary: { total_customers: 12, new_customers: 3 },
        inventory_summary: { total_value: 120000, product_count: 18, in_stock_count: 15, low_stock_count: 2, out_of_stock_count: 1 },
      }),
    };

    render(<AnalysisPage api={api} />);

    expect(await screen.findByText('৳৯০,০০০')).toBeInTheDocument();
    expect(screen.queryByText('আরিফ ট্রেডার্স')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'পণ্য ও বিভাগ' }));
    expect(await screen.findByText('সোলার লাইট')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'খরচ ও ক্রয়' }));
    expect(await screen.findByText('বেঙ্গল সাপ্লায়ার্স')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /রিপোর্ট ডাউনলোড/ }));
    expect(downloadCsv).toHaveBeenCalledTimes(1);

    await waitFor(() => expect(api.getBusinessAnalysis).toHaveBeenCalledTimes(1));
  });
});
