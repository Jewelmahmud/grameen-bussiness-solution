import React from 'react';
import { render, screen, within, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../../contexts/AuthContext';
import { AuthPopupProvider } from '../../contexts/AuthPopupContext';
import AuthPopup from '../AuthPopup';
import { createSessionStore } from '../../api/session';
import { GilabError } from '../../api/gilab';

// These tests type whole forms with user-event, which can pass 5 s on a busy machine.
jest.setTimeout(20000);

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

const USER = { id: 'u-1', firstName: 'Rahima', phone: '01712345678', roles: [{ name: 'customer' }] };
const TOKENS = { accessToken: 'acc', refreshToken: 'ref', expiresIn: 900 };

function fakeGilab(overrides = {}) {
  return {
    login: jest.fn().mockResolvedValue({ user: USER, tokens: TOKENS }),
    register: jest.fn().mockResolvedValue({ ...USER, status: 'PENDING_VERIFICATION' }),
    verifyPhone: jest.fn().mockResolvedValue({ success: true }),
    resendPhoneCode: jest.fn().mockResolvedValue({ success: true }),
    refresh: jest.fn(),
    logout: jest.fn(),
    me: jest.fn(),
    ...overrides,
  };
}

async function openPopup(tab, gilab = fakeGilab()) {
  const store = createSessionStore(memoryStorage());
  render(
    <MemoryRouter>
      <AuthProvider gilab={gilab} store={store}>
        <AuthPopupProvider>
          <AuthPopup />
        </AuthPopupProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
  act(() => { window.dispatchEvent(new CustomEvent('openAuthPopup', { detail: { tab } })); });
  await screen.findByRole('dialog');
  return { gilab, user: userEvent.setup() };
}

const loginForm = () => within(screen.getByRole('form', { name: 'লগইন ফর্ম' }));
const registerForm = () => within(screen.getByRole('form', { name: 'রেজিস্টার ফর্ম' }));
const verifyForm = () => within(screen.getByRole('form', { name: 'যাচাই ফর্ম' }));

describe('AuthPopup login', () => {
  it('logs in with a mobile number and closes', async () => {
    const { gilab, user } = await openPopup('login');
    await user.type(loginForm().getByPlaceholderText('মোবাইল নম্বর বা ইমেইল'), '01712345678');
    await user.type(loginForm().getByPlaceholderText('পাসওয়ার্ড'), 'secret12');
    await user.click(loginForm().getByRole('button', { name: 'লগইন' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(gilab.login).toHaveBeenCalledWith({ identifier: '01712345678', password: 'secret12' });
  });

  it('offers no password recovery while there is nothing behind it', async () => {
    await openPopup('login');
    expect(screen.queryByText('পাসওয়ার্ড ভুলে গেছেন?')).not.toBeInTheDocument();
  });

  it('refuses something that is neither a mobile number nor an email', async () => {
    const { gilab, user } = await openPopup('login');
    await user.type(loginForm().getByPlaceholderText('মোবাইল নম্বর বা ইমেইল'), 'abc');
    await user.type(loginForm().getByPlaceholderText('পাসওয়ার্ড'), 'secret12');
    await user.click(loginForm().getByRole('button', { name: 'লগইন' }));
    expect(await loginForm().findByText('মোবাইল নম্বর বা ইমেইল সঠিক নয়')).toBeInTheDocument();
    expect(gilab.login).not.toHaveBeenCalled();
  });

  it('shows the GiLab error message', async () => {
    const gilab = fakeGilab({ login: jest.fn().mockRejectedValue(new GilabError('পাসওয়ার্ড ভুল', { code: 'AUTH_FAILED', status: 401 })) });
    const { user } = await openPopup('login', gilab);
    await user.type(loginForm().getByPlaceholderText('মোবাইল নম্বর বা ইমেইল'), '01712345678');
    await user.type(loginForm().getByPlaceholderText('পাসওয়ার্ড'), 'secret12');
    await user.click(loginForm().getByRole('button', { name: 'লগইন' }));
    expect(await screen.findByText('পাসওয়ার্ড ভুল')).toBeInTheDocument();
  });

  it('asks for the SMS code when the phone is not verified yet, then signs in', async () => {
    const login = jest.fn()
      .mockRejectedValueOnce(new GilabError('যাচাই প্রয়োজন', { code: 'VERIFICATION_REQUIRED', status: 401 }))
      .mockResolvedValueOnce({ user: USER, tokens: TOKENS });
    const { gilab, user } = await openPopup('login', fakeGilab({ login }));
    await user.type(loginForm().getByPlaceholderText('মোবাইল নম্বর বা ইমেইল'), '01712345678');
    await user.type(loginForm().getByPlaceholderText('পাসওয়ার্ড'), 'secret12');
    await user.click(loginForm().getByRole('button', { name: 'লগইন' }));

    expect(await verifyForm().findByText(/01712345678/)).toBeInTheDocument();
    await user.type(verifyForm().getByLabelText('যাচাই কোড'), '1234');
    await user.click(verifyForm().getByRole('button', { name: 'যাচাই করুন' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(gilab.verifyPhone).toHaveBeenCalledWith({ phone: '01712345678', code: '1234' });
    expect(login).toHaveBeenCalledTimes(2);
  });
});

describe('AuthPopup register', () => {
  async function fillRegister(user, { phone = '01712345678', password = 'secret12', confirm = password } = {}) {
    await user.type(registerForm().getByLabelText('প্রথম নাম'), 'Rahima');
    await user.type(registerForm().getByLabelText('শেষের নাম'), 'Begum');
    await user.type(registerForm().getByLabelText(/মোবাইল নম্বর/), phone);
    await user.type(registerForm().getByLabelText(/^পাসওয়ার্ড\s*\*?$/), password);
    await user.type(registerForm().getByLabelText(/পাসওয়ার্ড নিশ্চিত করুন/), confirm);
  }

  it('creates a GiLab account with phone only (email optional), verifies the code and signs in', async () => {
    const { gilab, user } = await openPopup('register');
    await fillRegister(user);
    await user.click(registerForm().getByRole('button', { name: 'রেজিস্টার' }));

    await waitFor(() => expect(gilab.register).toHaveBeenCalledWith({
      phone: '01712345678', password: 'secret12', firstName: 'Rahima', lastName: 'Begum', email: '',
    }));
    await user.type(await verifyForm().findByLabelText('যাচাই কোড'), '4321');
    await user.click(verifyForm().getByRole('button', { name: 'যাচাই করুন' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(gilab.verifyPhone).toHaveBeenCalledWith({ phone: '01712345678', code: '4321' });
    expect(gilab.login).toHaveBeenCalledWith({ identifier: '01712345678', password: 'secret12' });
  });

  it('refuses a number that is not a Bangladeshi mobile number', async () => {
    const { gilab, user } = await openPopup('register');
    await fillRegister(user, { phone: '12345' });
    await user.click(registerForm().getByRole('button', { name: 'রেজিস্টার' }));
    expect(await registerForm().findByText('সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)')).toBeInTheDocument();
    expect(gilab.register).not.toHaveBeenCalled();
  });

  it('requires at least 8 characters for the password (GiLab rule)', async () => {
    const { gilab, user } = await openPopup('register');
    await fillRegister(user, { password: 'short1', confirm: 'short1' });
    await user.click(registerForm().getByRole('button', { name: 'রেজিস্টার' }));
    expect(await registerForm().findByText('পাসওয়ার্ড অন্তত ৮ অক্ষর')).toBeInTheDocument();
    expect(gilab.register).not.toHaveBeenCalled();
  });

  it('can resend the SMS code', async () => {
    const { gilab, user } = await openPopup('register');
    await fillRegister(user);
    await user.click(registerForm().getByRole('button', { name: 'রেজিস্টার' }));
    await user.click(await verifyForm().findByRole('button', { name: 'আবার কোড পাঠান' }));
    expect(gilab.resendPhoneCode).toHaveBeenCalledWith('01712345678');
  });
});
