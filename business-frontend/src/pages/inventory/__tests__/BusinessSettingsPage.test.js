import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import BusinessSettingsPage from '../BusinessSettingsPage';

jest.mock('../BusinessesPage', () => () => <div data-testid="businesses-tab" />);
jest.mock('../WarehousesPage', () => () => <div data-testid="warehouses-tab" />);
jest.mock('../ModuleManagementPage', () => () => <div data-testid="modules-tab" />);
jest.mock('../../../business/BranchesTab', () => () => <div data-testid="branches-tab" />);

describe('BusinessSettingsPage (Phase 5 Item 10)', () => {
  const makeApi = () => ({
    getTenantSettings: jest.fn().mockResolvedValue({
      currency_code: 'BDT',
      currency_symbol: '৳',
      timezone: 'Asia/Dhaka',
      date_format: 'DD/MM/YYYY',
      financial_year_start: '01-07',
      enable_vat: true,
      vat_percentage: 15,
      enable_discount: true,
      enable_barcode: true,
      enable_warranty: true,
      low_stock_threshold: 10,
      receipt_header: 'স্বাগতম',
      receipt_footer: 'ধন্যবাদ',
    }),
    saveTenantSettings: jest.fn().mockResolvedValue({ vat_percentage: 7.5 }),
    getBusinessProfile: jest.fn().mockResolvedValue({
      business_uuid: 'biz-1',
      business_name: 'রহিম ট্রেডার্স',
      business_name_en: 'Rahim Traders',
      tin_number: '123456789012',
      trade_license: 'TL-001',
      phone: '01700000000',
      email: 'shop@example.com',
      address: 'ঢাকা',
      opening_time: '09:00:00',
      closing_time: '21:00:00',
      logo_url: '',
    }),
    saveBusinessProfile: jest.fn().mockResolvedValue({ business_uuid: 'biz-1', business_name: 'করিম ট্রেডার্স' }),
  });

  const renderPage = (api, initialState = { settingsTab: 1 }) => render(
    <MemoryRouter initialEntries={[{ pathname: '/business/dashboard/settings/business', state: initialState }]}>
      <BusinessSettingsPage api={api} />
    </MemoryRouter>,
  );

  it('loads tenant settings and business profile via settingsApi without 400', async () => {
    const api = makeApi();
    renderPage(api);

    expect(await screen.findByDisplayValue('রহিম ট্রেডার্স')).toBeInTheDocument();
    expect(screen.getByDisplayValue('123456789012')).toBeInTheDocument();
    expect(screen.getByDisplayValue('স্বাগতম')).toBeInTheDocument();
    expect(api.getTenantSettings).toHaveBeenCalledTimes(1);
    expect(api.getBusinessProfile).toHaveBeenCalledTimes(1);
  });

  it('saves tenant settings via saveTenantSettings', async () => {
    const api = makeApi();
    renderPage(api);

    await screen.findByDisplayValue('স্বাগতম');
    await userEvent.click(screen.getByRole('button', { name: /সংরক্ষণ করুন/ }));

    await waitFor(() => expect(api.saveTenantSettings).toHaveBeenCalledWith(expect.objectContaining({
      financial_year_start: '01-07',
      receipt_header: 'স্বাগতম',
    })));
    expect(await screen.findByText('সেটিংস সংরক্ষণ করা হয়েছে')).toBeInTheDocument();
  });

  it('updates and saves company profile & branding fields', async () => {
    const api = makeApi();
    renderPage(api);

    const nameField = await screen.findByLabelText('ব্যবসার নাম (বাংলা)');
    await userEvent.clear(nameField);
    await userEvent.type(nameField, 'করিম ট্রেডার্স');
    await userEvent.click(screen.getByRole('button', { name: /প্রোফাইল সংরক্ষণ/ }));

    await waitFor(() => expect(api.saveBusinessProfile).toHaveBeenCalledWith(expect.objectContaining({
      business_name: 'করিম ট্রেডার্স',
      tin_number: '123456789012',
    })));
    expect(await screen.findByText('ব্যবসার প্রোফাইল সংরক্ষণ করা হয়েছে')).toBeInTheDocument();
  });

  it('deep-links cleanly to Branches tab (index 4)', async () => {
    const api = makeApi();
    renderPage(api, { settingsTab: 4 });
    expect(screen.getByTestId('branches-tab')).toBeInTheDocument();
    await waitFor(() => expect(api.getTenantSettings).toHaveBeenCalledTimes(1));
  });
});
