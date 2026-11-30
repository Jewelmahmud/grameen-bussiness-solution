import React from 'react';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation, useNavigationType } from 'react-router-dom';
import axios from 'axios';
import DarazPage from '../DarazPage';
import DarazCallbackPage from '../DarazCallbackPage';
import InventoryDashboard from '../../pages/inventory/InventoryDashboard';
import { PlanProvider } from '../../contexts/PlanContext';
import { BusinessProvider } from '../../business/BusinessContext';
import { darazApi, inventoryApi } from '../../services/ErpApiService';
import { DOKANDAR, FREE, renderWithPlan } from '../../plan/testing/renderWithPlan';

// The dashboard shell around the routes: signed in, every module on, header widgets (which call APIs) left out.
jest.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1' }, logout: () => Promise.resolve() }),
}));
jest.mock('../../contexts/ModuleContext', () => ({
  useModules: () => ({ isModuleEnabled: () => true, loading: false }),
  useOptionalModules: () => null,
}));
jest.mock('../../notifications/NotificationBell', () => () => null);
jest.mock('../../notifications/HeaderSearch', () => () => null);
jest.mock('../../business/BusinessSwitcher', () => () => null);

const TERMS = 'এই সেবা দিতে আমার Daraz সেলার অ্যাকাউন্টের তথ্য (পণ্য, দাম, স্টক, অর্ডার ও পেমেন্ট) ব্যবহারের অনুমতি আমি Grameen Business-কে দিচ্ছি। আমি Daraz Open Platform-এর শর্ত মেনে চলব। Daraz এই শর্ত আমার ওপর প্রয়োগ করতে পারবে, এবং শর্ত ভাঙলে বা Daraz নির্দেশ দিলে আমার ব্যবহার বন্ধ হবে। আমি যেকোনো সময় সংযোগ বিচ্ছিন্ন করতে পারি।';
const CONNECT = 'Daraz অ্যাকাউন্ট সংযুক্ত করুন';
const RECONNECT = 'আবার সংযোগ করুন';
const DISCONNECT = 'সংযোগ বিচ্ছিন্ন করুন';
const SAVE = 'সেটিংস সংরক্ষণ করুন';
const SUCCESS = 'Daraz অ্যাকাউন্ট সংযুক্ত হয়েছে';
const ALREADY = 'Daraz অ্যাকাউন্ট সংযুক্ত আছে';
const NO_WAREHOUSE = /এই ব্যবসার কোনো সক্রিয় গুদাম নেই/;
const AUTHORIZE_URL = 'https://api.daraz.com.bd/oauth/authorize?state=abc';
const WITH_DARAZ = { ...DOKANDAR, features: [...DOKANDAR.features, 'daraz'] };
const NOT_IN_PLAN = 'Daraz বিক্রয় আপনার বর্তমান প্ল্যানে নেই';
const NOT_AVAILABLE = /Daraz সুবিধা এখন চালু নেই/;
const UPGRADE_NOTE = /আবার ব্যবহার করতে প্ল্যান আপগ্রেড করুন/;
const UPGRADE = 'আপগ্রেড করুন';
const CONFIRM_DISCONNECT = 'হ্যাঁ, বিচ্ছিন্ন করুন';
const DISCONNECTED = 'Daraz সংযোগ বিচ্ছিন্ন হয়েছে';

const CONNECTION = {
  connected: true,
  sellerId: '1001',
  sellerName: 'রহিম স্টোর',
  shortCode: 'BD1ABC',
  status: 'active',
  warehouseUuid: 'wh-1',
  stockBuffer: 2,
  accessExpiresAt: '2026-12-29T06:00:00.000Z',
  reconnectBy: '2027-05-20T06:00:00.000Z',
  reconnectSoon: false,
  lastError: null,
};

const WAREHOUSES = [
  { warehouseUuid: 'wh-1', name: 'মূল গুদাম' },
  { warehouseUuid: 'wh-2', name: 'শাখা গুদাম' },
];

const serverError = (message, status = 400, code = undefined) => Object.assign(new Error('Request failed'), {
  response: { status, data: { success: false, code, message } },
});

