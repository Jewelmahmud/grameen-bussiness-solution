import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import axios from 'axios';
import VerifyAccount from '../../pages/auth/VerifyAccount';

jest.mock('axios');
const mockLogin = jest.fn();
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ login: mockLogin }) }));

const STATE = { email: 'v@example.com', phone: '+8801885970882', password: 'pw' };

const renderPage = () => render(
  <MemoryRouter initialEntries={[{ pathname: '/verify', state: STATE }]}>
    <Routes>
      <Route path="/verify" element={<VerifyAccount />} />
      <Route path="/business/setup" element={<div>SETUP PAGE</div>} />
      <Route path="/business/dashboard" element={<div>DASHBOARD</div>} />
    </Routes>
  </MemoryRouter>,
);

const fill = () => {
  fireEvent.change(document.querySelector('input[name="emailCode"]'), { target: { value: 'email-token' } });
  fireEvent.change(document.querySelector('input[name="phoneCode"]'), { target: { value: '123456' } });
};
const submit = () => fireEvent.submit(document.querySelector('form'));

beforeEach(() => {
  localStorage.clear();
  mockLogin.mockReset();
  axios.post.mockReset();
});

it('a retry after the phone step failed does not re-send the already used email code', async () => {
  axios.post.mockImplementation((url) => {
    if (/verify-email/.test(url)) return Promise.resolve({ data: { success: true } });
    return Promise.reject({ response: { data: { message: 'wrong code' } } });
  });
  renderPage();
  fill();
  submit();
  await screen.findByText('wrong code');

  axios.post.mockClear();
  axios.post.mockImplementation(() => Promise.resolve({ data: { success: true } }));
  mockLogin.mockResolvedValue({ user: { roles: [{ name: 'grameen_bazaar_vendor' }] }, tenant_uuid: null });
  submit();
  await screen.findByText('SETUP PAGE');
  expect(axios.post.mock.calls.filter(([url]) => /verify-email/.test(url))).toHaveLength(0);
});

it('a new vendor (no tenant yet) goes to business setup after verifying', async () => {
  axios.post.mockResolvedValue({ data: { success: true } });
  mockLogin.mockResolvedValue({ user: { roles: [{ name: 'grameen_bazaar_vendor' }] }, tenant_uuid: null });
  renderPage();
  fill();
  submit();
  await waitFor(() => expect(screen.getByText('SETUP PAGE')).toBeTruthy());
});
