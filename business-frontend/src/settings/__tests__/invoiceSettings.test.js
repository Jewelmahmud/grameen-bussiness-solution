import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import InvoiceSettingsTab from '../InvoiceSettingsTab';
import { businessSettingsApi } from '../../services/ErpApiService';

const DATA = {
  settings: { number_prefix: 'DHK', invoice_header: 'শিরোনাম', invoice_footer: null, invoice_terms: null, weekly_off_days: [5] },
  holidays: [{ holiday_uuid: 'h-1', holiday_date: '2026-12-16', name: 'বিজয় দিবস' }],
  branches: [{ branch_uuid: 'br-1', name: 'প্রধান শাখা', code: 'MAIN', is_main: true }, { branch_uuid: 'br-2', name: 'মিরপুর', code: 'MIR', is_main: false }],
  warehouses: [{ warehouse_uuid: 'w-1', name: 'দোকান গুদাম', branch_uuid: 'br-1' }],
};
const api = (over = {}) => ({
  get: jest.fn().mockResolvedValue(DATA),
  save: jest.fn().mockResolvedValue({}),
  addHoliday: jest.fn().mockResolvedValue({}),
  deleteHoliday: jest.fn().mockResolvedValue({}),
  setWarehouseBranch: jest.fn().mockResolvedValue({}),
  ...over,
});

it('the default API has every call the tab makes', () => {
  ['get', 'save', 'addHoliday', 'deleteHoliday', 'setWarehouseBranch'].forEach((fn) => expect(typeof businessSettingsApi[fn]).toBe('function'));
});

it('shows the saved settings with a number preview and saves changes', async () => {
  const a = api();
  render(<InvoiceSettingsTab api={a} />);
  expect(await screen.findByDisplayValue('DHK')).toBe(screen.getByLabelText('নম্বরের আদ্যক্ষর'));
  expect(screen.getByText(/DHK-261128-12345/)).toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: 'শুক্রবার' })).toBeChecked();
  await userEvent.click(screen.getByRole('checkbox', { name: 'শনিবার' }));
  await userEvent.type(screen.getByLabelText('ইনভয়েসের শর্তাবলি'), 'ফেরত ৭ দিন');
  await userEvent.click(screen.getByRole('button', { name: 'সেটিংস সংরক্ষণ করুন' }));
  await waitFor(() => expect(a.save).toHaveBeenCalledWith({
    number_prefix: 'DHK', invoice_header: 'শিরোনাম', invoice_footer: '', invoice_terms: 'ফেরত ৭ দিন', weekly_off_days: [5, 6],
  }));
  expect(await screen.findByText('সেটিংস সংরক্ষিত হয়েছে')).toBeInTheDocument();
});

it('adds and removes holidays', async () => {
  const a = api();
  render(<InvoiceSettingsTab api={a} />);
  expect(await screen.findByText('বিজয় দিবস')).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText('ছুটির নাম'), 'স্বাধীনতা দিবস');
  const date = screen.getByLabelText('ছুটির তারিখ');
  await userEvent.type(date, '2027-03-26');
  await userEvent.click(screen.getByRole('button', { name: 'ছুটি যোগ করুন' }));
  await waitFor(() => expect(a.addHoliday).toHaveBeenCalledWith({ holiday_date: '2027-03-26', name: 'স্বাধীনতা দিবস' }));
  await userEvent.click(screen.getByRole('button', { name: 'ছুটি মুছুন: বিজয় দিবস' }));
  await waitFor(() => expect(a.deleteHoliday).toHaveBeenCalledWith('h-1'));
});

it('puts a warehouse in a branch and shows the server refusal', async () => {
  const a = api({ setWarehouseBranch: jest.fn().mockResolvedValueOnce({}).mockRejectedValueOnce({ response: { data: { message: 'শাখা পাওয়া যায়নি' } } }) });
  render(<InvoiceSettingsTab api={a} />);
  const select = await screen.findByLabelText('শাখা: দোকান গুদাম');
  await userEvent.selectOptions(select, 'br-2');
  await waitFor(() => expect(a.setWarehouseBranch).toHaveBeenCalledWith('w-1', 'br-2'));
  await userEvent.selectOptions(screen.getByLabelText('শাখা: দোকান গুদাম'), '');
  expect(await screen.findByText('শাখা পাওয়া যায়নি')).toBeInTheDocument();
});