const statusOf = (connection, warehouses = WAREHOUSES) => ({
  enabled: true, termsVersion: 'draft-1', connection, warehouses,
});

/** `entitlements` puts the page inside the router and plan the dashboard gives it, for the upgrade path. */
function renderPage({ status = statusOf({ connected: false }), api: overrides = {}, entitlements } = {}) {
  const api = {
    getStatus: jest.fn().mockResolvedValue(status),
    connectStart: jest.fn().mockResolvedValue({ authorizeUrl: AUTHORIZE_URL }),
    connectComplete: jest.fn(),
    updateSettings: jest.fn(),
    disconnect: jest.fn().mockResolvedValue({ disconnected: true }),
    ...overrides,
  };
  const redirect = jest.fn();
  const page = <DarazPage api={api} redirect={redirect} />;
  if (entitlements) renderWithPlan(page, { entitlements, path: '/business/dashboard/daraz' });
  else render(page);
  return { api, redirect };
}

const expectNoSettingsOrReconnect = () => {
  expect(screen.queryByRole('button', { name: SAVE })).not.toBeInTheDocument();
  expect(screen.queryByLabelText('স্টক বাফার')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: RECONNECT })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: CONNECT })).not.toBeInTheDocument();
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  // No message that asks for something the page does not offer here.
  expect(screen.queryByText(/আবার সংযোগ করুন/)).not.toBeInTheDocument();
};

const disconnectFromPage = () => {
  fireEvent.click(screen.getByRole('button', { name: DISCONNECT }));
  fireEvent.click(screen.getByRole('button', { name: CONFIRM_DISCONNECT }));
};

