/**
 * Working days of a business: every calendar day less its weekly off days (0 = Sunday) and holidays.
 * With nothing configured every day is a working day. Dates are plain YYYY-MM-DD (no time zones).
 */
const pad = (n) => String(n).padStart(2, '0');

function offDayReason(date, { weeklyOff = [], holidays = [] } = {}) {
  if (holidays.includes(date)) return 'holiday';
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return weeklyOff.map(Number).includes(weekday) ? 'weekend' : null;
}

function workingDaysOf({ year, month, weeklyOff = [], holidays = [] }) {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const dates = [];
  for (let day = 1; day <= last; day += 1) {
    const date = `${year}-${pad(month)}-${pad(day)}`;
    if (!offDayReason(date, { weeklyOff, holidays })) dates.push(date);
  }
  return { dates, count: dates.length };
}

/** Salary for the days worked out of the month's working days, never above the salary. */
function earnedSalary(base, worked, total) {
  if (!(total > 0)) return 0;
  return Math.round((Number(base || 0) / total) * Math.min(worked, total) * 100) / 100;
}

module.exports = { workingDaysOf, offDayReason, earnedSalary };
