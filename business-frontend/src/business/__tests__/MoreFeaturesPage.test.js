import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import axios from 'axios';
import MoreFeaturesPage from '../MoreFeaturesPage';
import { businessFeaturesApi } from '../../services/ErpApiService';

const mockRefresh = jest.fn();
const mockRefreshModules = jest.fn();
jest.mock('../../contexts/PlanContext', () => ({ usePlan: () => ({ refresh: mockRefresh }) }));
jest.mock('../../contexts/ModuleContext', () => ({ useModules: () => ({ refreshModules: mockRefreshModules }) }));

const pack = (id, over = {}) => ({
  id, features: [], enabled: false, included: false, canChange: true, inPlan: true, ...over,
});

const LIST = {
  packs: [
    pack('online_marketplace_channel', { enabled: true, included: true, canChange: false }),
    pack('hr_payroll_attendance'),
    pack('distribution_dealer', { inPlan: false }),
    pack('warranty_repair_jobs', { enabled: true }),
  ],
};

const HR = 'এইচআর, হাজিরা ও বেতন';
const ONLINE = 'অনলাইন, এফ-কমার্স ও গ্রামীণ বাজার';
const WARRANTY = 'ওয়ারেন্টি ও সার্ভিসিং';
const DISTRIBUTION = 'ডিস্ট্রিবিউশন ও ডিলার';
const CONFIRM = 'বন্ধ করলে স্ক্রিনটি মেনু থেকে সরে যাবে, তথ্য মুছবে না।';

const withPack = (id, over) => ({ ...LIST, packs: LIST.packs.map((p) => (p.id === id ? { ...p, ...over } : p)) });

const stubApi = (over = {}) => ({
  list: jest.fn().mockResolvedValue(LIST),
  setPack: jest.fn().mockResolvedValue(withPack('hr_payroll_attendance', { enabled: true })),
  ...over,
});

const toggle = (name) => screen.getByRole('checkbox', { name });
const rowOf = (name) => screen.getByRole('listitem', { name });

beforeEach(() => { mockRefresh.mockClear(); mockRefreshModules.mockClear(); });

