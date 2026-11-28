import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import BusinessSetupBlankPage from '../../pages/inventory/BusinessSetupBlankPage';
import { fetchCountries, fetchChildren } from '../locationApi';

jest.mock('axios');
jest.mock('../locationApi', () => ({
  fetchCountries: jest.fn(),
  fetchChildren: jest.fn(),
  sortByName: (rows) => rows,
}));

const loc = (id, en, bn) => ({ id, name_en: en, name_bn: bn });

beforeEach(() => {
  jest.resetAllMocks();
  axios.get.mockResolvedValue({ data: { data: [] } });
  fetchCountries.mockResolvedValue([{ countryCode: 'BD', countryName: 'Bangladesh', countryNameBn: 'বাংলাদেশ' }]);
  fetchChildren.mockImplementation(async ({ parentId }) => ({
    '': [loc(1, 'Rajshahi', 'রাজশাহী')],
    1: [loc(2, 'Natore', 'নাটোর')],
    2: [loc(3, 'Singra', 'সিংড়া')],
    3: [loc(4, 'Chaugram', 'চৌগ্রাম')],
    4: [loc(5, 'Ward 1', 'ওয়ার্ড ১')],
  }[parentId] || []));
});

const pick = async (label, optionText) => {
  const input = await screen.findByLabelText(label);
  await waitFor(() => expect(input).toBeEnabled());
  await userEvent.click(input);
  await userEvent.click(await screen.findByRole('option', { name: new RegExp(optionText) }));
};

describe('business setup address dropdowns', () => {
  const open = () => render(<MemoryRouter><BusinessSetupBlankPage /></MemoryRouter>);

  it('loads countries from the address server and cascades division > district > upazila > union > ward', async () => {
    open();
    await pick('দেশ নির্বাচন করুন', 'Bangladesh');
    await pick('বিভাগ / স্টেট', 'Rajshahi');
    await pick('জেলা', 'Natore');
    await pick('উপজেলা', 'Singra');
    await pick('ইউনিয়ন', 'Chaugram');
    await pick('গ্রাম / ওয়ার্ড', 'Ward 1');

    expect(fetchChildren).toHaveBeenCalledWith({ countryCode: 'BD', parentId: '' });
    [1, 2, 3, 4].forEach((id) => expect(fetchChildren).toHaveBeenCalledWith({ countryCode: 'BD', parentId: id }));
  }, 30000);

  it('empties the lower dropdowns when the division changes', async () => {
    fetchChildren.mockImplementation(async ({ parentId }) => ({
      '': [loc(1, 'Rajshahi', 'রাজশাহী'), loc(7, 'Sylhet', 'সিলেট')],
      1: [loc(2, 'Natore', 'নাটোর')],
      7: [],
    }[parentId] || []));
    open();
    await pick('দেশ নির্বাচন করুন', 'Bangladesh');
    await pick('বিভাগ / স্টেট', 'Rajshahi');
    await pick('জেলা', 'Natore');
    await pick('বিভাগ / স্টেট', 'Sylhet');
    await waitFor(() => expect(screen.getByLabelText('জেলা')).toHaveValue(''));
    expect(screen.getByLabelText('জেলা')).toBeDisabled();
  }, 30000);

  it('tells the user when the address server could not be reached', async () => {
    fetchChildren.mockRejectedValue(new Error('network'));
    open();
    await pick('দেশ নির্বাচন করুন', 'Bangladesh');
    expect(await screen.findByText(/ঠিকানার তালিকা লোড করা যায়নি/)).toBeInTheDocument();
  });

  it('tells the user when the country has no address data yet', async () => {
    fetchChildren.mockResolvedValue([]);
    open();
    await pick('দেশ নির্বাচন করুন', 'Bangladesh');
    expect(await screen.findByText(/ঠিকানার তালিকা এখনো যোগ করা হয়নি/)).toBeInTheDocument();
  });
});
