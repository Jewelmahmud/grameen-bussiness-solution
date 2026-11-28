import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import InvitationPage from '../InvitationPage';
import SettingsPage from '../SettingsPage';
import RoutedInvitationPage from '../../pages/HalkhataInvitationPage';
import RoutedSettingsPage from '../../pages/HalkhataSettingsPage';
import { financeApi } from '../../services/ErpApiService';
import {
  eventProblem, buildEventPayload, attendProblem, buildAttendPayload, nextStatuses, treatEstimate,
} from '../eventData';

const E1 = '11111111-1111-4111-8111-111111111111';
const I1 = '22222222-2222-4222-8222-222222222221';
const I2 = '22222222-2222-4222-8222-222222222222';
const C1 = '99999999-9999-4999-8999-999999999991';
const C2 = '99999999-9999-4999-8999-999999999992';
const C3 = '99999999-9999-4999-8999-999999999993';

const summary = (extra = {}) => ({
  event_uuid: E1, event_name: 'হালখাতা ১৪৩৪', event_date: '2027-04-15', event_time: '17:30:00', venue: 'দোকান',
  status: 'planned', treat_budget: 0, invited: 2, attended: 0, collected: 0, ...extra,
});
const invitation = (id, user, name, extra = {}) => ({
  invitation_uuid: id, user_uuid: user, name, phone: '01712345678', invitation_code: `HK-${name}`, due_at_invite: 500,
  current_due: 400, status: 'pending', sent_at: null, attended_at: null, amount_paid: 0, treat_received: null,
  message: `প্রিয় ${name}`, ...extra,
});
const detail = (extra = {}) => ({
  ...summary(), sms_configured: true,
  invitations: [invitation(I1, C1, 'রহিম'), invitation(I2, C2, 'করিম', { sent_at: '2026-11-28T10:00:00Z' })],
  ...extra,
});
const settings = (extra = {}) => ({
  invitation_message: 'নিমন্ত্রণ {name}', reminder_message: 'তাগাদা {due}', treat_budget_per_customer: 50, is_default: false, ...extra,
});
const openingDues = (extra = {}) => ({
  accounting_enabled: true, total_unposted: 590.5, receivable_opening_balance: 0,
  customers: [{ customer_uuid: C1, name: 'রহিম', phone: '017', opening_due: 500 }, { customer_uuid: C2, name: 'করিম', phone: '018', opening_due: 90.5 }],
  ...extra,
});

const make = (over = {}) => ({
  listHalkhataEvents: jest.fn().mockResolvedValue([summary()]),
  getHalkhataEvent: jest.fn().mockResolvedValue(detail()),
  createHalkhataEvent: jest.fn().mockResolvedValue({ event_uuid: E1 }),
  updateHalkhataEvent: jest.fn().mockResolvedValue({ event_uuid: E1 }),
  inviteToHalkhata: jest.fn().mockResolvedValue({ invited: 1, skipped: [] }),
  sendHalkhataSms: jest.fn().mockResolvedValue({ sent: 1, failed: 0, skipped: 0, results: [{ customer_uuid: C1, status: 'sent' }] }),
  attendHalkhata: jest.fn().mockResolvedValue({ amount_paid: 100, payment_number: 'PAY-202611-0009', new_due: 300 }),
  getHalkhataSettings: jest.fn().mockResolvedValue(settings()),
  saveHalkhataSettings: jest.fn().mockImplementation(async (body) => ({ ...settings(), ...body })),
  getOpeningDues: jest.fn().mockResolvedValue(openingDues()),
  postOpeningDues: jest.fn().mockResolvedValue({ posted: 2, total: 590.5 }),
  listHalkhata: jest.fn().mockResolvedValue([
    { customer_uuid: C1, name: 'রহিম', phone: '01712345678', due: 400 },
    { customer_uuid: C3, name: 'সালমা', phone: '01812345678', due: 250 },
    { customer_uuid: '99999999-9999-4999-8999-999999999994', name: 'নতুন', phone: '01912345678', due: 0 },
  ]),
  ...over,
});
const serverError = (message) => ({ response: { data: { message } } });
const openEvent = async () => userEvent.click(await screen.findByRole('button', { name: 'খুলুন: হালখাতা ১৪৩৪' }));

