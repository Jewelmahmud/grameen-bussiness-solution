import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ApprovalsPage from '../ApprovalsPage';
import { approvalNotice, canDecide, kindLabel, orderedMessage, statusLabel } from '../approvalData';
import StockCountTab from '../../inventory/StockCountTab';
import { approvalApi } from '../../services/ErpApiService';

const REQUEST = {
  approval_uuid: 'a-1', kind: 'purchase_order', subject_number: 'PO-202611-0007', summary: 'করিম ট্রেডার্স',
  amount: 12500, status: 'pending', requested_by_uuid: 'u-staff', requested_by_name: 'রহিম',
  requested_at: '2026-11-28T09:00:00Z',
};
const DECIDED = {
  approval_uuid: 'a-0', kind: 'stock_adjustment', summary: 'প্রধান গুদাম — গণনা', amount: 400, status: 'rejected',
  requested_by_name: 'রহিম', decided_by_name: 'মালিক', decision_note: 'আবার গুনুন', requested_at: '2026-11-27T09:00:00Z',
};
const RULES = [
  { kind: 'purchase_order', enabled: false, threshold: 0, manager_can_approve: false },
  { kind: 'stock_adjustment', enabled: false, threshold: 0, manager_can_approve: false },
];
const makeApi = (over = {}) => ({
  listApprovalRequests: jest.fn().mockResolvedValue([REQUEST, DECIDED]),
  decideApproval: jest.fn().mockResolvedValue({ status: 'approved' }),
  listApprovalRules: jest.fn().mockResolvedValue(RULES),
  saveApprovalRule: jest.fn().mockResolvedValue({}),
  ...over,
});

describe('approvalData', () => {
  it('names kinds and states in Bangla', () => {
    expect(kindLabel('purchase_order')).toBe('ক্রয় আদেশ');
    expect(kindLabel('stock_adjustment')).toBe('স্টক সমন্বয়');
    expect(statusLabel('pending')).toBe('অপেক্ষমাণ');
    expect(statusLabel('approved')).toBe('অনুমোদিত');
    expect(statusLabel('rejected')).toBe('প্রত্যাখ্যাত');
    expect(statusLabel('cancelled')).toBe('বাতিল');
  });
  it('lets the owner decide, a manager only with the rule, nobody their own', () => {
    expect(canDecide(REQUEST, RULES, null)).toBe(true);
    const manager = { role: 'manager', userUuid: 'u-mgr' };
    expect(canDecide(REQUEST, RULES, manager)).toBe(false);
    const allowed = [{ ...RULES[0], manager_can_approve: true }];
    expect(canDecide(REQUEST, allowed, manager)).toBe(true);
    expect(canDecide(REQUEST, allowed, { ...manager, userUuid: 'u-staff' })).toBe(false);
    expect(canDecide(REQUEST, allowed, { role: 'staff', userUuid: 'u-x' })).toBe(false);
    expect(canDecide(DECIDED, allowed, null)).toBe(false);
  });
  it('says an order made from a requisition is waiting, when it is', () => {
    expect(orderedMessage({ order: { po_number: 'PO-9' } })).toBe('ক্রয় আদেশ তৈরি হয়েছে (PO-9)');
    expect(orderedMessage({ order: { po_number: 'PO-9', approval: {} } }))
      .toMatch(/^ক্রয় আদেশ তৈরি হয়েছে \(PO-9\)। অনুমোদনের জন্য পাঠানো হয়েছে/);
  });
  it('says when a saved document is only waiting', () => {
    expect(approvalNotice({ approval: { approval_uuid: 'a' } })).toMatch(/অনুমোদনের জন্য পাঠানো হয়েছে/);
    expect(approvalNotice({ queued: true })).toMatch(/অনুমোদনের জন্য পাঠানো হয়েছে/);
    expect(approvalNotice({ po_uuid: 'p' })).toBe('');
    expect(approvalNotice(undefined)).toBe('');
  });
});