describe('DarazPage', () => {
  afterEach(() => jest.restoreAllMocks());

  it('says the feature is coming soon while it is switched off', async () => {
    renderPage({ status: { enabled: false } });

    expect(await screen.findByText('শীঘ্রই আসছে')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: CONNECT })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it.each([[true], [false]])('says coming soon when switched off and not connected (allowed %s)', async (allowed) => {
    renderPage({ status: { ...statusOf({ connected: false }), enabled: false, allowed } });

    expect(await screen.findByText('শীঘ্রই আসছে')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: CONNECT })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: UPGRADE })).not.toBeInTheDocument();
    expect(screen.queryByText(NOT_IN_PLAN)).not.toBeInTheDocument();
  });

  const STALE = {
    ...CONNECTION, status: 'needs_reconnect', reconnectSoon: true,
    lastError: 'Daraz সংযোগের মেয়াদ শেষ হয়েছে। আবার সংযোগ করুন',
  };

  it.each([
    ['active', CONNECTION],
    ['in need of reconnection', STALE],
    ['about to end', { ...CONNECTION, reconnectSoon: true }],
  ])('keeps only disconnect for a connection that is %s while switched off', async (_state, connection) => {
    const { api } = renderPage({ status: { ...statusOf(connection), enabled: false, allowed: true } });

    expect(await screen.findByText('রহিম স্টোর')).toBeInTheDocument();
    expect(screen.getByText(NOT_AVAILABLE)).toBeInTheDocument();
    expect(screen.queryByText(UPGRADE_NOTE)).not.toBeInTheDocument();
    expect(screen.queryByText('শীঘ্রই আসছে')).not.toBeInTheDocument();
    expectNoSettingsOrReconnect();

    disconnectFromPage();

    expect(await screen.findByText(DISCONNECTED)).toBeInTheDocument();
    expect(api.disconnect).toHaveBeenCalledTimes(1);
    expect(screen.getByText('শীঘ্রই আসছে')).toBeInTheDocument();
    expect(screen.queryByText('রহিম স্টোর')).not.toBeInTheDocument();
  });

  it('keeps only disconnect, and offers the upgrade, when the plan no longer includes Daraz', async () => {
    jest.spyOn(axios, 'get').mockRejectedValue(new Error('offline'));
    const { api } = renderPage({ status: { ...statusOf(STALE), allowed: false }, entitlements: FREE });

    expect(await screen.findByText('রহিম স্টোর')).toBeInTheDocument();
    expect(screen.getByText(UPGRADE_NOTE)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: UPGRADE }))
      .toHaveAttribute('href', '/business/dashboard/upgrade');
    expect(screen.queryByText(NOT_AVAILABLE)).not.toBeInTheDocument();
    expectNoSettingsOrReconnect();

    disconnectFromPage();

    expect(await screen.findByText(DISCONNECTED)).toBeInTheDocument();
    expect(api.disconnect).toHaveBeenCalledTimes(1);
    expect(screen.getByText(NOT_IN_PLAN)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: CONNECT })).not.toBeInTheDocument();
  });

  it('offers no upgrade for a connection while switched off and not in the plan', async () => {
    renderPage({ status: { ...statusOf(CONNECTION), enabled: false, allowed: false } });

    expect(await screen.findByText(NOT_AVAILABLE)).toBeInTheDocument();
    expect(screen.queryByText(UPGRADE_NOTE)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: DISCONNECT })).toBeEnabled();
    expectNoSettingsOrReconnect();
  });

  it('says the plan lacks Daraz, with the upgrade path and no connect form', async () => {
    jest.spyOn(axios, 'get').mockRejectedValue(new Error('offline'));
    renderPage({ status: { ...statusOf({ connected: false }), allowed: false }, entitlements: FREE });

    expect(await screen.findByText(NOT_IN_PLAN)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: CONNECT })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: UPGRADE }));

    expect(await screen.findByText(/^UPGRADE \?plan=/)).toBeInTheDocument();
  });

  it('connects only after the terms are accepted, then goes to Daraz', async () => {
    const { api, redirect } = renderPage();

    const button = await screen.findByRole('button', { name: CONNECT });
    expect(button).toBeDisabled();

    fireEvent.click(screen.getByRole('checkbox', { name: TERMS }));
    expect(button).toBeEnabled();
    fireEvent.click(button);

    await waitFor(() => expect(redirect).toHaveBeenCalledWith(AUTHORIZE_URL));
    expect(api.connectStart).toHaveBeenCalledTimes(1);
    expect(api.connectStart).toHaveBeenCalledWith('draft-1');
  });

  it('shows the server message and stays when the sign-in cannot start', async () => {
    const { redirect } = renderPage({
      api: { connectStart: jest.fn().mockRejectedValue(serverError('এখন সংযোগ শুরু করা যাচ্ছে না', 503)) },
    });

    fireEvent.click(await screen.findByRole('checkbox', { name: TERMS }));
    fireEvent.click(screen.getByRole('button', { name: CONNECT }));

    expect(await screen.findByText('এখন সংযোগ শুরু করা যাচ্ছে না')).toBeInTheDocument();
    expect(redirect).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: CONNECT })).toBeEnabled();
  });

  it('shows the connected shop and saves the warehouse and stock buffer', async () => {
    const updateSettings = jest.fn().mockResolvedValue({ ...CONNECTION, warehouseUuid: 'wh-2', stockBuffer: 5 });
    renderPage({ status: statusOf(CONNECTION), api: { updateSettings } });

    expect(await screen.findByText('রহিম স্টোর')).toBeInTheDocument();
    expect(screen.getByText(/BD1ABC/)).toBeInTheDocument();

    const buffer = screen.getByLabelText('স্টক বাফার');
    expect(buffer).toHaveValue(2);
    const warehouse = screen.getByRole('combobox');
    expect(warehouse).toHaveTextContent('মূল গুদাম');

    fireEvent.mouseDown(warehouse);
    fireEvent.click(within(screen.getByRole('listbox')).getByText('শাখা গুদাম'));
    fireEvent.change(buffer, { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: SAVE }));

    expect(await screen.findByText('সেটিংস সংরক্ষণ হয়েছে')).toBeInTheDocument();
    expect(updateSettings).toHaveBeenCalledWith({ warehouse_uuid: 'wh-2', stock_buffer: 5 });
    expect(screen.getByLabelText('স্টক বাফার')).toHaveValue(5);
    expect(screen.queryByRole('button', { name: RECONNECT })).not.toBeInTheDocument();
    expect(screen.queryByText(/মেয়াদ শেষ হবে/)).not.toBeInTheDocument();
  });

  it('does not save without a warehouse or a buffer', async () => {
    renderPage({ status: statusOf({ ...CONNECTION, warehouseUuid: null }) });

    expect(await screen.findByRole('button', { name: SAVE })).toBeDisabled();

    fireEvent.mouseDown(screen.getByRole('combobox'));
    fireEvent.click(within(screen.getByRole('listbox')).getByText('মূল গুদাম'));
    expect(screen.getByRole('button', { name: SAVE })).toBeEnabled();

    fireEvent.change(screen.getByLabelText('স্টক বাফার'), { target: { value: '' } });
    expect(screen.getByRole('button', { name: SAVE })).toBeDisabled();
  });

  it('shows the server message when the settings are refused', async () => {
    renderPage({
      status: statusOf(CONNECTION),
      api: { updateSettings: jest.fn().mockRejectedValue(serverError('নির্বাচিত গুদামটি এই ব্যবসার সক্রিয় গুদাম নয়')) },
    });

    fireEvent.click(await screen.findByRole('button', { name: SAVE }));

    expect(await screen.findByText('নির্বাচিত গুদামটি এই ব্যবসার সক্রিয় গুদাম নয়')).toBeInTheDocument();
  });

  it('offers only the warehouses of this business, never the tenant-wide list', async () => {
    const tenantWide = jest.spyOn(inventoryApi, 'listWarehouses').mockResolvedValue([]);
    renderPage({ status: statusOf(CONNECTION, [WAREHOUSES[0]]) });

    fireEvent.mouseDown(await screen.findByRole('combobox'));

    expect(within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.textContent))
      .toEqual(['মূল গুদাম']);
    expect(screen.queryByText(NO_WAREHOUSE)).not.toBeInTheDocument();
    expect(tenantWide).not.toHaveBeenCalled();
    tenantWide.mockRestore();
  });

  it('asks for a warehouse of this business when it has none', async () => {
    renderPage({ status: statusOf({ ...CONNECTION, warehouseUuid: null }, []) });

    expect(await screen.findByText(NO_WAREHOUSE)).toHaveTextContent('গুদাম তৈরি করুন');
    expect(screen.getByRole('button', { name: SAVE })).toBeDisabled();
    expect(screen.getByRole('button', { name: DISCONNECT })).toBeEnabled();
  });

  it('offers to reconnect, with the terms again, when the connection needs it', async () => {
    const { api, redirect } = renderPage({
      status: statusOf({ ...CONNECTION, status: 'needs_reconnect', reconnectSoon: true }),
    });

    const button = await screen.findByRole('button', { name: RECONNECT });
    expect(button).toBeDisabled();
    expect(screen.queryByText(/মেয়াদ শেষ হবে/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox', { name: TERMS }));
    fireEvent.click(button);

    await waitFor(() => expect(redirect).toHaveBeenCalledWith(AUTHORIZE_URL));
    expect(api.connectStart).toHaveBeenCalledWith('draft-1');
  });

  it('warns with the date when the connection ends soon', async () => {
    const reconnectBy = '2026-12-03T06:00:00.000Z';
    renderPage({ status: statusOf({ ...CONNECTION, reconnectSoon: true, reconnectBy }) });

    const date = new Date(reconnectBy).toLocaleDateString('bn-BD', { day: 'numeric', month: 'long', year: 'numeric' });
    const warning = await screen.findByText(/মেয়াদ শেষ হবে/);
    expect(warning).toHaveTextContent(date);
    expect(screen.getByRole('button', { name: RECONNECT })).toBeInTheDocument();
  });

  it('shows the last error of the connection', async () => {
    renderPage({ status: statusOf({ ...CONNECTION, lastError: 'Daraz টোকেন নবায়ন করা যায়নি' }) });

    expect(await screen.findByText(/Daraz টোকেন নবায়ন করা যায়নি/)).toBeInTheDocument();
  });

  it('asks for confirmation before disconnecting', async () => {
    const { api } = renderPage({ status: statusOf(CONNECTION) });

    fireEvent.click(await screen.findByRole('button', { name: DISCONNECT }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(api.disconnect).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'বাতিল' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.disconnect).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: DISCONNECT }));
    fireEvent.click(screen.getByRole('button', { name: 'হ্যাঁ, বিচ্ছিন্ন করুন' }));

    expect(await screen.findByText('Daraz সংযোগ বিচ্ছিন্ন হয়েছে')).toBeInTheDocument();
    expect(api.disconnect).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('button', { name: CONNECT })).toBeDisabled();
    expect(screen.queryByText('রহিম স্টোর')).not.toBeInTheDocument();
  });

  it('shows why the status could not be loaded and tries again', async () => {
    const getStatus = jest.fn()
      .mockRejectedValueOnce(serverError('আপনার এই কাজের অনুমতি নেই', 403))
      .mockResolvedValue(statusOf({ connected: false }));
    renderPage({ api: { getStatus } });

    expect(await screen.findByText('আপনার এই কাজের অনুমতি নেই')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: CONNECT })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'আবার চেষ্টা করুন' }));
    expect(await screen.findByRole('button', { name: CONNECT })).toBeInTheDocument();
  });
});