describe('halkhata event rules', () => {
  it('needs a name and a date and sends only filled fields', () => {
    expect(eventProblem({ name: '', date: '2027-04-15' })).toMatch(/নাম/);
    expect(eventProblem({ name: 'x', date: '' })).toMatch(/তারিখ/);
    expect(eventProblem({ name: 'x', date: '2027-04-15', budget: '-1' })).toMatch(/বাজেট/);
    expect(eventProblem({ name: 'x', date: '2027-04-15' })).toBeNull();
    expect(buildEventPayload({ name: ' x ', date: '2027-04-15', time: '', venue: ' দোকান ', message: '', budget: '200' })).toEqual({
      event_name: 'x', event_date: '2027-04-15', event_time: '', venue: 'দোকান', invitation_message: '', treat_budget: 200,
    });
  });
  it('takes no more than the due at attendance unless it is an advance', () => {
    expect(attendProblem({ amount: '', due: 400 })).toBeNull();
    expect(attendProblem({ amount: '-5', due: 400 })).not.toBeNull();
    expect(attendProblem({ amount: '500', due: 400 })).toMatch(/অগ্রিম/);
    expect(attendProblem({ amount: '500', due: 400, advance: true })).toBeNull();
    expect(buildAttendPayload({ amount: '', method: 'cash', treat: ' মিষ্টি ', advance: false }))
      .toEqual({ amount: 0, method: 'cash', treat_received: 'মিষ্টি' });
    expect(buildAttendPayload({ amount: '500', method: 'mobile_banking', treat: '', advance: true }))
      .toEqual({ amount: 500, method: 'mobile_banking', advance: true });
  });
  it('knows which status may follow', () => {
    expect(nextStatuses('planned')).toEqual(['active', 'completed', 'cancelled']);
    expect(nextStatuses('active')).toEqual(['completed', 'cancelled']);
    expect(nextStatuses('completed')).toEqual([]);
  });
  it('estimates treats from the per-customer budget only when the event has none', () => {
    expect(treatEstimate({ treat_budget: 0, invited: 4 }, { treat_budget_per_customer: 50 })).toBe(200);
    expect(treatEstimate({ treat_budget: 900, invited: 4 }, { treat_budget_per_customer: 50 })).toBe(0);
  });
  it('the real API has every call the two screens use', () => {
    ['listHalkhataEvents', 'getHalkhataEvent', 'createHalkhataEvent', 'updateHalkhataEvent', 'inviteToHalkhata', 'sendHalkhataSms',
      'attendHalkhata', 'getHalkhataSettings', 'saveHalkhataSettings', 'getOpeningDues', 'postOpeningDues', 'listHalkhata']
      .forEach((fn) => expect(typeof financeApi[fn]).toBe('function'));
  });
  it('the routed pages are these screens, not the old mock ones', () => {
    expect(RoutedInvitationPage).toBe(InvitationPage);
    expect(RoutedSettingsPage).toBe(SettingsPage);
  });
});

