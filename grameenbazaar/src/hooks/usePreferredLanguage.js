import { useEffect, useState } from 'react';
import { convertEnglishToBengali } from '../utils/priceUtils';

function readLang() {
  if (typeof window === 'undefined') return 'bn';
  try {
    return localStorage.getItem('preferredLanguage') === 'en' ? 'en' : 'bn';
  } catch (_) {
    return 'bn';
  }
}

/** Reactive storefront language ('bn' | 'en'), synced with Header's language switcher. */
export function usePreferredLanguage() {
  const [lang, setLang] = useState(readLang);

  useEffect(() => {
    const sync = () => setLang(readLang());
    const onStorage = (e) => {
      if (!e || e.key === 'preferredLanguage') sync();
    };
    window.addEventListener('preferredLanguageChanged', sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('preferredLanguageChanged', sync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return lang;
}

export function formatDigits(value, lang = 'bn') {
  const str = String(value ?? '');
  return lang === 'en' ? str : convertEnglishToBengali(str);
}

export function formatTakaLang(amount, lang = 'bn') {
  const rounded = Math.round(Number(amount) || 0);
  return `৳${formatDigits(rounded, lang)}`;
}
