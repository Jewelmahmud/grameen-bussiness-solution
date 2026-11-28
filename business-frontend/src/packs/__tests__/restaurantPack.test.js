import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import RestaurantPage from '../RestaurantPage';
import { restaurantApi } from '../../services/ErpApiService';

const makeApi = (overrides = {}) => ({
  listTables: jest.fn().mockResolvedValue([
    { table_uuid: 't1', table_number: 'T-01', area: 'AC', capacity: 4, status: 'available' },
  ]),
  createTable: jest.fn().mockResolvedValue({ table_uuid: 't2', table_number: 'T-02' }),
  listKots: jest.fn().mockResolvedValue([
    {
      kot_uuid: 'k1',
      kot_number: 'KOT-202611-0001',
      table_number: 'T-01',
      items: [{ name: 'Biryani', quantity: 2 }],
      total_amount: 700,
      status: 'pending',
    },
  ]),
  createKot: jest.fn().mockResolvedValue({ kot_uuid: 'k2', kot_number: 'KOT-202611-0002' }),
  updateKotStatus: jest.fn().mockResolvedValue({ kot_uuid: 'k1', status: 'preparing' }),
  listRecipes: jest.fn().mockResolvedValue([
    { recipe_uuid: 'r1', menu_product_name: 'Kacchi', total_food_cost: 160, selling_price: 400, food_cost_pct: 40 },
  ]),
  listWastage: jest.fn().mockResolvedValue([
    { wastage_uuid: 'w1', wastage_date: '2026-11-28', product_name: 'Chicken', quantity: 2, total_cost: 420, reason: 'Spoiled' },
  ]),
  ...overrides,
});

describe('RestaurantPage (Phase 7 Pack 3)', () => {
  test('default restaurantApi exports all restaurant methods', () => {
    expect(typeof restaurantApi.listTables).toBe('function');
    expect(typeof restaurantApi.createTable).toBe('function');
    expect(typeof restaurantApi.updateTable).toBe('function');
    expect(typeof restaurantApi.listKots).toBe('function');
    expect(typeof restaurantApi.createKot).toBe('function');
    expect(typeof restaurantApi.updateKotStatus).toBe('function');
    expect(typeof restaurantApi.listRecipes).toBe('function');
    expect(typeof restaurantApi.upsertRecipe).toBe('function');
    expect(typeof restaurantApi.listWastage).toBe('function');
    expect(typeof restaurantApi.logWastage).toBe('function');
  });

  test('renders tables, KOT, recipes, and wastage tabs from API', async () => {
    const api = makeApi();
    render(<RestaurantPage api={api} />);
    expect(await screen.findByText('T-01')).toBeInTheDocument();

    fireEvent.click(screen.getByText(/কিচেন টিকিট/));
    expect(await screen.findByText('KOT-202611-0001')).toBeInTheDocument();
    expect(screen.getByText('Biryani ×2')).toBeInTheDocument();

    fireEvent.click(screen.getByText(/রেসিপি ও ফুড কস্ট/));
    expect(await screen.findByText('Kacchi')).toBeInTheDocument();
    expect(screen.getByText('40%')).toBeInTheDocument();

    fireEvent.click(screen.getByText(/অপচয়/));
    expect(await screen.findByText('Chicken')).toBeInTheDocument();
    expect(screen.getByText('Spoiled')).toBeInTheDocument();
  });

  test('creates a table and advances KOT status', async () => {
    const api = makeApi();
    render(<RestaurantPage api={api} />);
    expect(await screen.findByText('T-01')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'নতুন টেবিল' }));
    fireEvent.change(screen.getByLabelText(/টেবিল নম্বর/), { target: { value: 'T-02' } });
    fireEvent.click(screen.getByRole('button', { name: 'সংরক্ষণ' }));

    await waitFor(() => expect(api.createTable).toHaveBeenCalledWith(expect.objectContaining({
      table_number: 'T-02',
      capacity: 4,
    })));
    expect(await screen.findByText('নতুন টেবিল যোগ হয়েছে')).toBeInTheDocument();

    fireEvent.click(screen.getByText(/কিচেন টিকিট/));
    fireEvent.click(await screen.findByRole('button', { name: 'রান্না শুরু' }));
    await waitFor(() => expect(api.updateKotStatus).toHaveBeenCalledWith('k1', { status: 'preparing' }));
  });

  test('shows error alert when loading fails', async () => {
    const api = makeApi({
      listTables: jest.fn().mockRejectedValue({ response: { data: { message: 'সার্ভার ত্রুটি' } } }),
    });
    render(<RestaurantPage api={api} />);
    expect(await screen.findByText('সার্ভার ত্রুটি')).toBeInTheDocument();
  });
});