describe('MoreFeaturesPage', () => {
  it('shows one switch per module, with its Bangla name and state', async () => {
    render(<MoreFeaturesPage api={stubApi()} />);
    expect(await screen.findByRole('checkbox', { name: HR })).not.toBeChecked();
    expect(screen.getAllByRole('checkbox')).toHaveLength(LIST.packs.length);
    expect(toggle(WARRANTY)).toBeChecked();
    expect(toggle(WARRANTY)).toBeEnabled();
  });

  it('fixes the modules of the business type as on', async () => {
    render(<MoreFeaturesPage api={stubApi()} />);
    expect(await screen.findByRole('checkbox', { name: ONLINE })).toBeChecked();
    expect(toggle(ONLINE)).toBeDisabled();
    expect(within(rowOf(ONLINE)).getByText('আপনার ব্যবসার ধরনে অন্তর্ভুক্ত')).toBeInTheDocument();
  });

  it('says when the plan needs an upgrade', async () => {
    render(<MoreFeaturesPage api={stubApi()} />);
    await screen.findByRole('checkbox', { name: DISTRIBUTION });
    expect(within(rowOf(DISTRIBUTION)).getByText('প্ল্যান আপগ্রেড প্রয়োজন')).toBeInTheDocument();
    expect(within(rowOf(HR)).queryByText('প্ল্যান আপগ্রেড প্রয়োজন')).not.toBeInTheDocument();
  });

  it('switches a module on and refreshes the permissions and the menu once', async () => {
    const api = stubApi();
    render(<MoreFeaturesPage api={api} />);
    fireEvent.click(await screen.findByRole('checkbox', { name: HR }));
    expect(api.setPack).toHaveBeenCalledWith('hr_payroll_attendance', true);
    await waitFor(() => expect(toggle(HR)).toBeChecked());
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(mockRefreshModules).toHaveBeenCalledTimes(1);
  });

  it('asks before switching a module off', async () => {
    const api = stubApi({ setPack: jest.fn().mockResolvedValue(withPack('warranty_repair_jobs', { enabled: false })) });
    render(<MoreFeaturesPage api={api} />);
    fireEvent.click(await screen.findByRole('checkbox', { name: WARRANTY }));
    expect(screen.getByText(CONFIRM)).toBeInTheDocument();
    expect(api.setPack).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'বন্ধ করুন' }));
    expect(api.setPack).toHaveBeenCalledWith('warranty_repair_jobs', false);
    await waitFor(() => expect(toggle(WARRANTY)).not.toBeChecked());
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(mockRefreshModules).toHaveBeenCalledTimes(1);
  });

  it('changes nothing when switching off is cancelled', async () => {
    const api = stubApi();
    render(<MoreFeaturesPage api={api} />);
    fireEvent.click(await screen.findByRole('checkbox', { name: WARRANTY }));
    fireEvent.click(screen.getByRole('button', { name: 'বাতিল' }));
    await waitFor(() => expect(screen.queryByText(CONFIRM)).not.toBeInTheDocument());
    expect(api.setPack).not.toHaveBeenCalled();
    expect(toggle(WARRANTY)).toBeChecked();
  });

  it('shows the message of the server and keeps the old value when a change fails', async () => {
    const error = Object.assign(new Error('403'), { response: { data: { message: 'এই সেটিংস শুধু মালিক বদলাতে পারেন' } } });
    const api = stubApi({ setPack: jest.fn().mockRejectedValue(error) });
    render(<MoreFeaturesPage api={api} />);
    fireEvent.click(await screen.findByRole('checkbox', { name: HR }));
    expect(await screen.findByText('এই সেটিংস শুধু মালিক বদলাতে পারেন')).toBeInTheDocument();
    expect(toggle(HR)).not.toBeChecked();
    expect(toggle(HR)).toBeEnabled();
    expect(mockRefresh).not.toHaveBeenCalled();
    expect(mockRefreshModules).not.toHaveBeenCalled();
  });

  it('takes one change at a time', async () => {
    const api = stubApi({ setPack: jest.fn(() => new Promise(() => {})) });
    render(<MoreFeaturesPage api={api} />);
    fireEvent.click(await screen.findByRole('checkbox', { name: HR }));
    expect(toggle(HR)).toBeDisabled();
    expect(toggle(WARRANTY)).toBeDisabled();
  });

  it('shows the message of the server when the list cannot be loaded, and retries', async () => {
    const error = Object.assign(new Error('500'), { response: { data: { message: 'সার্ভার ব্যস্ত' } } });
    const api = stubApi({ list: jest.fn().mockRejectedValueOnce(error).mockResolvedValue(LIST) });
    render(<MoreFeaturesPage api={api} />);
    expect(await screen.findByText('সার্ভার ব্যস্ত')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'আবার চেষ্টা করুন' }));
    expect(await screen.findByRole('checkbox', { name: HR })).toBeInTheDocument();
  });
});

describe('businessFeaturesApi', () => {
  afterEach(() => jest.restoreAllMocks());

  it('reads the list and writes one module, for the active business', async () => {
    const get = jest.spyOn(axios, 'get').mockResolvedValue({ data: { success: true, data: LIST } });
    const put = jest.spyOn(axios, 'put').mockResolvedValue({ data: { success: true, data: LIST } });
    await expect(businessFeaturesApi.list()).resolves.toEqual(LIST);
    await expect(businessFeaturesApi.setPack('hr_payroll_attendance', true)).resolves.toEqual(LIST);
    expect(get.mock.calls[0][0]).toMatch(/\/business-features$/);
    expect(put.mock.calls[0][0]).toMatch(/\/business-features\/hr_payroll_attendance$/);
    expect(put.mock.calls[0][1]).toEqual({ enabled: true });
    expect(put.mock.calls[0][2].headers).toHaveProperty('Authorization');
  });
});