describe('ApprovalsPage', () => {
  it('lists open and decided requests with who asked and why it was refused', async () => {
    render(<ApprovalsPage api={makeApi()} member={null} />);
    expect(await screen.findByText('PO-202611-0007')).toBeInTheDocument();
    expect(screen.getByText('করিম ট্রেডার্স')).toBeInTheDocument();
    expect(screen.getByText('আবার গুনুন')).toBeInTheDocument();
    expect(screen.getByText('প্রত্যাখ্যাত')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'অনুমোদন দিন' })).toHaveLength(1);
  });

  it('approves with a note and reloads', async () => {
    const api = makeApi();
    render(<ApprovalsPage api={api} member={null} />);
    await userEvent.click(await screen.findByRole('button', { name: 'অনুমোদন দিন' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('মন্তব্য (ঐচ্ছিক)'), 'ঠিক আছে');
    await userEvent.click(within(dialog).getByRole('button', { name: 'অনুমোদন দিন' }));
    expect(api.decideApproval).toHaveBeenCalledWith('a-1', 'approve', { note: 'ঠিক আছে' });
    expect(await screen.findByText('অনুমোদন দেওয়া হয়েছে')).toBeInTheDocument();
    expect(api.listApprovalRequests).toHaveBeenCalledTimes(2);
  });

  it('shows why a rejection failed and keeps the dialog open', async () => {
    const api = makeApi({
      decideApproval: jest.fn().mockRejectedValue({ response: { data: { message: 'এই অনুরোধে আগেই সিদ্ধান্ত হয়েছে' } } }),
    });
    render(<ApprovalsPage api={api} member={null} />);
    await userEvent.click(await screen.findByRole('button', { name: 'প্রত্যাখ্যান' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'প্রত্যাখ্যান' }));
    expect(api.decideApproval).toHaveBeenCalledWith('a-1', 'reject', { note: '' });
    expect(await within(dialog).findByText('এই অনুরোধে আগেই সিদ্ধান্ত হয়েছে')).toBeInTheDocument();
  });

  it('lets the owner switch a rule on with a limit', async () => {
    const api = makeApi();
    render(<ApprovalsPage api={api} member={null} />);
    await userEvent.click(await screen.findByRole('tab', { name: 'নিয়ম' }));
    const card = await screen.findByRole('group', { name: 'ক্রয় আদেশ' });
    await userEvent.click(within(card).getByLabelText('অনুমোদন লাগবে'));
    const limit = within(card).getByLabelText('কত টাকা থেকে (৳)');
    await userEvent.clear(limit);
    await userEvent.type(limit, '5000');
    await userEvent.click(within(card).getByLabelText('ম্যানেজার অনুমোদন দিতে পারবেন'));
    await userEvent.click(within(card).getByRole('button', { name: 'সংরক্ষণ' }));
    expect(api.saveApprovalRule).toHaveBeenCalledWith('purchase_order', {
      enabled: true, threshold: 5000, manager_can_approve: true,
    });
    expect(await screen.findByText('নিয়ম সংরক্ষণ হয়েছে')).toBeInTheDocument();
  });

  it('gives staff their requests only: no rules tab and no decision buttons', async () => {
    render(<ApprovalsPage api={makeApi()} member={{ role: 'staff', userUuid: 'u-staff' }} />);
    expect(await screen.findByText('PO-202611-0007')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'নিয়ম' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'অনুমোদন দিন' })).not.toBeInTheDocument();
  });

  it('says so when there is nothing, and shows a load failure', async () => {
    const { unmount } = render(<ApprovalsPage api={makeApi({ listApprovalRequests: jest.fn().mockResolvedValue([]) })} member={null} />);
    expect(await screen.findByText('কোনো অনুরোধ নেই')).toBeInTheDocument();
    unmount();
    render(<ApprovalsPage api={makeApi({ listApprovalRequests: jest.fn().mockRejectedValue(new Error('x')) })} member={null} />);
    expect(await screen.findByText('অনুমোদনের তালিকা লোড করা যায়নি')).toBeInTheDocument();
  });
});

describe('StockCountTab and the approval queue', () => {
  it('says the adjustment was sent for approval when it was queued', async () => {
    const api = {
      listWarehouses: jest.fn().mockResolvedValue([{ warehouse_uuid: 'w-1', name: 'প্রধান গুদাম' }]),
      listStock: jest.fn().mockResolvedValue([]),
      listAdjustments: jest.fn().mockResolvedValue([
        { adjustment_uuid: 'adj-1', adjustment_date: '2026-11-28', total_items: 1, status: 'pending' },
      ]),
      createAdjustment: jest.fn(),
      applyAdjustment: jest.fn().mockResolvedValue({ queued: true }),
    };
    render(<StockCountTab api={api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'প্রয়োগ করুন' }));
    expect(await screen.findByText(/অনুমোদনের জন্য পাঠানো হয়েছে/)).toBeInTheDocument();
  });
});

describe('approvalApi', () => {
  it('has every call the screen uses', () => {
    ['listApprovalRequests', 'decideApproval', 'listApprovalRules', 'saveApprovalRule']
      .forEach((name) => expect(typeof approvalApi[name]).toBe('function'));
  });
});
