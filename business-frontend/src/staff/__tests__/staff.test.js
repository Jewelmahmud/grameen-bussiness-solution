import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  STAFF_ROLES,
  roleLabel,
  normalizeStaff,
  buildStaffPayload,
  memberAllows,
} from '../staffData';
import StaffPage from '../StaffPage';

// Typing-heavy dialogs are slow when the whole suite runs in parallel.
jest.setTimeout(30000);

const ROWS = [
  {
    member_uuid: 'm-1',
    user_uuid: 'u-1',
    role: 'cashier',
    business_uuid: 'biz-1',
    status: 'active',
    designation: 'ক্যাশিয়ার',
    phone: '01711111111',
    name: 'রহিম উদ্দিন',
    email: 'rahim@example.com',
  },
  {
    member_uuid: 'm-2',
    user_uuid: 'u-2',
    role: 'manager',
    business_uuid: null,
    status: 'suspended',
    designation: null,
    phone: '01722222222',
    name: 'করিম',
    email: null,
  },
];

const BUSINESSES = [{ business_uuid: 'biz-1', name: 'টেস্ট মোবাইল শপ' }];

const makeApi = (overrides = {}) => ({
  listStaff: jest.fn().mockResolvedValue({ items: ROWS }),
  lookupStaff: jest.fn().mockResolvedValue({ found: true, name: 'সালমা' }),
  addStaff: jest.fn().mockResolvedValue({ account: 'existing' }),
  updateStaff: jest.fn().mockResolvedValue({}),
  removeStaff: jest.fn().mockResolvedValue({}),
  ...overrides,
});

describe('staff data helpers', () => {
  it('exposes the four local roles with Bangla labels', () => {
    expect(STAFF_ROLES.map((r) => r.value)).toEqual(['manager', 'accountant', 'cashier', 'staff']);
    expect(roleLabel('cashier')).toBe('ক্যাশিয়ার');
    expect(roleLabel('zzz')).toBe('zzz');
  });

  it('normalizes a staff row', () => {
    expect(normalizeStaff(ROWS[0])).toEqual({
      id: 'm-1',
      name: 'রহিম উদ্দিন',
      phone: '01711111111',
      email: 'rahim@example.com',
      role: 'cashier',
      businessId: 'biz-1',
      designation: 'ক্যাশিয়ার',
      isActive: true,
    });
    expect(normalizeStaff(ROWS[1])).toMatchObject({ businessId: '', designation: '', isActive: false });
  });

  it('builds the add payload, trimming and dropping empty fields', () => {
    expect(
      buildStaffPayload({ phone: ' 01733333333 ', role: 'staff', businessId: '', designation: ' ' })
    ).toEqual({ phone: '01733333333', role: 'staff' });
    expect(
      buildStaffPayload({
        phone: '01733333333',
        role: 'manager',
        businessId: 'biz-1',
        designation: 'ম্যানেজার',
        firstName: 'নাসির',
        lastName: 'হোসেন',
        password: 'secret123',
        email: 'n@example.com',
      })
    ).toEqual({
      phone: '01733333333',
      role: 'manager',
      business_uuid: 'biz-1',
      designation: 'ম্যানেজার',
      first_name: 'নাসির',
      last_name: 'হোসেন',
      password: 'secret123',
      email: 'n@example.com',
    });
  });

  it('memberAllows: owners / legacy / unloaded are always allowed, members follow the matrix', () => {
    expect(memberAllows(null, 'sales', 'write')).toBe(true);
    expect(memberAllows({ member: null }, 'sales', 'write')).toBe(true);
    const ent = { member: { role: 'cashier', permissions: { sales: ['read', 'write'], inventory: ['read'] } } };
    expect(memberAllows(ent, 'sales', 'write')).toBe(true);
    expect(memberAllows(ent, 'inventory', 'write')).toBe(false);
    expect(memberAllows(ent, 'finance', 'read')).toBe(false);
  });
});

