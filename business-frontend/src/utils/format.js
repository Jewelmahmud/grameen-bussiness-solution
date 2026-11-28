/**
 * Money, numbers and dates as the screens and printed documents show them. Digits follow the language the
 * user chose (`preferredLanguage`: Bangla unless it is "en"); amounts use lakh grouping in both.
 */
const english = () => {
  try {
    return localStorage.getItem('preferredLanguage') === 'en';
  } catch {
    return false;
  }
};

const locale = () => (english() ? 'en-IN' : 'bn-BD');
const finite = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

export function formatNumber(value, { minimumFractionDigits = 0, maximumFractionDigits = 3 } = {}) {
  return finite(value).toLocaleString(locale(), { minimumFractionDigits, maximumFractionDigits });
}

/** ৳ amount, two decimals at most; `decimals` fixes the number of decimals (printed documents). */
export function formatMoney(value, { decimals } = {}) {
  const n = finite(value);
  const text = formatNumber(Math.abs(n), {
    minimumFractionDigits: decimals ?? 0,
    maximumFractionDigits: decimals ?? 2,
  });
  return `${n < 0 ? '-' : ''}৳${text}`;
}

/** ASCII digits inside a text, written in the chosen digits (no grouping). */
export function localDigits(text) {
  const value = String(text ?? '');
  return english() ? value : value.replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
}

const pad = (n) => String(n).padStart(2, '0');

/**
 * DD/MM/YYYY. A plain `YYYY-MM-DD` (what the API sends for DATE columns) is never moved between time zones;
 * a timestamp is the date on this device.
 */
export function formatDate(value) {
  if (!value) return '';
  const text = String(value);
  const plain = !(value instanceof Date) && /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (plain) return localDigits(`${plain[3]}/${plain[2]}/${plain[1]}`);
  const date = value instanceof Date ? value : new Date(text);
  if (Number.isNaN(date.getTime())) return text;
  return localDigits(`${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`);
}

/** Hour and minute of a timestamp, on this device. */
export function formatTime(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
}