describe('DarazCallbackPage', () => {
  const CALLBACK = '/business/dashboard/daraz/callback';
  const address = {};
  const AddressProbe = () => {
    address.location = useLocation();
    address.type = useNavigationType();
    return null;
  };
  const callbackTree = (api, search, entry = `${CALLBACK}${search}`) => (
    <React.StrictMode>
      <MemoryRouter initialEntries={[entry]}>
        <DarazCallbackPage api={api} />
        <AddressProbe />
      </MemoryRouter>
    </React.StrictMode>
  );
  const connected = () => ({
    connectComplete: jest.fn().mockResolvedValue({ ...CONNECTION, businessUuid: 'biz-1' }),
    getStatus: jest.fn(),
  });
  const INVALID = 'অনুরোধটি অবৈধ বা মেয়াদোত্তীর্ণ';
  // What the server answers once a state has been used.
  const spent = (getStatus) => ({
    connectComplete: jest.fn().mockRejectedValue(serverError(INVALID, 400, 'DARAZ_STATE_INVALID')),
    getStatus,
  });
  const expectCleanAddress = () => {
    expect(address.location.pathname).toBe(CALLBACK);
    expect(address.location.search).toBe('');
    expect(address.type).toBe('REPLACE');
    expect(screen.queryByRole('link', { name: 'Daraz পাতায় ফিরে যান' })).not.toBeInTheDocument();
  };

  it('completes the connection exactly once and shows success', async () => {
    const api = connected();
    render(callbackTree(api, '?code=c&state=s'));

    expect(await screen.findByText(SUCCESS)).toBeInTheDocument();
    expect(screen.getByText(/রহিম স্টোর/)).toBeInTheDocument();
    expect(api.connectComplete).toHaveBeenCalledTimes(1);
    expect(api.connectComplete).toHaveBeenCalledWith('c', 's');
    expect(screen.getByRole('link', { name: 'Daraz পাতায় যান' }))
      .toHaveAttribute('href', '/business/dashboard/daraz');
  });

  it('keeps the success when the page is mounted again, without a second call', async () => {
    const api = connected();
    api.connectComplete.mockResolvedValueOnce({ ...CONNECTION, businessUuid: 'biz-1' })
      .mockRejectedValue(serverError('অনুরোধটি অবৈধ'));
    const view = render(callbackTree(api, '?code=c&state=s'));
    await screen.findByText(SUCCESS);
    view.unmount();

    render(callbackTree(api, '?code=c&state=s'));

    expect(await screen.findByText(SUCCESS)).toBeInTheDocument();
    expect(screen.queryByText('অনুরোধটি অবৈধ')).not.toBeInTheDocument();
    expect(api.connectComplete).toHaveBeenCalledTimes(1);
  });

  it('shows progress while Daraz is answering, also to a page mounted meanwhile', async () => {
    let answer;
    const api = { connectComplete: jest.fn(() => new Promise((resolve) => { answer = resolve; })) };
    const view = render(callbackTree(api, '?code=c&state=s'));
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
    view.unmount();

    render(callbackTree(api, '?code=c&state=s'));
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
    await act(async () => { answer(CONNECTION); });

    expect(screen.getByText(SUCCESS)).toBeInTheDocument();
    expect(api.connectComplete).toHaveBeenCalledTimes(1);
  });

  it('takes the used code and state out of the address and keeps the success', async () => {
    const api = connected();
    render(callbackTree(api, '?code=c&state=s'));

    expect(await screen.findByText(SUCCESS)).toBeInTheDocument();

    expectCleanAddress();
    expect(api.connectComplete).toHaveBeenCalledTimes(1);
    expect(api.getStatus).not.toHaveBeenCalled();
  });

  it('still shows the success when the cleaned address is loaded again', async () => {
    const view = render(callbackTree(connected(), '?code=c&state=s'));
    await screen.findByText(SUCCESS);
    const kept = address.location;
    view.unmount();

    const reloaded = connected();
    render(callbackTree(reloaded, '', kept));

    expect(screen.getByText(SUCCESS)).toBeInTheDocument();
    expect(screen.getByText(/রহিম স্টোর/)).toBeInTheDocument();
    expect(reloaded.connectComplete).not.toHaveBeenCalled();
  });

  it('says the account is connected when a used address is opened in a new page life', async () => {
    const api = spent(jest.fn().mockResolvedValue(statusOf(CONNECTION)));
    render(callbackTree(api, '?code=c&state=s'));

    expect(await screen.findByText(ALREADY)).toBeInTheDocument();
    expect(screen.getByText(/রহিম স্টোর/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Daraz পাতায় যান' }))
      .toHaveAttribute('href', '/business/dashboard/daraz');
    expect(screen.queryByText(INVALID)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'আবার সংযোগ শুরু করুন' })).not.toBeInTheDocument();
    // It may have been a new attempt that expired, so it does not claim that this one connected.
    expect(screen.queryByText(SUCCESS)).not.toBeInTheDocument();
    expectCleanAddress();
    expect(api.connectComplete).toHaveBeenCalledTimes(1);
    expect(api.getStatus).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['no account is connected', () => Promise.resolve(statusOf({ connected: false }))],
    ['the connection must be made again', () => Promise.resolve(statusOf({ ...CONNECTION, status: 'needs_reconnect' }))],
    ['the integration is switched off', () => Promise.resolve({ enabled: false })],
    ['the status cannot be read', () => Promise.reject(serverError('পাওয়া যায়নি', 500))],
  ])('keeps the error for a used state when %s', async (_case, answer) => {
    const api = spent(jest.fn(answer));
    render(callbackTree(api, '?code=c&state=s'));

    expect(await screen.findByText(INVALID)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'আবার সংযোগ শুরু করুন' })).toBeInTheDocument();
    expect(screen.queryByText(ALREADY)).not.toBeInTheDocument();
    expect(api.getStatus).toHaveBeenCalledTimes(1);
  });

  it.each([['?state=s'], ['?code=c'], ['']])('makes no call and links back for "%s"', (search) => {
    const api = connected();
    render(callbackTree(api, search));

    expect(screen.getByRole('link', { name: 'Daraz পাতায় ফিরে যান' }))
      .toHaveAttribute('href', '/business/dashboard/daraz');
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(api.connectComplete).not.toHaveBeenCalled();
  });

  it('shows the server message and a link to start again', async () => {
    const api = {
      connectComplete: jest.fn().mockRejectedValue(
        serverError('Daraz অনুরোধটি সম্পন্ন করতে পারেনি', 502, 'DARAZ_API_ERROR'),
      ),
      getStatus: jest.fn(),
    };
    render(callbackTree(api, '?code=c&state=s'));

    expect(await screen.findByText('Daraz অনুরোধটি সম্পন্ন করতে পারেনি')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'আবার সংযোগ শুরু করুন' }))
      .toHaveAttribute('href', '/business/dashboard/daraz');
    expect(screen.queryByText(SUCCESS)).not.toBeInTheDocument();
    expect(api.connectComplete).toHaveBeenCalledTimes(1);
    expect(api.getStatus).not.toHaveBeenCalled();
  });

  it('shows a Bangla message when there is no answer from the server', async () => {
    const api = { connectComplete: jest.fn().mockRejectedValue(new Error('Network Error')) };
    render(callbackTree(api, '?code=c&state=s'));

    expect(await screen.findByText('Daraz সংযোগ সম্পন্ন করা যায়নি')).toBeInTheDocument();
    expect(screen.queryByText('Network Error')).not.toBeInTheDocument();
  });
});

