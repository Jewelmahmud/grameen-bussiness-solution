import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import IndustrySelector from '../IndustrySelector';
import {
  groupsFromCatalog,
  subIndustriesOf,
  businessTypesOf,
  packsForSelection,
  findTypeSelection,
  saveSelectedIndustry,
  getSelectedIndustry,
  clearSelectedIndustry,
  getWebsiteLanguage,
  displayIndustryName,
} from '../industryData';

const CATALOG = {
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
          defaultPacks: ['pos_retail_operations', 'inventory_warehouse', 'batch_serial_expiry'],
          businessTypes: [
            { businessTypeUuid: 'bt-pharm', code: 'retail_pharmacies', name: 'Retail pharmacies (medicine shops)', nameBn: null, extraPacks: [] },
          ],
        },
        {
          id: 'retail_supermarkets_ecommerce',
          name: 'Retail, supermarkets & online commerce',
          status: 'available',
          defaultPacks: ['pos_retail_operations', 'inventory_warehouse', 'online_marketplace_channel'],
          businessTypes: [
            { businessTypeUuid: 'bt-grocery', code: 'grocery_shops', name: 'Grocery shops', nameBn: null, extraPacks: [] },
            { businessTypeUuid: 'bt-super', code: 'supermarkets', name: 'Supermarkets and hypermarkets', nameBn: null, extraPacks: ['batch_serial_expiry', 'hr_payroll_attendance'] },
          ],
        },
      ],
    },
    {
      id: 'food_hospitality_consumer_services',
      code: 'IND-02',
      name: 'Food, hospitality & consumer services',
      subIndustries: [
        {
          id: 'restaurant_food_beverage',
          name: 'Restaurant, food & beverage services',
          status: 'planned',
          defaultPacks: ['pos_retail_operations', 'restaurant_kitchen'],
          businessTypes: [
            { businessTypeUuid: 'bt-rest', code: 'restaurants', name: 'Restaurants', nameBn: null, extraPacks: [] },
          ],
        },
      ],
    },
  ],
  packs: {
    pos_retail_operations: { id: 'pos_retail_operations', name: 'POS & Retail Operations', buildState: 'partial' },
    inventory_warehouse: { id: 'inventory_warehouse', name: 'Inventory & Warehouse', buildState: 'partial' },
    batch_serial_expiry: { id: 'batch_serial_expiry', name: 'Batch, Serial & Expiry Tracking', buildState: 'partial' },
    promotions_loyalty: { id: 'promotions_loyalty', name: 'Promotions, Loyalty & Vouchers', buildState: 'not_built' },
    restaurant_kitchen: { id: 'restaurant_kitchen', name: 'Restaurant & Kitchen Management', buildState: 'not_built' },
    hr_payroll_attendance: { id: 'hr_payroll_attendance', name: 'HR, Attendance & Payroll', buildState: 'unknown' },
  },
};

describe('industryData helpers', () => {
  it('navigates groups, sub-industries, business types and merges extra packs', () => {
    expect(groupsFromCatalog(CATALOG).map((g) => g.id)).toEqual([
      'commerce_trading_retail',
      'food_hospitality_consumer_services',
    ]);
    expect(subIndustriesOf(CATALOG, 'commerce_trading_retail')).toHaveLength(2);
    expect(businessTypesOf(CATALOG, 'commerce_trading_retail', 'retail_supermarkets_ecommerce')).toHaveLength(2);
    expect(packsForSelection(CATALOG, 'commerce_trading_retail', 'retail_supermarkets_ecommerce', 'bt-super')).toEqual([
      'pos_retail_operations',
      'inventory_warehouse',
      'online_marketplace_channel',
      'batch_serial_expiry',
      'hr_payroll_attendance',
    ]);
  });

  it('finds a full selection by businessTypeUuid and persists in storage', () => {
    const sel = findTypeSelection(CATALOG, 'bt-pharm');
    expect(sel).toEqual({
      groupId: 'commerce_trading_retail',
      subIndustryId: 'pharmacy_medical_retail',
      businessTypeUuid: 'bt-pharm',
      businessTypeName: 'Retail pharmacies (medicine shops)',
      packs: ['pos_retail_operations', 'inventory_warehouse', 'batch_serial_expiry'],
    });

    const storeMap = new Map();
    const storage = {
      getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
      setItem: (k, v) => storeMap.set(k, String(v)),
      removeItem: (k) => storeMap.delete(k),
    };
    saveSelectedIndustry(sel, storage);
    expect(getSelectedIndustry(storage)).toEqual(sel);
    clearSelectedIndustry(storage);
    expect(getSelectedIndustry(storage)).toBeNull();
  });
});

