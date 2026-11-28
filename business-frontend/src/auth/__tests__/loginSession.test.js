/**
 * The login race: the app redirects away from /login the moment the user counts as signed in,
 * so everything the route guards read (hasBusiness, business_uuid) must be stored BEFORE that.
 */
import React from 'react';
import { render, screen, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import axios from 'axios';
import { AuthProvider, useAuth } from '../../contexts/AuthContext';
import ProtectedRoute from '../../components/ProtectedRoute';
import { resolveBusinessAfterLogin } from '../../onboarding/onboarding';

jest.mock('axios');

const VENDOR = { id: 'u1', roles: [{ name: 'grameen_bazaar_vendor' }] };
const CUSTOMER = { id: 'u2', roles: [{ name: 'customer' }] };
const TENANT = 'b9f98534-9ae2-4438-ae4a-176144be65b8';
const BIZ = { business_uuid: '734a9e79-fb8d-49b7-89e1-ebb310e09ce7', is_primary: true, is_active: true };

const loginResponse = (over = {}) => ({
  data: { success: true, user: VENDOR, tokens: { accessToken: 'a', refreshToken: 'r' }, tenant_uuid: TENANT, ...over },
});

beforeEach(() => {
  jest.resetAllMocks();
  localStorage.clear();
});

describe('resolveBusinessAfterLogin', () => {
  const run = (over = {}) => resolveBusinessAfterLogin({
    user: VENDOR, tenantUuid: TENANT, token: 'a', apiBase: 'http://api', ...over,
  });

  it('stores the business and sends a vendor with one to the dashboard', async () => {
    axios.get.mockResolvedValue({ data: { data: [BIZ] } });
    expect(await run()).toBe('/business/dashboard');
    expect(localStorage.getItem('hasBusiness')).toBe('true');
    expect(localStorage.getItem('business_uuid')).toBe(BIZ.business_uuid);
    expect(axios.get).toHaveBeenCalledWith('http://api/businesses', expect.objectContaining({
      params: { tenant_uuid: TENANT }, headers: { Authorization: 'Bearer a' },
    }));
  });

  it('sends a vendor with no business to setup', async () => {
    axios.get.mockResolvedValue({ data: { data: [] } });
    expect(await run()).toBe('/business/setup');
    expect(localStorage.getItem('hasBusiness')).toBe('false');
  });

  it('sends a vendor with no tenant to setup, without asking the server', async () => {
    expect(await run({ tenantUuid: undefined })).toBe('/business/setup');
    expect(axios.get).not.toHaveBeenCalled();
  });

  it('does not check anyone who is not a vendor or tenant', async () => {
    expect(await run({ user: CUSTOMER })).toBe('/business/dashboard');
    expect(axios.get).not.toHaveBeenCalled();
  });

  it('when the check cannot run, goes to the dashboard and does not claim there is no business', async () => {
    axios.get.mockRejectedValue(new Error('network'));
    expect(await run()).toBe('/business/dashboard');
    expect(localStorage.getItem('hasBusiness')).not.toBe('false');
  });
});

describe('AuthProvider.login', () => {
  const Probe = ({ onRender }) => {
    const auth = useAuth();
    onRender({ authed: auth.isAuthenticated, hasBusiness: localStorage.getItem('hasBusiness') });
    return <button onClick={() => auth.login('e', 'p').then((r) => { window.__result = r; })}>go</button>;
  };

  it('has the business stored before the user counts as signed in', async () => {
    axios.post.mockResolvedValue(loginResponse());
    axios.get.mockResolvedValue({ data: { data: [BIZ] } });
    const seen = [];
    render(<AuthProvider><Probe onRender={(s) => seen.push(s)} /></AuthProvider>);
    await act(async () => { screen.getByText('go').click(); });
    await waitFor(() => expect(seen.some((s) => s.authed)).toBe(true));

    const firstSignedIn = seen.find((s) => s.authed);
    expect(firstSignedIn.hasBusiness).toBe('true');
    expect(window.__result.redirectTo).toBe('/business/dashboard');
  });

  it('returns setup as the destination for a vendor without a business', async () => {
    axios.post.mockResolvedValue(loginResponse());
    axios.get.mockResolvedValue({ data: { data: [] } });
    render(<AuthProvider><Probe onRender={() => {}} /></AuthProvider>);
    await act(async () => { screen.getByText('go').click(); });
    await waitFor(() => expect(window.__result).toBeTruthy());
    expect(window.__result.redirectTo).toBe('/business/setup');
  });
});

describe('ProtectedRoute for a vendor', () => {
  const at = (path = '/business/dashboard') => render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <Routes>
          <Route path="/business/dashboard" element={<ProtectedRoute><div>DASHBOARD</div></ProtectedRoute>} />
          <Route path="/business/setup" element={<div>SETUP</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );

  const signedIn = (extra = {}) => {
    localStorage.setItem('accessToken', 'a');
    localStorage.setItem('user', JSON.stringify(VENDOR));
    Object.entries(extra).forEach(([k, v]) => localStorage.setItem(k, v));
  };

  it('shows the dashboard when the business is known', async () => {
    signedIn({ hasBusiness: 'true' });
    at();
    expect(await screen.findByText('DASHBOARD')).toBeInTheDocument();
  });

  it('sends a vendor known to have no business to setup', async () => {
    signedIn({ hasBusiness: 'false', tenant_uuid: TENANT });
    at();
    expect(await screen.findByText('SETUP')).toBeInTheDocument();
  });

  it('sends a vendor with no tenant at all to setup', async () => {
    signedIn();
    at();
    expect(await screen.findByText('SETUP')).toBeInTheDocument();
  });

  it('does not send a vendor with a tenant to setup just because the business check never ran', async () => {
    signedIn({ tenant_uuid: TENANT });
    at();
    expect(await screen.findByText('DASHBOARD')).toBeInTheDocument();
  });
});
