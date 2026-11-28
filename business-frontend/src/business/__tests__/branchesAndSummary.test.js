import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import {
  normalizeBranch,
  buildBranchPayload,
  normalizeOwnerSummary,
} from '../branchAndSummaryData';
import BranchesTab from '../BranchesTab';
import OwnerSummaryPage from '../OwnerSummaryPage';
import { businessApi } from '../../services/ErpApiService';

const BRANCH_ROWS = [
  {
    branch_uuid: 'br-main',
    name: 'প্রধান শাখা',
    code: 'MAIN',
    address: 'ধানমন্ডি, ঢাকা',
    phone: '01700000001',
    is_main: true,
    is_active: true,
  },
  {
    branch_uuid: 'br-2',
    name: 'উত্তরা শাখা',
    code: 'UTT',
    address: 'উত্তরা, ঢাকা',
    phone: '01700000002',
    is_main: false,
    is_active: true,
  },
];

const SUMMARY_RESPONSE = {
  businesses: [
    {
      business_uuid: 'biz-1',
      name: 'রহিম ফার্মেসি',
      sales_total: 15000,
      cash_in: 12000,
      cash_out: 3000,
      total_due: 4000,
      net_profit: 2500,
    },
    {
      business_uuid: 'biz-2',
      name: 'রহিম গ্রোসারি',
      sales_total: 8000,
      cash_in: 8000,
      cash_out: 2000,
      total_due: 500,
      net_profit: 1200,
    },
  ],
  totals: {
    sales_total: 23000,
    cash_in: 20000,
    cash_out: 5000,
    total_due: 4500,
    net_profit: 3700,
  },
};

describe('branchAndSummaryData helpers', () => {
  test('normalizeBranch maps API row cleanly', () => {
    expect(normalizeBranch(BRANCH_ROWS[0])).toEqual({
      id: 'br-main',
      name: 'প্রধান শাখা',
      code: 'MAIN',
      address: 'ধানমন্ডি, ঢাকা',
      phone: '01700000001',
      isMain: true,
      isActive: true,
    });
  });

  test('buildBranchPayload trims values, omits blanks, and omits code on edit', () => {
    expect(buildBranchPayload({ name: ' মিরপুর ', code: ' MRP ', phone: '', address: ' ঢাকা ' }))
      .toEqual({ name: 'মিরপুর', code: 'MRP', address: 'ঢাকা' });
    expect(buildBranchPayload({ name: 'মিরপুর', code: 'MRP', phone: '01711', isEdit: true }))
      .toEqual({ name: 'মিরপুর', phone: '01711' });
  });

  test('normalizeOwnerSummary maps businesses and totals and preserves null net_profit', () => {
    const res = normalizeOwnerSummary({
      businesses: [{ business_uuid: 'b1', name: 'Shop 1', sales_total: '100', cash_in: 50, cash_out: 10, total_due: 20, net_profit: null }],
      totals: { sales_total: 100, cash_in: 50, cash_out: 10, total_due: 20, net_profit: null },
    });
    expect(res.businesses[0].netProfit).toBeNull();
    expect(res.totals.netProfit).toBeNull();
    expect(res.totals.salesTotal).toBe(100);
  });
});

describe('BranchesTab', () => {
  const makeApi = () => ({
    listBranches: jest.fn().mockResolvedValue({ items: BRANCH_ROWS }),
    createBranch: jest.fn().mockResolvedValue({ branch_uuid: 'br-3' }),
    updateBranch: jest.fn().mockResolvedValue({}),
  });

  test('lists branches, disables toggle on main branch, and allows toggling a secondary branch', async () => {
    const api = makeApi();
    render(<BranchesTab api={api} />);

    expect(await screen.findByText('প্রধান শাখা')).toBeInTheDocument();
    expect(screen.getByText('উত্তরা শাখা')).toBeInTheDocument();

    const switches = screen.getAllByRole('checkbox');
    expect(switches[0]).toBeDisabled(); // main branch
    expect(switches[1]).not.toBeDisabled();

    await userEvent.click(switches[1]);
    await waitFor(() => expect(api.updateBranch).toHaveBeenCalledWith('br-2', { is_active: false }));
    await waitFor(() => expect(api.listBranches).toHaveBeenCalledTimes(2));
  });

  test('creates a new branch via dialog and reloads', async () => {
    const api = makeApi();
    render(<BranchesTab api={api} />);

    await screen.findByText('প্রধান শাখা');
    await userEvent.click(screen.getByRole('button', { name: /নতুন শাখা/i }));
    await userEvent.type(screen.getByLabelText(/শাখার নাম/i), 'মিরপুর শাখা');
    await userEvent.type(screen.getByLabelText(/কোড/i), 'MRP');
    await userEvent.click(screen.getByRole('button', { name: /শাখা যোগ করুন/i }));

    await waitFor(() => expect(api.createBranch).toHaveBeenCalledWith({
      name: 'মিরপুর শাখা',
      code: 'MRP',
    }));
    await waitFor(() => expect(api.listBranches).toHaveBeenCalledTimes(2));
  });

  test('edits an existing branch and shows server error if refused', async () => {
    const api = makeApi();
    api.updateBranch.mockRejectedValueOnce({ response: { data: { message: 'শাখা হালনাগাদ ব্যর্থ' } } });
    render(<BranchesTab api={api} />);

    await screen.findByText('উত্তরা শাখা');
    const editButtons = screen.getAllByRole('button', { name: /সম্পাদনা/i });
    await userEvent.click(editButtons[1]);

    const nameInput = screen.getByLabelText(/শাখার নাম/i);
    expect(nameInput).toHaveValue('উত্তরা শাখা');
    await userEvent.click(screen.getByRole('button', { name: /সংরক্ষণ করুন/i }));
    expect(await screen.findByText('শাখা হালনাগাদ ব্যর্থ')).toBeInTheDocument();
  });
});

describe('OwnerSummaryPage', () => {
  test('loads owner summary, displays businesses and totals, and exports CSV', async () => {
    const api = { getOwnerSummary: jest.fn().mockResolvedValue(SUMMARY_RESPONSE) };
    const onExport = jest.fn();

    render(
      <MemoryRouter>
        <OwnerSummaryPage api={api} onExport={onExport} />
      </MemoryRouter>,
    );

    expect(await screen.findByText('রহিম ফার্মেসি')).toBeInTheDocument();
    expect(screen.getByText('রহিম গ্রোসারি')).toBeInTheDocument();
    expect(screen.getByTestId('owner-summary-totals')).toHaveTextContent(/২৩,০০০|23,000/);

    await userEvent.click(screen.getByRole('button', { name: /এক্সপোর্ট/i }));
    expect(onExport).toHaveBeenCalledWith(expect.objectContaining({
      filename: 'all-businesses-summary',
      rows: expect.any(Array),
    }));
  });

  test('shows server error message when access is forbidden (403)', async () => {
    const api = {
      getOwnerSummary: jest.fn().mockRejectedValue({
        response: { data: { message: 'শুধু মালিক সব ব্যবসার সারসংক্ষেপ দেখতে পারেন' } },
      }),
    };

    render(
      <MemoryRouter>
        <OwnerSummaryPage api={api} />
      </MemoryRouter>,
    );

    expect(await screen.findByText('শুধু মালিক সব ব্যবসার সারসংক্ষেপ দেখতে পারেন')).toBeInTheDocument();
  });
});

describe('real businessApi wiring', () => {
  test.each(['listBusinesses', 'listBranches', 'createBranch', 'updateBranch', 'getOwnerSummary'])('%s', (fn) => {
    expect(typeof businessApi[fn]).toBe('function');
  });
});
