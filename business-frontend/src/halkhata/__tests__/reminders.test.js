import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ReminderDialog from '../ReminderDialog';
import HalkhataPage from '../HalkhataPage';
import { financeApi } from '../../services/ErpApiService';
import { smsLink, reminderResultText } from '../reminderData';

const C1 = '99999999-9999-4999-8999-999999999991';
const C2 = '99999999-9999-4999-8999-999999999992';
const C3 = '99999999-9999-4999-8999-999999999993';
const row = (id, name, extra = {}) => ({
  customer_uuid: id, name, phone: '01712345678', due: 500, overdue: 0, message: `প্রিয় ${name}`, segments: 1,
  phone_ok: true, reminded_today: false, ...extra,
});
const preview = (over = {}) => ({
  configured: true, quota: { limit: 50, used: 10, left: 40 }, template: 'প্রিয় {name}',
  customers: [row(C1, 'রহিম', { overdue: 200 }), row(C2, 'করিম', { phone_ok: false, phone: '12' }), row(C3, 'সালমা')],
  ...over,
});
const make = (over) => ({
  getReminderPreview: jest.fn().mockResolvedValue(preview(over)),
  sendReminders: jest.fn().mockResolvedValue({ sent: 1, failed: 0, skipped: 0, results: [{ customer_uuid: C1, status: 'sent' }] }),
  getReminderLog: jest.fn().mockResolvedValue([]),
});

describe('reminder helpers', () => {
  it('builds a link that opens the phone SMS app with the message', () => {
    expect(smsLink('+880 1712-345678', 'বাকি ৳5')).toBe(`sms:+8801712345678?body=${encodeURIComponent('বাকি ৳5')}`);
    expect(smsLink('', 'x')).toBe('');
  });
  it('summarises a send, naming why some were not sent', () => {
    const text = reminderResultText({
      sent: 1, failed: 1, skipped: 1,
      results: [
        { customer_uuid: C1, status: 'sent' }, { customer_uuid: C2, status: 'failed', reason: 'Invalid API Key' },
        { customer_uuid: C3, status: 'skipped', reason: 'quota' },
      ],
    }, preview().customers);
    expect(text.summary).toContain('পাঠানো হয়েছে ১');
    expect(text.problems).toEqual(['করিম: Invalid API Key', 'সালমা: এই মাসের এসএমএস সীমা শেষ']);
  });
  it('the real API has the calls the dialog uses', () => {
    ['getReminderPreview', 'sendReminders', 'getReminderLog'].forEach((fn) => expect(typeof financeApi[fn]).toBe('function'));
  });
});

describe('ReminderDialog', () => {
  it('preselects overdue customers and sends only to those ticked', async () => {
    const api = make();
    render(<ReminderDialog open api={api} onClose={() => {}} />);
    expect(await screen.findByLabelText('বাছাই: রহিম')).toBeChecked();
    expect(screen.getByLabelText('বাছাই: সালমা')).not.toBeChecked();
    expect(screen.getByLabelText('বাছাই: করিম')).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: /এসএমএস পাঠান/ }));
    await waitFor(() => expect(api.sendReminders).toHaveBeenCalledWith({ customer_uuids: [C1], template: 'প্রিয় {name}' }));
    expect(await screen.findByText(/পাঠানো হয়েছে ১/)).toBeInTheDocument();
  });

  it('without a gateway says so, cannot send, and offers the phone SMS app', async () => {
    const api = make({ configured: false });
    render(<ReminderDialog open api={api} onClose={() => {}} />);
    expect(await screen.findByText(/গেটওয়ে সেটআপ করা হয়নি/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /এসএমএস পাঠান/ })).toBeDisabled();
    expect(screen.getByRole('link', { name: 'ফোনে পাঠান: রহিম' })).toHaveAttribute('href', expect.stringMatching(/^sms:01712345678\?body=/));
    expect(screen.queryByRole('link', { name: 'ফোনে পাঠান: করিম' })).not.toBeInTheDocument();
  });

  it('refreshes the messages after the text is edited', async () => {
    const api = make();
    render(<ReminderDialog open api={api} onClose={() => {}} />);
    const box = await screen.findByLabelText('বার্তা');
    await userEvent.clear(box);
    await userEvent.type(box, 'বাকি দিন');
    await userEvent.click(screen.getByRole('button', { name: 'বার্তা হালনাগাদ' }));
    await waitFor(() => expect(api.getReminderPreview).toHaveBeenLastCalledWith({ template: 'বাকি দিন' }));
  });

  it('blocks sending when the monthly limit is used up', async () => {
    render(<ReminderDialog open api={make({ quota: { limit: 50, used: 50, left: 0 } })} onClose={() => {}} />);
    await screen.findByLabelText('বাছাই: রহিম');
    expect(screen.getByRole('button', { name: /এসএমএস পাঠান/ })).toBeDisabled();
  });

  it('shows the messages already sent', async () => {
    const api = make();
    api.getReminderLog.mockResolvedValue([{ sms_uuid: 's', name: 'রহিম', phone: '017', status: 'sent', sent_on: '2026-11-28', message: 'x' }]);
    render(<ReminderDialog open api={api} onClose={() => {}} />);
    await userEvent.click(await screen.findByRole('tab', { name: 'পাঠানো বার্তা' }));
    const table = await screen.findByRole('table');
    expect(within(table).getByText('2026-11-28')).toBeInTheDocument();
    expect(within(table).getByText('পৌঁছেছে গেটওয়েতে')).toBeInTheDocument();
  });

  it('shows the server message, e.g. when the plan has no SMS', async () => {
    const api = make();
    api.getReminderPreview.mockRejectedValue({ response: { data: { message: 'আপনার বর্তমান প্ল্যানে এই সুবিধা নেই' } } });
    render(<ReminderDialog open api={api} onClose={() => {}} />);
    expect(await screen.findByText(/প্ল্যানে এই সুবিধা নেই/)).toBeInTheDocument();
  });
});

describe('HalkhataPage reminders', () => {
  it('opens the reminder dialog', async () => {
    const api = { ...make(), listHalkhata: jest.fn().mockResolvedValue([]) };
    render(<HalkhataPage api={api} />);
    await userEvent.click(screen.getByRole('button', { name: 'তাগাদা (SMS)' }));
    await waitFor(() => expect(api.getReminderPreview).toHaveBeenCalled());
  });
});