describe('StaffPage', () => {
  it('lists staff with role and status', async () => {
    render(<StaffPage api={makeApi()} businesses={BUSINESSES} />);
    expect(await screen.findByText('রহিম উদ্দিন')).toBeInTheDocument();
    expect(screen.getByText('করিম')).toBeInTheDocument();
    expect(screen.getByText('টেস্ট মোবাইল শপ')).toBeInTheDocument();
    expect(screen.getByText('স্থগিত')).toBeInTheDocument();
  });

  it('adds staff with an existing account after a phone lookup', async () => {
    const api = makeApi();
    render(<StaffPage api={api} businesses={BUSINESSES} />);
    await screen.findByText('রহিম উদ্দিন');
    await userEvent.click(screen.getByRole('button', { name: /নতুন স্টাফ/ }));
    await userEvent.type(screen.getByLabelText(/মোবাইল নম্বর/), '01744444444');
    await userEvent.click(screen.getByRole('button', { name: 'খুঁজুন' }));
    expect(await screen.findByText(/সালমা/)).toBeInTheDocument();
    expect(api.lookupStaff).toHaveBeenCalledWith('01744444444');
    await userEvent.click(screen.getByRole('button', { name: 'স্টাফ যোগ করুন' }));
    await waitFor(() =>
      expect(api.addStaff).toHaveBeenCalledWith({ phone: '01744444444', role: 'cashier' })
    );
    expect(api.listStaff).toHaveBeenCalledTimes(2);
  });

  it('asks for name and password when the phone has no account, then creates it', async () => {
    const api = makeApi({ lookupStaff: jest.fn().mockResolvedValue({ found: false }) });
    render(<StaffPage api={api} businesses={BUSINESSES} />);
    await screen.findByText('রহিম উদ্দিন');
    await userEvent.click(screen.getByRole('button', { name: /নতুন স্টাফ/ }));
    await userEvent.type(screen.getByLabelText(/মোবাইল নম্বর/), '01755555555');
    await userEvent.click(screen.getByRole('button', { name: 'খুঁজুন' }));
    const first = await screen.findByLabelText(/নামের প্রথম অংশ/);
    await userEvent.type(first, 'নাসির');
    await userEvent.type(screen.getByLabelText(/নামের শেষ অংশ/), 'হোসেন');
    await userEvent.type(screen.getByLabelText(/পাসওয়ার্ড/), 'secret123');
    await userEvent.click(screen.getByRole('button', { name: 'স্টাফ যোগ করুন' }));
    await waitFor(() =>
      expect(api.addStaff).toHaveBeenCalledWith({
        phone: '01755555555',
        role: 'cashier',
        first_name: 'নাসির',
        last_name: 'হোসেন',
        password: 'secret123',
      })
    );
  });

  it('shows the server message when adding fails (plan limit)', async () => {
    const err = { response: { data: { code: 'PLAN_LIMIT_REACHED', message: 'আপনার প্ল্যানের সীমা পূর্ণ হয়েছে।' } } };
    const api = makeApi({ addStaff: jest.fn().mockRejectedValue(err) });
    render(<StaffPage api={api} businesses={BUSINESSES} />);
    await screen.findByText('রহিম উদ্দিন');
    await userEvent.click(screen.getByRole('button', { name: /নতুন স্টাফ/ }));
    await userEvent.type(screen.getByLabelText(/মোবাইল নম্বর/), '01744444444');
    await userEvent.click(screen.getByRole('button', { name: 'খুঁজুন' }));
    await screen.findByText(/সালমা/);
    await userEvent.click(screen.getByRole('button', { name: 'স্টাফ যোগ করুন' }));
    expect(await screen.findByText('আপনার প্ল্যানের সীমা পূর্ণ হয়েছে।')).toBeInTheDocument();
  });

  it('suspends an active member and reactivates a suspended one', async () => {
    const api = makeApi();
    render(<StaffPage api={api} businesses={BUSINESSES} />);
    await screen.findByText('রহিম উদ্দিন');
    await userEvent.click(screen.getByRole('switch', { name: 'রহিম উদ্দিন সক্রিয়' }));
    await waitFor(() => expect(api.updateStaff).toHaveBeenCalledWith('m-1', { status: 'suspended' }));
    await userEvent.click(screen.getByRole('switch', { name: 'করিম সক্রিয়' }));
    await waitFor(() => expect(api.updateStaff).toHaveBeenCalledWith('m-2', { status: 'active' }));
  });

  it('edits role and designation', async () => {
    const api = makeApi();
    render(<StaffPage api={api} businesses={BUSINESSES} />);
    await screen.findByText('রহিম উদ্দিন');
    const row = screen.getByRole('row', { name: /রহিম উদ্দিন/ });
    await userEvent.click(within(row).getByRole('button', { name: 'সম্পাদনা' }));
    const field = screen.getByLabelText(/পদবি/);
    await userEvent.clear(field);
    await userEvent.type(field, 'সিনিয়র ক্যাশিয়ার');
    await userEvent.click(screen.getByRole('button', { name: 'সংরক্ষণ করুন' }));
    await waitFor(() =>
      expect(api.updateStaff).toHaveBeenCalledWith('m-1', {
        role: 'cashier',
        business_uuid: 'biz-1',
        designation: 'সিনিয়র ক্যাশিয়ার',
      })
    );
  });

  it('removes a member only after confirmation', async () => {
    const api = makeApi();
    render(<StaffPage api={api} businesses={BUSINESSES} />);
    await screen.findByText('রহিম উদ্দিন');
    const row = screen.getByRole('row', { name: /রহিম উদ্দিন/ });
    await userEvent.click(within(row).getByRole('button', { name: 'সরান' }));
    expect(api.removeStaff).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'হ্যাঁ, সরান' }));
    await waitFor(() => expect(api.removeStaff).toHaveBeenCalledWith('m-1'));
  });
});

describe('filterMenuByMember', () => {
  const { filterMenuByMember } = require('../staffData');
  const items = [
    { text: 'ড্যাশবোর্ড', path: '/d', feature: undefined },
    { text: 'পণ্য', path: '/p', feature: ['inventory', 'marketplace'] },
    { text: 'হিসাব', path: '/a', feature: 'accounting' },
    { text: 'হালখাতা', path: '/h', feature: 'khata' },
    { text: 'অজানা', path: '/x', feature: 'something_new' },
    {
      text: 'লেনদেন',
      subItems: [
        { text: 'বিক্রি', path: '/s', feature: 'sales' },
        { text: 'ক্রয়', path: '/pu', feature: 'purchasing' },
      ],
    },
  ];
  const cashier = {
    member: { role: 'cashier', permissions: { sales: ['read', 'write'], inventory: ['read'], halkhata: ['read', 'write'] } },
  };

  it('returns the menu untouched for owners and unloaded entitlements', () => {
    expect(filterMenuByMember(items, null)).toBe(items);
    expect(filterMenuByMember(items, { member: null })).toBe(items);
  });

  it('hides what a member cannot read, drops empty groups, keeps unknown features', () => {
    const out = filterMenuByMember(items, cashier);
    expect(out.map((i) => i.text)).toEqual(['ড্যাশবোর্ড', 'পণ্য', 'হালখাতা', 'অজানা', 'লেনদেন']);
    expect(out.find((i) => i.text === 'লেনদেন').subItems.map((s) => s.text)).toEqual(['বিক্রি']);
    const none = filterMenuByMember([items[5]], { member: { permissions: {} } });
    expect(none).toEqual([]);
  });
});