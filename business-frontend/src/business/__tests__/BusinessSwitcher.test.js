import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BusinessProvider, useBusiness } from '../BusinessContext';
import BusinessSwitcher from '../BusinessSwitcher';
import { BUSINESS_CHANGED_EVENT } from '../businessData';

const TWO_BUSINESSES = [
  {
    business_uuid: 'biz-pharm',
    business_name: 'রহিম ফার্মেসি',
    business_name_en: 'Rahim Pharmacy',
    business_type_uuid: 'bt-pharm',
    business_type_name: 'Pharmacy',
    business_type_name_bn: 'ফার্মেসি',
    is_primary: true,
    is_active: true,
  },
  {
    business_uuid: 'biz-groc',
    business_name: 'রহিম গ্রোসারি',
    business_name_en: 'Rahim Grocery',
    business_type_uuid: 'bt-groc',
    business_type_name: 'Grocery',
    business_type_name_bn: 'মুদি দোকান',
    is_primary: false,
    is_active: true,
  },
];

const ContextProbe = () => {
  const { activeBusinessId, businesses, switchBusiness } = useBusiness();
  return (
    <div>
      <span data-testid="active-id">{activeBusinessId || 'none'}</span>
      <span data-testid="count">{businesses.length}</span>
      <button onClick={() => switchBusiness('biz-groc')}>go-groc</button>
      <button onClick={() => switchBusiness('non-existent')}>go-bad</button>
    </div>
  );
};

describe('BusinessContext and BusinessSwitcher', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('accessToken', 'tok-123');
    localStorage.setItem('tenant_uuid', 'tenant-1');
  });

  test('loads businesses, falls back to primary if stored id is stale, and persists it', async () => {
    localStorage.setItem('business_uuid', 'stale-other-tenant-biz');
    const api = { listBusinesses: jest.fn().mockResolvedValue(TWO_BUSINESSES) };

    render(
      <BusinessProvider api={api}>
        <ContextProbe />
      </BusinessProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('active-id')).toHaveTextContent('biz-pharm');
    });
    expect(screen.getByTestId('count')).toHaveTextContent('2');
    expect(localStorage.getItem('business_uuid')).toBe('biz-pharm');
    expect(localStorage.getItem('business_type_uuid')).toBe('bt-pharm');
  });

  test('switchBusiness updates state, localStorage, and dispatches change event; ignores unknown id', async () => {
    const api = { listBusinesses: jest.fn().mockResolvedValue(TWO_BUSINESSES) };
    const listener = jest.fn();
    window.addEventListener(BUSINESS_CHANGED_EVENT, listener);

    render(
      <BusinessProvider api={api}>
        <ContextProbe />
      </BusinessProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('active-id')).toHaveTextContent('biz-pharm');
    });

    fireEvent.click(screen.getByText('go-bad'));
    expect(screen.getByTestId('active-id')).toHaveTextContent('biz-pharm');
    expect(listener).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('go-groc'));
    expect(screen.getByTestId('active-id')).toHaveTextContent('biz-groc');
    expect(localStorage.getItem('business_uuid')).toBe('biz-groc');
    expect(localStorage.getItem('business_type_uuid')).toBe('bt-groc');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0][0].detail.business_uuid).toBe('biz-groc');

    window.removeEventListener(BUSINESS_CHANGED_EVENT, listener);
  });

  test('does not fetch businesses when signed out', async () => {
    localStorage.removeItem('accessToken');
    const api = { listBusinesses: jest.fn().mockResolvedValue(TWO_BUSINESSES) };

    render(
      <BusinessProvider api={api}>
        <ContextProbe />
      </BusinessProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('count')).toHaveTextContent('0');
    });
    expect(api.listBusinesses).not.toHaveBeenCalled();
  });

  test('BusinessSwitcher renders static label for a single business', async () => {
    const api = { listBusinesses: jest.fn().mockResolvedValue([TWO_BUSINESSES[0]]) };

    render(
      <BusinessProvider api={api}>
        <BusinessSwitcher language="bn" />
      </BusinessProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('রহিম ফার্মেসি')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /ব্যবসা পরিবর্তন/i })).not.toBeInTheDocument();
  });

  test('BusinessSwitcher lets the owner switch between multiple businesses', async () => {
    const api = { listBusinesses: jest.fn().mockResolvedValue(TWO_BUSINESSES) };
    const onSwitched = jest.fn();

    render(
      <BusinessProvider api={api}>
        <BusinessSwitcher language="bn" onSwitched={onSwitched} />
      </BusinessProvider>,
    );

    const trigger = await screen.findByRole('button', { name: /ব্যবসা পরিবর্তন/i });
    expect(trigger).toHaveTextContent('রহিম ফার্মেসি');

    fireEvent.click(trigger);
    expect(screen.getByText('ফার্মেসি')).toBeInTheDocument();
    expect(screen.getByText('মুদি দোকান')).toBeInTheDocument();

    fireEvent.click(screen.getByText('রহিম গ্রোসারি'));

    await waitFor(() => {
      expect(trigger).toHaveTextContent('রহিম গ্রোসারি');
    });
    expect(localStorage.getItem('business_uuid')).toBe('biz-groc');
    expect(onSwitched).toHaveBeenCalledWith(expect.objectContaining({ business_uuid: 'biz-groc' }));
  });

  test('BusinessSwitcher renders English names when language=en', async () => {
    const api = { listBusinesses: jest.fn().mockResolvedValue(TWO_BUSINESSES) };

    render(
      <BusinessProvider api={api}>
        <BusinessSwitcher language="en" variant="drawer" />
      </BusinessProvider>,
    );

    const trigger = await screen.findByRole('button', { name: /switch business/i });
    expect(trigger).toHaveTextContent('Rahim Pharmacy');
  });
});
