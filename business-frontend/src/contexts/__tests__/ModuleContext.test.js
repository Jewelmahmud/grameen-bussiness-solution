import React from 'react';
import { render, screen, waitFor, act } from '@testing-library/react';
import axios from 'axios';
import { ModuleProvider, useModules } from '../ModuleContext';

jest.mock('axios');
const mockAuth = { user: { id: 'u1' }, isAuthenticated: true }; // stable object: the provider re-fetches when it changes
jest.mock('../AuthContext', () => ({ useAuth: () => mockAuth }));
jest.mock('../../config/api', () => ({ getApiBaseUrl: () => 'http://api' }));

let ctx;
const Probe = () => { ctx = useModules(); return <div>{ctx.loading ? 'loading' : 'ready'}</div>; };

const mount = async (modules) => {
  axios.get.mockResolvedValue({ data: { success: true, modules, subscription: { plan: 'x', allowedModules: modules } } });
  render(<ModuleProvider><Probe /></ModuleProvider>);
  await waitFor(() => expect(screen.getByText('ready')).toBeInTheDocument());
};

beforeEach(() => { jest.resetAllMocks(); localStorage.clear(); });

describe('ModuleContext switches', () => {
  it('disabling a module turns it off in isModuleEnabled after the server accepts', async () => {
    await mount(['inventory', 'crm']);
    axios.post.mockResolvedValue({ data: { success: true } });
    await act(async () => { await ctx.disableModule('crm'); });
    expect(ctx.isModuleEnabled('crm')).toBe(false);
    expect(ctx.isModuleEnabled('inventory')).toBe(true);
  });

  it('enabling a module turns it on', async () => {
    await mount(['inventory']);
    axios.post.mockResolvedValue({ data: { success: true } });
    await act(async () => { await ctx.enableModule('crm'); });
    expect(ctx.isModuleEnabled('crm')).toBe(true);
  });

  it('keeps the old state and shows the server message when the server refuses (409)', async () => {
    await mount(['inventory', 'accounting', 'accounts_payable']);
    axios.post.mockRejectedValue({ response: { status: 409, data: { message: 'অন্য মডিউল এটি ব্যবহার করছে' } } });
    // dependency check is also done in the browser, so use a module that passes it locally
    await expect(act(async () => { await ctx.disableModule('accounts_payable'); })).rejects.toThrow('অন্য মডিউল এটি ব্যবহার করছে');
    expect(ctx.isModuleEnabled('accounts_payable')).toBe(true);
  });

  it('refuses locally to turn off a module another enabled module needs', async () => {
    await mount(['inventory', 'accounting', 'accounts_payable']);
    await expect(act(async () => { await ctx.disableModule('accounting'); })).rejects.toThrow();
    expect(axios.post).not.toHaveBeenCalled();
  });
});