describe('the default halkhata API', () => {
  const calls = [
    ['listHalkhataEvents', [], 'get', '/finance/halkhata/events'],
    ['getHalkhataEvent', [E1], 'get', `/finance/halkhata/events/${E1}`],
    ['createHalkhataEvent', [{ event_name: 'x' }], 'post', '/finance/halkhata/events'],
    ['updateHalkhataEvent', [E1, { status: 'active' }], 'put', `/finance/halkhata/events/${E1}`],
    ['inviteToHalkhata', [E1, { customer_uuids: [C1] }], 'post', `/finance/halkhata/events/${E1}/invitations`],
    ['sendHalkhataSms', [E1, {}], 'post', `/finance/halkhata/events/${E1}/send-sms`],
    ['attendHalkhata', [I1, { amount: 5 }], 'post', `/finance/halkhata/invitations/${I1}/attend`],
    ['getHalkhataSettings', [], 'get', '/finance/halkhata/settings'],
    ['saveHalkhataSettings', [{}], 'put', '/finance/halkhata/settings'],
    ['getOpeningDues', [], 'get', '/finance/halkhata/opening-dues'],
    ['postOpeningDues', [], 'post', '/finance/halkhata/opening-dues/post'],
  ];
  afterEach(() => jest.restoreAllMocks());
  it.each(calls)('%s calls its endpoint and returns the data', async (name, args, method, path) => {
    const spy = jest.spyOn(axios, method).mockResolvedValue({ data: { success: true, data: { ok: true } } });
    await expect(financeApi[name](...args)).resolves.toEqual({ ok: true });
    expect(spy.mock.calls[0][0].endsWith(path)).toBe(true);
  });
  it('sends the chosen customers in the request body', async () => {
    const spy = jest.spyOn(axios, 'post').mockResolvedValue({ data: { success: true, data: {} } });
    await financeApi.inviteToHalkhata(E1, { customer_uuids: [C1] });
    expect(spy.mock.calls[0][1]).toMatchObject({ customer_uuids: [C1] });
  });
});

