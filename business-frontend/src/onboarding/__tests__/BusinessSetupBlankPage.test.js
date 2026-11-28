import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import BusinessSetupBlankPage from '../../pages/inventory/BusinessSetupBlankPage';
import { SELECTED_INDUSTRY_KEY } from '../../industry/industryData';

jest.mock('axios');

const SAMPLE_CATALOG = {
  groups: [
    {
      id: 'commerce_trading_retail',
      code: 'IND-01',
      name: 'Commerce, trading & retail',
      subIndustries: [
        {
          id: 'pharmacy_medical_retail',
          name: 'Pharmacy, healthcare retail & medical supplies',
          status: 'available',
          defaultPacks: ['pos_retail_operations', 'batch_serial_expiry'],
          businessTypes: [
            { businessTypeUuid: 'bt-pharm', code: 'retail_pharmacies', name: 'Retail pharmacies (medicine shops)', nameBn: null, extraPacks: [] },
          ],
        },
      ],
    },
  ],
  packs: {},
};

beforeEach(() => {
  localStorage.clear();
  axios.get.mockImplementation((url) => Promise.resolve({ data: { data: [] }, url }));
});
afterEach(() => jest.resetAllMocks());

it('loads every business type, not just the first page of 20, when industries catalog is empty', async () => {
  render(<MemoryRouter><BusinessSetupBlankPage /></MemoryRouter>);
  let call;
  await waitFor(() => {
    call = axios.get.mock.calls.find(([url]) => /\/business-types$/.test(url));
    expect(call).toBeTruthy();
  });
  expect(call[1].params).toEqual({ limit: 0 });
});

it('renders the 3-step IndustrySelector and prefills from selectedIndustry when /industries loads', async () => {
  localStorage.setItem(SELECTED_INDUSTRY_KEY, JSON.stringify({
    groupId: 'commerce_trading_retail',
    subIndustryId: 'pharmacy_medical_retail',
    businessTypeUuid: 'bt-pharm',
  }));
  axios.get.mockImplementation((url) => {
    if (/\/industries$/.test(url)) return Promise.resolve({ data: { success: true, data: SAMPLE_CATALOG } });
    return Promise.resolve({ data: { data: [] } });
  });

  render(<MemoryRouter><BusinessSetupBlankPage /></MemoryRouter>);
  expect(await screen.findByLabelText('ইন্ডাস্ট্রি গ্রুপ')).toBeInTheDocument();
  expect(screen.getByDisplayValue('Retail pharmacies (medicine shops)')).toBeInTheDocument();
});

it('falls back to legacy /business-types when /industries fails', async () => {
  axios.get.mockImplementation((url) => {
    if (/\/industries$/.test(url)) return Promise.reject(new Error('500'));
    return Promise.resolve({ data: { data: [{ business_type_uuid: 'legacy-1', name: 'Grocery', name_bn: 'মুদি' }] } });
  });

  render(<MemoryRouter><BusinessSetupBlankPage /></MemoryRouter>);
  await waitFor(() => {
    expect(axios.get.mock.calls.some(([url]) => /\/business-types$/.test(url))).toBe(true);
  });
  expect(screen.getByLabelText('বিজনেস টাইপ নির্বাচন করুন')).toBeInTheDocument();
});

it('switches industry dropdown labels between Bangla and English via the language toggle', async () => {
  axios.get.mockImplementation((url) => {
    if (/\/industries$/.test(url)) return Promise.resolve({ data: { success: true, data: SAMPLE_CATALOG } });
    return Promise.resolve({ data: { data: [] } });
  });

  render(<MemoryRouter><BusinessSetupBlankPage /></MemoryRouter>);
  expect(await screen.findByLabelText('ইন্ডাস্ট্রি গ্রুপ')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'EN' }));
  expect(screen.getByLabelText('Industry Group')).toBeInTheDocument();
  expect(screen.getByLabelText('Sub-Industry')).toBeInTheDocument();
  expect(screen.getByLabelText('Business Type')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'বাং' }));
  expect(screen.getByLabelText('ইন্ডাস্ট্রি গ্রুপ')).toBeInTheDocument();
  expect(screen.getByLabelText('সাব-ইন্ডাস্ট্রি')).toBeInTheDocument();
  expect(screen.getByLabelText('ব্যবসার ধরন')).toBeInTheDocument();
});
