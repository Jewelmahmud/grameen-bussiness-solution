/**
 * Pure warranty rules: dates, phone / IMEI normalisation and per-unit expansion of a sale line.
 * Dates are plain 'YYYY-MM-DD' strings handled in UTC so server timezone never shifts them.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

const parseDate = (s) => {
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
const formatDate = (ms) => new Date(ms).toISOString().slice(0, 10);
const isIsoDate = (s) => {
  const str = String(s || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10) === str;
};

/** Add whole months; a day past the target month's end clamps to its last day (Jan 31 + 1 → Feb 28/29). */
function addMonths(dateStr, months) {
  const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number);
  const total = (m - 1) + Number(months);
  const year = y + Math.floor(total / 12);
  const month = ((total % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return formatDate(Date.UTC(year, month, Math.min(d, lastDay)));
}

/** Valid through the expiry day itself. daysLeft is negative once expired. */
function validity(expiryStr, todayStr) {
  const daysLeft = Math.round((parseDate(expiryStr) - parseDate(todayStr)) / DAY_MS);
  return { valid: daysLeft >= 0, daysLeft };
}

/** Last 10 digits of a Bangladeshi number (+880 1712-345678, 8801712345678, 01712345678 all → 1712345678). */
function normalizePhone(raw) {
  const digits = String(raw ?? '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : null;
}

/**
 * 'YYYY-MM-DD' from a pg DATE (parsed by node-postgres as local midnight) or an ISO string.
 * Uses local getters for Date objects so a +06:00 server never shifts the day.
 */
function toDateStr(v) {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) {
    const p = (n) => String(n).padStart(2, '0');
    return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())}`;
  }
  return String(v).slice(0, 10);
}

/** Calendar day in Bangladesh (Asia/Dhaka), independent of the server's or the database's clock zone. */
function todayInDhaka(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(now);
}

const SERIAL_MAX = 100; // warranty.warranties.serial_number VARCHAR(100)

const normalizeImei = (raw) => String(raw ?? '').replace(/\D/g, '');
const isValidImei = (raw) => raw !== null && raw !== undefined && /^\d{15}$/.test(normalizeImei(raw));

const clean = (v) => {
  const s = String(v ?? '').trim();
  return s || null;
};

/**
 * Turn one sale line into warranty units (one per unit sold).
 * @returns {{ units: Array<{serial_number: string|null, imei: string|null}>, error: string|null }}
 */
function expandUnits(item, product) {
  const hasWarranty = Boolean(product?.has_warranty) && Number(product?.warranty_period) > 0;
  const requiresSerial = Boolean(product?.requires_serial);
  if (!hasWarranty && !requiresSerial) return { units: [], error: null };

  const qty = Number(item?.quantity);
  if (!Number.isInteger(qty) || qty <= 0) {
    return { units: [], error: 'Warranty items need a whole-number quantity' };
  }

  const given = Array.isArray(item?.serials) ? item.serials : [];
  if (given.length > qty) return { units: [], error: `More serials than units (${qty})` };

  const units = [];
  const seenImei = new Set();
  for (let i = 0; i < qty; i += 1) {
    const entry = given[i] || {};
    const serial = clean(entry.serial_number);
    if (serial && serial.length > SERIAL_MAX) return { units: [], error: `Serial number is too long (max ${SERIAL_MAX})` };
    const rawImei = clean(entry.imei);
    if (rawImei !== null && !isValidImei(rawImei)) return { units: [], error: 'IMEI must be 15 digits' };
    const imei = rawImei === null ? null : normalizeImei(rawImei);
    if (imei) {
      if (seenImei.has(imei)) return { units: [], error: 'Same IMEI entered twice' };
      seenImei.add(imei);
    }
    if (requiresSerial && !serial && !imei) {
      return { units: [], error: `Serial or IMEI needed for each unit (${qty})` };
    }
    units.push({ serial_number: serial, imei });
  }
  return { units: hasWarranty ? units : [], error: null };
}

module.exports = {
  addMonths, validity, normalizePhone, normalizeImei, isValidImei, expandUnits, toDateStr, todayInDhaka, isIsoDate,
};