describe('InvitationPage', () => {
  it('lists the real events, or says there are none', async () => {
    const { unmount } = render(<InvitationPage api={make()} />);
    expect(await screen.findByText('হালখাতা ১৪৩৪')).toBeInTheDocument();
    expect(screen.getByText('2027-04-15')).toBeInTheDocument();
    unmount();
    render(<InvitationPage api={make({ listHalkhataEvents: jest.fn().mockResolvedValue([]) })} />);
    expect(await screen.findByText('এখনো কোনো হালখাতা তৈরি করা হয়নি')).toBeInTheDocument();
  });

  it('creates an event and opens it', async () => {
    const api = make({ listHalkhataEvents: jest.fn().mockResolvedValue([]) });
    render(<InvitationPage api={api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'নতুন হালখাতা' }));
    const dialog = await screen.findByRole('dialog');
    const create = within(dialog).getByRole('button', { name: 'তৈরি করুন' });
    expect(create).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText(/হালখাতার নাম/), 'নববর্ষ');
    await userEvent.type(within(dialog).getByLabelText(/^তারিখ/), '2027-04-15');
    await userEvent.click(create);
    await waitFor(() => expect(api.createHalkhataEvent).toHaveBeenCalledWith(expect.objectContaining({ event_name: 'নববর্ষ', event_date: '2027-04-15' })));
    await waitFor(() => expect(api.getHalkhataEvent).toHaveBeenCalledWith(E1));
  });

  it('shows an invitation list with the due then and now', async () => {
    render(<InvitationPage api={make()} />);
    await openEvent();
    const row = await screen.findByRole('row', { name: /রহিম/ });
    expect(within(row).getByText('HK-রহিম')).toBeInTheDocument();
    expect(within(row).getByText('৳৫০০')).toBeInTheDocument();
    expect(within(row).getByText('৳৪০০')).toBeInTheDocument();
    // 2 invited × ৳50 per customer
    expect(await screen.findByText(/আনুমানিক আপ্যায়ন খরচ ৳১০০/)).toBeInTheDocument();
  });

  it('invites the chosen customers, leaving out those already invited', async () => {
    const api = make();
    render(<InvitationPage api={api} />);
    await openEvent();
    await userEvent.click(await screen.findByRole('button', { name: 'গ্রাহক আমন্ত্রণ' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByLabelText('বাছাই: রহিম')).toBeDisabled();
    expect(within(dialog).queryByLabelText('বাছাই: নতুন')).not.toBeInTheDocument();
    await userEvent.click(within(dialog).getByLabelText('শুধু যাদের বাকি আছে'));
    expect(within(dialog).getByLabelText('বাছাই: নতুন')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByLabelText('বাছাই: সালমা'));
    await userEvent.click(within(dialog).getByRole('button', { name: /^আমন্ত্রণ করুন/ }));
    await waitFor(() => expect(api.inviteToHalkhata).toHaveBeenCalledWith(E1, { customer_uuids: [C3] }));
    expect(api.listHalkhata).toHaveBeenCalledWith({ min_due: -999999999, limit: 500 });
    expect(await screen.findByText(/১ জনকে আমন্ত্রণ করা হয়েছে/)).toBeInTheDocument();
  });

  it('sends the SMS to those not yet sent, or again to one customer', async () => {
    const api = make();
    render(<InvitationPage api={api} />);
    await openEvent();
    await userEvent.click(await screen.findByRole('button', { name: 'এসএমএস পাঠান (১)' }));
    await waitFor(() => expect(api.sendHalkhataSms).toHaveBeenCalledWith(E1, {}));
    expect(await screen.findByText(/পাঠানো হয়েছে ১/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'আবার পাঠান: করিম' }));
    await waitFor(() => expect(api.sendHalkhataSms).toHaveBeenLastCalledWith(E1, { customer_uuids: [C2] }));
  });

  it('without a gateway cannot send but offers the phone SMS app', async () => {
    render(<InvitationPage api={make({ getHalkhataEvent: jest.fn().mockResolvedValue(detail({ sms_configured: false })) })} />);
    await openEvent();
    expect(await screen.findByText(/গেটওয়ে সেটআপ করা হয়নি/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'এসএমএস পাঠান (১)' })).toBeDisabled();
    expect(screen.getByRole('link', { name: 'ফোনে পাঠান: রহিম' }))
      .toHaveAttribute('href', `sms:01712345678?body=${encodeURIComponent('প্রিয় রহিম')}`);
  });

  it("shows the server's reason when sending is refused", async () => {
    const api = make({ sendHalkhataSms: jest.fn().mockRejectedValue(serverError('আপনার বর্তমান প্ল্যানে এই সুবিধা নেই')) });
    render(<InvitationPage api={api} />);
    await openEvent();
    await userEvent.click(await screen.findByRole('button', { name: 'এসএমএস পাঠান (১)' }));
    expect(await screen.findByText(/প্ল্যানে এই সুবিধা নেই/)).toBeInTheDocument();
  });

  it('records attendance with the money paid', async () => {
    const api = make();
    render(<InvitationPage api={api} />);
    await openEvent();
    await userEvent.click(await screen.findByRole('button', { name: 'উপস্থিত: রহিম' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/আদায়ের পরিমাণ/), '100');
    await userEvent.type(within(dialog).getByLabelText(/আপ্যায়ন/), 'মিষ্টি');
    await userEvent.click(within(dialog).getByRole('button', { name: 'সংরক্ষণ করুন' }));
    await waitFor(() => expect(api.attendHalkhata).toHaveBeenCalledWith(I1, { amount: 100, method: 'cash', treat_received: 'মিষ্টি' }));
    expect(await screen.findByText(/PAY-202611-0009/)).toBeInTheDocument();
  });

  it('changes the status after asking, and offers nothing on a finished event', async () => {
    const api = make();
    render(<InvitationPage api={api} />);
    await openEvent();
    await userEvent.click(await screen.findByRole('button', { name: 'বাতিল করুন' }));
    expect(api.updateHalkhataEvent).not.toHaveBeenCalled();
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'হ্যাঁ' }));
    await waitFor(() => expect(api.updateHalkhataEvent).toHaveBeenCalledWith(E1, { status: 'cancelled' }));
  });

  it('a cancelled event cannot be changed, invited to or attended', async () => {
    render(<InvitationPage api={make({ getHalkhataEvent: jest.fn().mockResolvedValue(detail({ status: 'cancelled' })) })} />);
    await openEvent();
    await screen.findByText('রহিম');
    ['গ্রাহক আমন্ত্রণ', 'সম্পাদনা', 'শুরু করুন', 'বাতিল করুন', 'উপস্থিত: রহিম', 'এসএমএস পাঠান (১)']
      .forEach((name) => expect(screen.queryByRole('button', { name })).not.toBeInTheDocument());
  });

  it('shows a load error instead of an empty list', async () => {
    render(<InvitationPage api={make({ listHalkhataEvents: jest.fn().mockRejectedValue(serverError('সার্ভার সমস্যা')) })} />);
    expect(await screen.findByText('সার্ভার সমস্যা')).toBeInTheDocument();
    expect(screen.queryByText('এখনো কোনো হালখাতা তৈরি করা হয়নি')).not.toBeInTheDocument();
  });
});

