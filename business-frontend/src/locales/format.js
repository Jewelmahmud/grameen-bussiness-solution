/**
 * Locale-aware formatting helpers.
 *
 * Bangla UI shows Bangla digits (০১২৩…) and English UI shows Latin digits.
 * Always use these helpers instead of hard-coding `toLocaleString('bn-BD')`
 * so numbers follow the user's selected language.
 *
 *   import { formatNumber, formatCurrency, formatDate } from '../../locales/format';
 *   formatCurrency(1250)        // bn: "৳১,২৫০"   en: "৳1,250"
 *   formatDate(new Date())      // bn: "২৯ অক্টো, ২০২৬"   en: "29 Oct 2026"
 *
 * Inside components prefer the `useFormat()` hook so output re-renders when
 * the language changes.
 */
import { useTranslation } from 'react-i18next';
import i18n from './index';

const LOCALE_MAP = { bn: 'bn-BD', en: 'en-GB' };

export const getLocale = (lng) => {
  const code = (lng || i18n.resolvedLanguage || i18n.language || 'bn').slice(0, 2);
  return LOCALE_MAP[code] || LOCALE_MAP.bn;
};

export const formatNumber = (value, options = {}, lng) => {
  const n = Number(value);
  if (value === null || value === undefined || Number.isNaN(n)) return '';
  return n.toLocaleString(getLocale(lng), { maximumFractionDigits: 2, ...options });
};

export const formatCurrency = (value, options = {}, lng) => {
  const formatted = formatNumber(value, { minimumFractionDigits: 0, maximumFractionDigits: 2, ...options }, lng);
  return formatted === '' ? '' : `৳${formatted}`;
};

export const formatPercent = (value, options = {}, lng) => {
  const formatted = formatNumber(value, { maximumFractionDigits: 1, ...options }, lng);
  return formatted === '' ? '' : `${formatted}%`;
};

export const formatDate = (value, options = { day: 'numeric', month: 'short', year: 'numeric' }, lng) => {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(getLocale(lng), options);
};

export const formatDateTime = (value, lng) =>
  formatDate(value, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }, lng);

export const formatTime = (value, lng) => {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(getLocale(lng), { hour: '2-digit', minute: '2-digit' });
};

/** React hook — returns formatters bound to the current language. */
export const useFormat = () => {
  const { i18n: inst } = useTranslation();
  const lng = (inst.resolvedLanguage || inst.language || 'bn').slice(0, 2);
  return {
    lng,
    locale: getLocale(lng),
    formatNumber: (v, o) => formatNumber(v, o, lng),
    formatCurrency: (v, o) => formatCurrency(v, o, lng),
    formatPercent: (v, o) => formatPercent(v, o, lng),
    formatDate: (v, o) => formatDate(v, o, lng),
    formatDateTime: (v) => formatDateTime(v, lng),
    formatTime: (v) => formatTime(v, lng),
  };
};