describe('Daraz in the ERP dashboard', () => {
  const flag = process.env.REACT_APP_DARAZ_ENABLED;

  afterEach(() => {
    jest.restoreAllMocks();
    localStorage.clear();
    if (flag === undefined) delete process.env.REACT_APP_DARAZ_ENABLED;
    else process.env.REACT_APP_DARAZ_ENABLED = flag;
  });

  function renderDashboard(path, { entitlements = WITH_DARAZ, listBusinesses } = {}) {
    const planService = { fetchEntitlements: jest.fn().mockResolvedValue(entitlements), fetchPlans: jest.fn() };
    const businessApi = { listBusinesses: listBusinesses || jest.fn().mockResolvedValue([]) };
    render(
      <React.StrictMode>
        <BusinessProvider api={businessApi}>
          <PlanProvider service={planService}>
            <MemoryRouter initialEntries={[path]}>
              <Routes>
                <Route path="/business/dashboard/*" element={<InventoryDashboard />} />
              </Routes>
            </MemoryRouter>
          </PlanProvider>
        </BusinessProvider>
      </React.StrictMode>,
    );
    return { planService };
  }

  it('lists Daraz in the menu only when it is switched on', async () => {
    process.env.REACT_APP_DARAZ_ENABLED = 'true';
    jest.spyOn(darazApi, 'getStatus').mockResolvedValue({ enabled: false });
    renderDashboard('/business/dashboard/daraz');

    expect(await screen.findByText('শীঘ্রই আসছে')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Daraz বিক্রয়/ })).toHaveAttribute('aria-selected', 'true');
  });

  it.each([[undefined], ['false']])('has no menu item when the switch is %s', async (value) => {
    if (value === undefined) delete process.env.REACT_APP_DARAZ_ENABLED;
    else process.env.REACT_APP_DARAZ_ENABLED = value;
    jest.spyOn(darazApi, 'getStatus').mockResolvedValue({ enabled: false });
    renderDashboard('/business/dashboard/daraz');

    expect(await screen.findByText('শীঘ্রই আসছে')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Daraz বিক্রয়/ })).not.toBeInTheDocument();
  });

  const LAPSED = { ...statusOf(CONNECTION), allowed: false };

  it('lets a vendor without the plan reach the connection and end it', async () => {
    jest.spyOn(axios, 'get').mockRejectedValue(new Error('offline'));
    jest.spyOn(darazApi, 'getStatus').mockResolvedValue(LAPSED);
    renderDashboard('/business/dashboard/daraz', { entitlements: FREE });

    expect(await screen.findByText('রহিম স্টোর')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: DISCONNECT })).toBeEnabled();
    expect(screen.queryByText(NOT_IN_PLAN)).not.toBeInTheDocument();
  });

  it('opens that page from the locked menu item', async () => {
    process.env.REACT_APP_DARAZ_ENABLED = 'true';
    jest.spyOn(axios, 'get').mockRejectedValue(new Error('offline'));
    jest.spyOn(darazApi, 'getStatus').mockResolvedValue(LAPSED);
    renderDashboard('/business/dashboard/daraz/callback', { entitlements: FREE });

    // The callback screen stays locked; the menu item carries the lock mark and still leads to the page.
    expect(await screen.findByText(NOT_IN_PLAN)).toBeInTheDocument();
    const tab = screen.getByRole('tab', { name: /Daraz বিক্রয়/ });
    expect(within(tab).getByLabelText('লক করা')).toBeInTheDocument();
    fireEvent.click(tab);

    expect(await screen.findByRole('button', { name: DISCONNECT })).toBeEnabled();
  });

  it('locks the return screen for a plan without Daraz', async () => {
    jest.spyOn(axios, 'get').mockRejectedValue(new Error('offline'));
    const complete = jest.spyOn(darazApi, 'connectComplete');
    renderDashboard('/business/dashboard/daraz/callback?code=c&state=locked', { entitlements: FREE });

    expect(await screen.findByText('Daraz বিক্রয় আপনার বর্তমান প্ল্যানে নেই')).toBeInTheDocument();
    expect(complete).not.toHaveBeenCalled();
  });

  it('keeps the query string and completes once while the business is still loading', async () => {
    localStorage.setItem('accessToken', 'test-token');
    const complete = jest.spyOn(darazApi, 'connectComplete')
      .mockResolvedValueOnce({ ...CONNECTION, businessUuid: 'biz-1' })
      .mockRejectedValue(serverError('অনুরোধটি অবৈধ'));
    let answerBusinesses;
    const listBusinesses = jest.fn(() => new Promise((resolve) => { answerBusinesses = resolve; }));
    const { planService } = renderDashboard(
      '/business/dashboard/daraz/callback?code=the-code&state=the-state', { listBusinesses },
    );

    expect(await screen.findByText(SUCCESS)).toBeInTheDocument();

    // The business arrives late: the plan is read again and the main area is mounted anew.
    await act(async () => { answerBusinesses([{ business_uuid: 'biz-1', is_primary: true }]); });
    await waitFor(() => expect(planService.fetchEntitlements).toHaveBeenCalledWith('biz-1'));

    expect(await screen.findByText(SUCCESS)).toBeInTheDocument();
    expect(screen.queryByText('অনুরোধটি অবৈধ')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Daraz পাতায় ফিরে যান' })).not.toBeInTheDocument();
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete).toHaveBeenCalledWith('the-code', 'the-state');
  });
});

