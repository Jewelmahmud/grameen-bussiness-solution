import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import axios from 'axios';
import { hrApi } from '../../services/ErpApiService';
import AttendanceTab from '../AttendanceTab';
import PayrollRunsTab from '../PayrollRunsTab';
import { offDayNote } from '../hrData';

const employees = [
  { employee_uuid: 'e1', employee_code: 'EMP-0001', name: 'রহিম' },
  { employee_uuid: 'e2', employee_code: 'EMP-0002', name: 'করিম' },
];

describe('the default hr API calls the routes the server has', () => {
  afterEach(() => jest.restoreAllMocks());

  it('processes payroll, reads a run\'s items and acts on a leave request', async () => {
    const post = jest.spyOn(axios, 'post').mockResolvedValue({ data: { data: {} } });
    const get = jest.spyOn(axios, 'get').mockResolvedValue({ data: { data: { run_uuid: 'r1', items: [{ item_uuid: 'i1' }] } } });
    const patch = jest.spyOn(axios, 'patch').mockResolvedValue({ data: { data: {} } });

    await hrApi.processPayroll({ year: 2026, month: 11 });
    expect(post.mock.calls[0][0]).toMatch(/\/hr\/payroll\/process$/);

    await expect(hrApi.getPayrollItems('r1')).resolves.toEqual([{ item_uuid: 'i1' }]);
    expect(get.mock.calls[0][0]).toMatch(/\/hr\/payroll\/r1$/);

    await hrApi.updateLeaveStatus('l1', { action: 'approve' });
    expect(patch.mock.calls[0][0]).toMatch(/\/hr\/leave-requests\/l1\/action$/);
  });
});

describe('offDayNote', () => {
  const settings = { settings: { weekly_off_days: [5] }, holidays: [{ holiday_date: '2026-12-16', name: 'বিজয় দিবস' }] };

  it('names the holiday or says it is the weekly off day', () => {
    expect(offDayNote('2026-12-16', settings)).toBe('ছুটি: বিজয় দিবস');
    expect(offDayNote('2026-11-27', settings)).toBe('সাপ্তাহিক ছুটি');
    expect(offDayNote('2026-11-28', settings)).toBe('');
    expect(offDayNote('2026-11-28', null)).toBe('');
  });
});

const attendanceApi = (records = []) => ({
  listEmployees: jest.fn().mockResolvedValue(employees),
  listAttendance: jest.fn().mockResolvedValue(records),
  markAttendance: jest.fn().mockResolvedValue({}),
});
// A factory: CRA resets mocks before every test.
const fridaysOff = () => ({ get: jest.fn().mockResolvedValue({ settings: { weekly_off_days: [5] }, holidays: [] }) });

describe('AttendanceTab', () => {
  it('shows what is recorded for the day and saves only what changed', async () => {
    const api = attendanceApi([{ employee_uuid: 'e1', status: 'late' }]);
    render(<AttendanceTab api={api} settingsApi={fridaysOff()} today="2026-11-28" />);

    const first = await screen.findByLabelText('অবস্থা: রহিম');
    expect(first).toHaveValue('late');
    expect(screen.getByLabelText('অবস্থা: করিম')).toHaveValue('');
    expect(api.listAttendance).toHaveBeenCalledWith({ start_date: '2026-11-28', end_date: '2026-11-28', limit: 500 });
    expect(screen.getByRole('button', { name: 'সংরক্ষণ করুন' })).toBeDisabled();

    fireEvent.change(screen.getByLabelText('অবস্থা: করিম'), { target: { value: 'absent' } });
    fireEvent.click(screen.getByRole('button', { name: 'সংরক্ষণ করুন' }));

    expect(await screen.findByText('১ জনের উপস্থিতি সংরক্ষিত হয়েছে')).toBeInTheDocument();
    expect(api.markAttendance).toHaveBeenCalledTimes(1);
    expect(api.markAttendance).toHaveBeenCalledWith({ employee_uuid: 'e2', attendance_date: '2026-11-28', status: 'absent' });
  });

  it('marks everyone not yet recorded as present in one press', async () => {
    const api = attendanceApi([{ employee_uuid: 'e1', status: 'absent' }]);
    render(<AttendanceTab api={api} settingsApi={fridaysOff()} today="2026-11-28" />);
    await screen.findByLabelText('অবস্থা: রহিম');

    fireEvent.click(screen.getByRole('button', { name: 'বাকিদের উপস্থিত দিন' }));

    expect(screen.getByLabelText('অবস্থা: রহিম')).toHaveValue('absent');
    expect(screen.getByLabelText('অবস্থা: করিম')).toHaveValue('present');
  });

  it('says when the chosen day is a day off', async () => {
    render(<AttendanceTab api={attendanceApi()} settingsApi={fridaysOff()} today="2026-11-28" />);
    await screen.findByLabelText('অবস্থা: রহিম');
    expect(screen.queryByText(/সাপ্তাহিক ছুটি/)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('তারিখ'), { target: { value: '2026-11-27' } });

    expect(await screen.findByText(/সাপ্তাহিক ছুটি/)).toBeInTheDocument();
  });

  it('shows the server message when saving fails and keeps the choice', async () => {
    const api = attendanceApi();
    api.markAttendance.mockRejectedValue({ response: { data: { message: 'অনুমতি নেই' } } });
    render(<AttendanceTab api={api} settingsApi={fridaysOff()} today="2026-11-28" />);
    fireEvent.change(await screen.findByLabelText('অবস্থা: রহিম'), { target: { value: 'present' } });
    fireEvent.click(screen.getByRole('button', { name: 'সংরক্ষণ করুন' }));

    expect(await screen.findByText('অনুমতি নেই')).toBeInTheDocument();
    expect(screen.getByLabelText('অবস্থা: রহিম')).toHaveValue('present');
  });
});