describe('IndustrySelector component', () => {
  it('renders 3 cascading selectors and emits selection with pack previews', () => {
    const Wrapper = () => {
      const [val, setVal] = React.useState(null);
      return <IndustrySelector catalog={CATALOG} value={val} onChange={setVal} />;
    };

    render(<Wrapper />);
    expect(screen.getByLabelText('ইন্ডাস্ট্রি গ্রুপ')).toBeInTheDocument();
    expect(screen.getByLabelText('সাব-ইন্ডাস্ট্রি')).toBeInTheDocument();
    expect(screen.getByLabelText('ব্যবসার ধরন')).toBeInTheDocument();

    fireEvent.mouseDown(screen.getByLabelText('ইন্ডাস্ট্রি গ্রুপ'));
    fireEvent.click(screen.getByText('Commerce, trading & retail'));

    fireEvent.mouseDown(screen.getByLabelText('সাব-ইন্ডাস্ট্রি'));
    fireEvent.click(screen.getByText('Retail, supermarkets & online commerce'));

    fireEvent.mouseDown(screen.getByLabelText('ব্যবসার ধরন'));
    fireEvent.click(screen.getByText('Grocery shops'));

    expect(screen.getByText(/পিওএস ও খুচরা বিক্রয়/)).toBeInTheDocument();
    expect(screen.getByText('অনলাইন, এফ-কমার্স ও গ্রামীণ বাজার')).toBeInTheDocument();
  });

  it('shows a planned-industry notice when selecting a planned sub-industry and resets on group change', () => {
    const onChange = jest.fn();
    render(
      <IndustrySelector
        catalog={CATALOG}
        value={{
          groupId: 'food_hospitality_consumer_services',
          subIndustryId: 'restaurant_food_beverage',
          businessTypeUuid: 'bt-rest',
        }}
        onChange={onChange}
      />,
    );

    expect(screen.getByText(/শীঘ্রই যুক্ত হচ্ছে/)).toBeInTheDocument();

    fireEvent.mouseDown(screen.getByLabelText('ইন্ডাস্ট্রি গ্রুপ'));
    fireEvent.click(screen.getByText('Commerce, trading & retail'));
    expect(onChange).toHaveBeenCalledWith({
      groupId: 'commerce_trading_retail',
      subIndustryId: '',
      businessTypeUuid: '',
      businessTypeName: '',
      businessTypeNameEn: '',
      businessTypeNameBn: null,
      packs: [],
    });
  });
});

describe('website language localization (bn / en)', () => {
  const BILINGUAL_CATALOG = {
    groups: [
      {
        id: 'commerce_trading_retail',
        code: 'IND-01',
        name: 'Commerce, trading & retail',
        nameBn: 'বাণিজ্য, ট্রেডিং ও খুচরা বিক্রয়',
        subIndustries: [
          {
            id: 'retail_supermarkets_ecommerce',
            name: 'Retail, supermarkets & online commerce',
            nameBn: 'খুচরা দোকান, সুপারমার্কেট ও অনলাইন ব্যবসা',
            status: 'planned',
            defaultPacks: ['pos_retail_operations', 'cold_storage'],
            businessTypes: [
              { businessTypeUuid: 'bt-grocery', code: 'grocery_shops', name: 'Grocery shops', nameBn: 'মুদি দোকান', extraPacks: [] },
            ],
          },
        ],
      },
    ],
    packs: {},
  };

  beforeEach(() => {
    localStorage.clear();
  });

  it('getWebsiteLanguage and displayIndustryName follow preferredLanguage', () => {
    const storeMap = new Map();
    const storage = { getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null) };
    expect(getWebsiteLanguage(storage)).toBe('bn');
    storeMap.set('preferredLanguage', 'en-US');
    expect(getWebsiteLanguage(storage)).toBe('en');
    storeMap.set('preferredLanguage', 'bn-BD');
    expect(getWebsiteLanguage(storage)).toBe('bn');

    const item = { name: 'Grocery shops', nameBn: 'মুদি দোকান' };
    expect(displayIndustryName(item, 'bn')).toBe('মুদি দোকান');
    expect(displayIndustryName(item, 'en')).toBe('Grocery shops');
    expect(displayIndustryName({ name: 'Grocery shops', nameBn: null }, 'bn')).toBe('Grocery shops');
  });

  it('renders Bangla options and pack chips in bn mode, supports bilingual search, and switches live to English', () => {
    const Wrapper = () => {
      const [val, setVal] = React.useState(null);
      return <IndustrySelector catalog={BILINGUAL_CATALOG} value={val} onChange={setVal} />;
    };

    render(<Wrapper />);
    fireEvent.mouseDown(screen.getByLabelText('ইন্ডাস্ট্রি গ্রুপ'));
    fireEvent.click(screen.getByText('বাণিজ্য, ট্রেডিং ও খুচরা বিক্রয়'));

    fireEvent.mouseDown(screen.getByLabelText('সাব-ইন্ডাস্ট্রি'));
    fireEvent.click(screen.getByText('খুচরা দোকান, সুপারমার্কেট ও অনলাইন ব্যবসা'));

    const typeInput = screen.getByLabelText('ব্যবসার ধরন');
    fireEvent.mouseDown(typeInput);
    fireEvent.change(typeInput, { target: { value: 'Grocery' } });
    fireEvent.click(screen.getByText('মুদি দোকান'));

    expect(screen.getByText(/পিওএস ও খুচরা বিক্রয়/)).toBeInTheDocument();
    expect(screen.getByText(/কোল্ড স্টোরেজ.*শীঘ্রই আসছে/)).toBeInTheDocument();

    act(() => {
      localStorage.setItem('preferredLanguage', 'en');
      window.dispatchEvent(new Event('preferredLanguageChanged'));
    });

    expect(screen.getByLabelText('Industry Group')).toBeInTheDocument();
    expect(screen.getByLabelText('Sub-Industry')).toBeInTheDocument();
    expect(screen.getByLabelText('Business Type')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Grocery shops')).toBeInTheDocument();
    expect(screen.getByText(/POS & Retail Operations/)).toBeInTheDocument();
    expect(screen.getByText(/Cold Storage.*Coming soon/)).toBeInTheDocument();
    expect(screen.getByText(/Some specialized packs for this sector are coming soon/)).toBeInTheDocument();
  });
});
