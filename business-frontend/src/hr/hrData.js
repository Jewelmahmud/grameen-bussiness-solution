/** What the attendance and payroll screens show. The server decides pay and working days. */
import { formatDate, localDigits } from '../utils/format';

export const MONTHS = [
  'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
  'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
];

/** The choices a person makes. Payroll counts "present" and "late" on working days. */
export const ATTENDANCE_OPTIONS = [
  { value: 'present', label: 'উপস্থিত' },
  { value: 'late', label: 'দেরিতে উপস্থিত' },
  { value: 'absent', label: 'অনুপস্থিত' },
  { value: 'leave', label: 'ছুটিতে' },
];
const SERVER_ONLY = { holiday: 'ছুটির দিন', weekend: 'সাপ্তাহিক ছুটি', half_day: 'অর্ধদিবস' };

export const statusLabel = (status) => ATTENDANCE_OPTIONS.find((o) => o.value === status)?.label
  || SERVER_ONLY[status] || (status ? status : 'লেখা হয়নি');

/** Today in Bangladesh (UTC+6). */
export const todayInDhaka = (now = Date.now()) => new Date(now + 6 * 60 * 60 * 1000).toISOString().slice(0, 10);

/** Why a date is a day off by the business settings ('' for a working day). */
export function offDayNote(date, data) {
  if (!date || !data) return '';
  const holiday = (data.holidays || []).find((h) => String(h.holiday_date).slice(0, 10) === date);
  if (holiday) return `ছুটি: ${holiday.name}`;
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return (data.settings?.weekly_off_days || []).map(Number).includes(weekday) ? 'সাপ্তাহিক ছুটি' : '';
}

/** One row per employee with the status recorded for the day ('' when none). */
export function attendanceRows(employees, records) {
  const saved = new Map((records || []).map((r) => [r.employee_uuid, r.status]));
  return (employees || []).map((e) => ({
    employeeUuid: e.employee_uuid,
    code: e.employee_code || '',
    name: e.name || '',
    saved: saved.get(e.employee_uuid) || '',
  }));
}

export const normalizeRun = (r) => ({
  uuid: r.run_uuid,
  year: Number(r.year),
  month: Number(r.month),
  label: `${MONTHS[Number(r.month) - 1] || r.month} ${localDigits(r.year)}`,
  net: Number(r.total_net || 0),
  employees: Number(r.employee_count || 0),
  processed: formatDate(r.processed_at),
});

export const normalizeSlip = (i) => ({
  uuid: i.item_uuid || i.employee_uuid,
  code: i.employee_code || '',
  name: i.employee_name || '',
  base: Number(i.base_salary || 0),
  deductions: Number(i.deductions || 0),
  net: Number(i.net_pay || 0),
  worked: Number(i.working_days || 0),
  total: Number(i.total_days || 0),
});