describe('darazApi', () => {
  afterEach(() => jest.restoreAllMocks());
  const answer = (data) => Promise.resolve({ data: { success: true, data } });
  const url = (path) => expect.stringMatching(new RegExp(`/daraz/${path}$`));
  const config = expect.objectContaining({ headers: expect.any(Object) });

  it('calls the Daraz endpoints and returns their data', async () => {
    const get = jest.spyOn(axios, 'get').mockImplementation(() => answer({ enabled: false }));
    const post = jest.spyOn(axios, 'post').mockImplementation(() => answer({ authorizeUrl: AUTHORIZE_URL }));
    const patch = jest.spyOn(axios, 'patch').mockImplementation(() => answer(CONNECTION));
    const remove = jest.spyOn(axios, 'delete').mockImplementation(() => answer({ disconnected: true }));

    await expect(darazApi.getStatus()).resolves.toEqual({ enabled: false });
    expect(get).toHaveBeenCalledWith(url('status'), config);

    await expect(darazApi.connectStart('draft-1')).resolves.toEqual({ authorizeUrl: AUTHORIZE_URL });
    expect(post).toHaveBeenLastCalledWith(url('connect/start'), { terms_version: 'draft-1' }, config);

    await darazApi.connectComplete('c', 's');
    expect(post).toHaveBeenLastCalledWith(url('connect/complete'), { code: 'c', state: 's' }, config);

    await expect(darazApi.updateSettings({ warehouse_uuid: 'wh-1', stock_buffer: 3 })).resolves.toEqual(CONNECTION);
    expect(patch).toHaveBeenCalledWith(url('settings'), { warehouse_uuid: 'wh-1', stock_buffer: 3 }, config);

    await expect(darazApi.disconnect()).resolves.toEqual({ disconnected: true });
    expect(remove).toHaveBeenCalledWith(url('connection'), config);
  });

  it('renders the Daraz logo on DarazPage', async () => {
    renderPage();
    expect(await screen.findByAltText('Daraz')).toBeInTheDocument();
  });
});
