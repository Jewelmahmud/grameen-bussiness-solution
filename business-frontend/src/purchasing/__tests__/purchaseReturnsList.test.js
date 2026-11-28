import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  normalizePurchaseReturn,
  returnStatusLabel,
  returnStatusColor,
  filterPurchaseReturns,
} from '../purchaseData';
import PurchaseReturnsTab from '../PurchaseReturnsTab';
import { purchasingApi } from '../../services/ErpApiService';

const RAW_RETURNS = [
  {
    return_uuid: 'ret-1',
    return_number: 'PR-202611-0001',
    return_date: '2026-11-20',
    total_amount: '500.00',
    status: 'completed',
    supplier_name: 'রহিম ট্রেডার্স',
    warehouse_name: 'প্রধান গুদাম',
  },
  {
    return_uuid: 'ret-2',
    return_number: 'PR-202611-0002',
    return_date: '2026-11-21',
    total_amount: '250.50',
    status: 'pending',
    supplier_name: 'করিম এন্টারপ্রাইজ',
    warehouse_name: 'শাখা গুদাম',
  },
];

describe('purchase return helpers', () => {
  it('normalizes an API purchase return row', () => {
    expect(normalizePurchaseReturn(RAW_RETURNS[0])).toEqual({
      id: 'ret-1',
      number: 'PR-202611-0001',
      date: '2026-11-20',
      supplierName: 'রহিম ট্রেডার্স',
      warehouseName: 'প্রধান গুদাম',
      total: 500,
      status: 'completed',
    });
  });

  it('maps return statuses to Bangla labels and chip colors', () => {
    expect(returnStatusLabel('completed')).toBe('সম্পন্ন');
    expect(returnStatusColor('completed')).toBe('success');
    expect(returnStatusLabel('pending')).toBe('অপেক্ষমাণ');
    expect(returnStatusColor('pending')).toBe('warning');
    expect(returnStatusLabel('cancelled')).toBe('বাতিল');
    expect(returnStatusColor('cancelled')).toBe('error');
  });

  it('filters purchase returns by search term and supplier', () => {
    const rows = RAW_RETURNS.map(normalizePurchaseReturn);
    expect(filterPurchaseReturns(rows, { search: '0002' })).toHaveLength(1);
    expect(filterPurchaseReturns(rows, { search: 'প্রধান' })).toHaveLength(1);
    expect(filterPurchaseReturns(rows, { supplier: 'করিম এন্টারপ্রাইজ' })).toHaveLength(1);
    expect(filterPurchaseReturns(rows, { search: 'রহিম', supplier: 'করিম এন্টারপ্রাইজ' })).toHaveLength(0);
  });
});

describe('PurchaseReturnsTab', () => {
  it('loads and displays purchase returns with totals', async () => {
    const api = { listPurchaseReturns: jest.fn().mockResolvedValue(RAW_RETURNS) };
    render(<PurchaseReturnsTab api={api} />);

    expect(await screen.findByText('PR-202611-0001')).toBeInTheDocument();
    expect(screen.getByText('PR-202611-0002')).toBeInTheDocument();
    expect(screen.getByText('রহিম ট্রেডার্স')).toBeInTheDocument();
    expect(screen.getByText('করিম এন্টারপ্রাইজ')).toBeInTheDocument();
    expect(screen.getByTestId('returns-count')).toHaveTextContent('2');
    expect(api.listPurchaseReturns).toHaveBeenCalledWith({ limit: 200 });
  });

  it('filters rows when searching by return number or supplier', async () => {
    const api = { listPurchaseReturns: jest.fn().mockResolvedValue(RAW_RETURNS) };
    render(<PurchaseReturnsTab api={api} />);

    await screen.findByText('PR-202611-0001');
    const search = screen.getByPlaceholderText(/ফেরত নম্বর বা সরবরাহকারী খুঁজুন/i);
    await userEvent.type(search, '0002');

    expect(screen.queryByText('PR-202611-0001')).not.toBeInTheDocument();
    expect(screen.getByText('PR-202611-0002')).toBeInTheDocument();
  });

  it('shows empty state when no returns exist', async () => {
    const api = { listPurchaseReturns: jest.fn().mockResolvedValue([]) };
    render(<PurchaseReturnsTab api={api} />);

    expect(await screen.findByText('কোনো ক্রয় ফেরত পাওয়া যায়নি')).toBeInTheDocument();
  });

  it('shows server error message when loading fails', async () => {
    const api = {
      listPurchaseReturns: jest.fn().mockRejectedValue({
        response: { data: { message: 'সার্ভার ত্রুটি' } },
      }),
    };
    render(<PurchaseReturnsTab api={api} />);

    expect(await screen.findByText('সার্ভার ত্রুটি')).toBeInTheDocument();
  });

  it('reloads when refresh button is clicked', async () => {
    const api = { listPurchaseReturns: jest.fn().mockResolvedValue(RAW_RETURNS) };
    render(<PurchaseReturnsTab api={api} />);

    await screen.findByText('PR-202611-0001');
    await userEvent.click(screen.getByRole('button', { name: /রিফ্রেশ/i }));
    await waitFor(() => expect(api.listPurchaseReturns).toHaveBeenCalledTimes(2));
  });

  it('exports the filtered purchase returns when এক্সপোর্ট is clicked', async () => {
    const api = { listPurchaseReturns: jest.fn().mockResolvedValue(RAW_RETURNS) };
    const onExport = jest.fn();
    render(<PurchaseReturnsTab api={api} onExport={onExport} />);

    await screen.findByText('PR-202611-0001');
    await userEvent.type(screen.getByPlaceholderText(/ফেরত নম্বর বা সরবরাহকারী খুঁজুন/i), '0002');
    await userEvent.click(screen.getByRole('button', { name: /এক্সপোর্ট/i }));

    expect(onExport).toHaveBeenCalledTimes(1);
    expect(onExport.mock.calls[0][0].rows).toHaveLength(1);
    expect(onExport.mock.calls[0][0].rows[0].number).toBe('PR-202611-0002');
  });

  it('disables এক্সপোর্ট when there are no returns', async () => {
    const api = { listPurchaseReturns: jest.fn().mockResolvedValue([]) };
    render(<PurchaseReturnsTab api={api} />);

    await screen.findByText('কোনো ক্রয় ফেরত পাওয়া যায়নি');
    expect(screen.getByRole('button', { name: /এক্সপোর্ট/i })).toBeDisabled();
  });

  it('real purchasingApi exposes listPurchaseReturns', () => {
    expect(typeof purchasingApi.listPurchaseReturns).toBe('function');
  });
});
