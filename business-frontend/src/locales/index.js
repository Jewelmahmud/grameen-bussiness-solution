/**
 * i18n bootstrap for Grameen Business Solution (web).
 *
 * Supported languages: Bangla (bn, default) and English (en).
 *
 * Translation files live in `src/locales/<lang>/<namespace>.json` and are
 * discovered automatically — to add a new namespace just drop a matching
 * `bn/<ns>.json` + `en/<ns>.json` pair in this folder. No registration needed.
 *
 * Usage in components:
 *   const { t } = useTranslation('sales');      // namespace
 *   t('title')                                  // sales:title
 *   t('common:actions.save')                    // shared strings
 *   t('greeting', { name })                     // interpolation: "Hello {{name}}"
 */
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

export const SUPPORTED_LANGUAGES = [
  { code: 'bn', label: 'বাংলা', shortLabel: 'বাং' },
  { code: 'en', label: 'English', shortLabel: 'EN' },
];
export const DEFAULT_LANGUAGE = 'bn';
export const LANGUAGE_STORAGE_KEY = 'preferredLanguage';

// Auto-load every JSON file under ./<lang>/<namespace>.json
const resources = {};
try {
  // Call it outright. Webpack replaces the call at build time; testing for it
  // first (`typeof require.context`) breaks the production build under CI=true.
  const context = require.context('./', true, /^\.\/(bn|en)\/[\w-]+\.json$/);
  context.keys().forEach((key) => {
    const [, lang, ns] = key.match(/^\.\/(bn|en)\/([\w-]+)\.json$/);
    resources[lang] = resources[lang] || {};
    resources[lang][ns] = context(key);
  });
} catch (e) {
  // Jest has no require.context, so the files are listed by hand.
  resources.bn = {
    common: require('./bn/common.json'),
    landing: require('./bn/landing.json'),
    auth: require('./bn/auth.json'),
  };
  resources.en = {
    common: require('./en/common.json'),
    landing: require('./en/landing.json'),
    auth: require('./en/auth.json'),
  };
}

const namespaces = Array.from(
  new Set(Object.values(resources).flatMap((r) => Object.keys(r)))
);

const applyDocumentLanguage = (lng) => {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lng;
  }
};

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    ns: namespaces,
    defaultNS: 'common',
    fallbackNS: 'common',
    supportedLngs: SUPPORTED_LANGUAGES.map((l) => l.code),
    fallbackLng: DEFAULT_LANGUAGE,
    nonExplicitSupportedLngs: true,
    load: 'languageOnly',
    returnNull: false,
    interpolation: { escapeValue: false }, // React already escapes
    detection: {
      order: ['localStorage'],
      lookupLocalStorage: LANGUAGE_STORAGE_KEY,
      caches: ['localStorage'],
    },
    react: { useSuspense: false },
  });

applyDocumentLanguage(i18n.resolvedLanguage || DEFAULT_LANGUAGE);

i18n.on('languageChanged', (lng) => {
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, lng);
  } catch (e) {
    /* storage unavailable */
  }
  applyDocumentLanguage(lng);
  // Backwards compatibility with code that listens for this event
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('preferredLanguageChanged'));
  }
});

export const changeLanguage = (lng) => i18n.changeLanguage(lng);
export const getCurrentLanguage = () =>
  (i18n.resolvedLanguage || i18n.language || DEFAULT_LANGUAGE).slice(0, 2);

export default i18n;
