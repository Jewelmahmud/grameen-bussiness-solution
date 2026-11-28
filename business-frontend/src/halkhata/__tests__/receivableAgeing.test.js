import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ReceivableAgeingTab from '../ReceivableAgeingTab';
import HalkhataPage from '../HalkhataPage';
import { financeApi } from '../../services/ErpApiService';

const REPORT = {
  as_of_date: '2026-11-26',
  items: [
    {
      customer_uuid: 'c-1',
      name: 'রহিম মিয়া',
      phone: '01711000111',
      customer_code: 'CUS-00001',
      total: 1500,
      current: 500,
      days_31_60: 700,
      days_61_90: 300,
      over_90: 0,
      oldest_unpaid_date: '2026-09-10',
    },
  ],
  totals: {
    count: 1,
    total: 1500,
    current: 500,
    days_31_60: 700,
    days_61_90: 300,
    over_90: 0,
  },
};

describe('ReceivableAgeingTab & HalkhataPage integration', () => {
  test('default financeApi exposes getReceivableAgeing', () => {
    expect(typeof financeApi.getReceivableAgeing).toBe('function');
  });

  test('renders KPI totals, ageing rows, date filter refetch, and collect/statement callbacks', async () => {
    const getReceivableAgeing = jest.fn().mockResolvedValue(REPORT);
    const onCollect = jest.fn();
    const onViewStatement = jest.fn();

    render(
      <ReceivableAgeingTab
        api={{ getReceivableAgeing }}
        onCollect={onCollect}
        onViewStatement={onViewStatement}
      />,
    );

    expect(await screen.findByText('রহিম মিয়া')).toBeInTheDocument();
    expect(screen.getByTestId('ageing-total')).toHaveTextContent(/১,৫০০|1,500/);

    fireEvent.click(screen.getByRole('button', { name: 'আদায়: রহিম মিয়া' }));
    expect(onCollect).toHaveBeenCalledWith(expect.objectContaining({ id: 'c-1', name: 'রহিম মিয়া', due: 1500 }));

    fireEvent.click(screen.getByRole('button', { name: 'হিসাব: রহিম মিয়া' }));
    expect(onViewStatement).toHaveBeenCalledWith(expect.objectContaining({ id: 'c-1', name: 'রহিম মিয়া' }));

    fireEvent.change(screen.getByLabelText('তারিখ অনুযায়ী'), { target: { value: '2026-10-31' } });
    await waitFor(() => expect(getReceivableAgeing).toHaveBeenCalledWith({ as_of_date: '2026-10-31' }));
  });

  test('HalkhataPage switches between dues list and ageing analysis tabs', async () => {
    const api = {
      listHalkhata: jest.fn().mockResolvedValue([]),
      getReceivableAgeing: jest.fn().mockResolvedValue(REPORT),
      collectDue: jest.fn(),
      getDueStatement: jest.fn(),
      createCustomer: jest.fn(),
    };

    render(<HalkhataPage api={api} />);
    await waitFor(() => expect(api.listHalkhata).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('tab', { name: 'বকেয়া বিশ্লেষণ' }));
    expect(await screen.findByText('রহিম মিয়া')).toBeInTheDocument();
  });
});