describe('SettingsPage', () => {
  it('loads and saves the messages and the treat budget', async () => {
    const api = make();
    render(<SettingsPage api={api} />);
    const budget = await screen.findByLabelText(/আপ্যায়ন বাজেট/);
    expect(screen.getByLabelText('নিমন্ত্রণ বার্তা')).toHaveValue('নিমন্ত্রণ {name}');
    await userEvent.clear(budget);
    await userEvent.type(budget, '75');
    await userEvent.click(screen.getByRole('button', { name: 'সেটিংস সংরক্ষণ করুন' }));
    await waitFor(() => expect(api.saveHalkhataSettings).toHaveBeenCalledWith({
      invitation_message: 'নিমন্ত্রণ {name}', reminder_message: 'তাগাদা {due}', treat_budget_per_customer: 75,
    }));
    expect(await screen.findByText('সেটিংস সংরক্ষণ হয়েছে')).toBeInTheDocument();
  });

  it('does not offer to save when the settings could not be loaded', async () => {
    render(<SettingsPage api={make({ getHalkhataSettings: jest.fn().mockRejectedValue(serverError('লোড হয়নি')) })} />);
    expect(await screen.findByText('লোড হয়নি')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'সেটিংস সংরক্ষণ করুন' })).toBeDisabled();
  });

  it('posts the listed earlier dues only after asking', async () => {
    const api = make();
    render(<SettingsPage api={api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'হিসাবে তুলুন' }));
    expect(api.postOpeningDues).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByText(/দুবার গোনা/)).not.toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'হ্যাঁ, তুলুন' }));
    await waitFor(() => expect(api.postOpeningDues).toHaveBeenCalledWith({ customer_uuids: [C1, C2] }));
    expect(await screen.findByText(/২ জনের আগের বাকি/)).toBeInTheDocument();
    expect(api.getOpeningDues).toHaveBeenCalledTimes(2);
  });

  it('warns about double counting when the receivable account already has an opening balance', async () => {
    render(<SettingsPage api={make({ getOpeningDues: jest.fn().mockResolvedValue(openingDues({ receivable_opening_balance: 1000 })) })} />);
    expect(await screen.findByText(/দুবার গোনা/)).toHaveTextContent('৳১,০০০');
    await userEvent.click(screen.getByRole('button', { name: 'হিসাবে তুলুন' }));
    expect(within(await screen.findByRole('dialog')).getByText(/দুবার গোনা/)).toBeInTheDocument();
  });

  it('says when nothing is left to post, and when the plan has no accounting', async () => {
    const { unmount } = render(<SettingsPage api={make({ getOpeningDues: jest.fn().mockResolvedValue(openingDues({ customers: [], total_unposted: 0 })) })} />);
    expect(await screen.findByText(/সব আগের বাকি হিসাবে তোলা আছে/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'হিসাবে তুলুন' })).not.toBeInTheDocument();
    unmount();
    render(<SettingsPage api={make({ getOpeningDues: jest.fn().mockResolvedValue(openingDues({ accounting_enabled: false, customers: [], total_unposted: 0 })) })} />);
    expect(await screen.findByText(/প্ল্যানে হিসাবরক্ষণ নেই/)).toBeInTheDocument();
  });
});