const run = { run_uuid: 'r1', year: 2026, month: 10, total_net: '13000', total_gross: '13000', employee_count: 1 };
const payrollApi = (runs = [run]) => ({
  listPayrollRuns: jest.fn().mockResolvedValue(runs),
  getPayrollItems: jest.fn().mockResolvedValue([
    { item_uuid: 'i1', employee_code: 'EMP-0001', employee_name: 'রহিম', base_salary: '26000', net_pay: '13000', working_days: 13, total_days: 26 },
  ]),
  processPayroll: jest.fn().mockResolvedValue({ run_uuid: 'r2' }),
});

describe('PayrollRunsTab', () => {
  it('shows the latest run with each employee\'s days and pay', async () => {
    const api = payrollApi();
    render(<PayrollRunsTab api={api} today="2026-11-28" />);

    const row = await screen.findByRole('row', { name: /রহিম/ });
    expect(api.getPayrollItems).toHaveBeenCalledWith('r1');
    expect(screen.getByRole('option', { name: /অক্টোবর ২০২৬/ })).toBeInTheDocument();
    expect(within(row).getByText('১৩/২৬')).toBeInTheDocument();
    expect(within(row).getByText('৳২৬,০০০')).toBeInTheDocument();
    expect(within(row).getByText('৳১৩,০০০')).toBeInTheDocument();
  });

  it('asks before processing a month, then reloads', async () => {
    const api = payrollApi([]);
    render(<PayrollRunsTab api={api} today="2026-11-28" />);
    expect(await screen.findByText('কোনো পে-রোল প্রক্রিয়া হয়নি')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'পে-রোল প্রক্রিয়া করুন' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/আবার করা যাবে না/)).toBeInTheDocument();
    expect(api.processPayroll).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'নিশ্চিত করুন' }));

    await waitFor(() => expect(api.processPayroll).toHaveBeenCalledWith({ year: 2026, month: 11 }));
    await waitFor(() => expect(api.listPayrollRuns).toHaveBeenCalledTimes(2));
  });

  it('offers nothing to run to someone the server keeps out of payroll', async () => {
    const api = payrollApi([]);
    api.listPayrollRuns.mockRejectedValue({ response: { status: 403, data: { message: 'বেতন সব ব্যবসার জন্য একসাথে হিসাব হয়' } } });
    render(<PayrollRunsTab api={api} today="2026-11-28" />);

    expect(await screen.findByText('বেতন সব ব্যবসার জন্য একসাথে হিসাব হয়')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'পে-রোল প্রক্রিয়া করুন' })).not.toBeInTheDocument();
    expect(screen.queryByText('কোনো পে-রোল প্রক্রিয়া হয়নি')).not.toBeInTheDocument();
  });

  it('shows why a month cannot be processed', async () => {
    const api = payrollApi([]);
    api.processPayroll.mockRejectedValue({ response: { data: { message: 'সক্রিয় কর্মচারী নেই' } } });
    render(<PayrollRunsTab api={api} today="2026-11-28" />);
    await screen.findByText('কোনো পে-রোল প্রক্রিয়া হয়নি');
    fireEvent.click(screen.getByRole('button', { name: 'পে-রোল প্রক্রিয়া করুন' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'নিশ্চিত করুন' }));

    expect(await screen.findByText('সক্রিয় কর্মচারী নেই')).toBeInTheDocument();
  });
});
