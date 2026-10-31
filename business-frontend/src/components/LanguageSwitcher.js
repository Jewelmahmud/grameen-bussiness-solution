import React from 'react';
import { Box } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { SUPPORTED_LANGUAGES } from '../locales';

/**
 * Compact segmented language switcher: [ বাং | EN ]
 *
 * Props:
 *  - variant: 'light' (default, for white backgrounds) | 'dark' (for dark backgrounds)
 *  - size: 'small' | 'medium'
 */
const LanguageSwitcher = ({ variant = 'light', size = 'small', sx }) => {
  const { i18n, t } = useTranslation('common');
  const current = (i18n.resolvedLanguage || i18n.language || 'bn').slice(0, 2);
  const dark = variant === 'dark';

  return (
    <Box
      role="group"
      aria-label={t('language.switchTo')}
      sx={{
        display: 'inline-flex',
        border: `1px solid ${dark ? '#344054' : '#d0d5dd'}`,
        borderRadius: '4px',
        p: '2px',
        bgcolor: dark ? 'transparent' : '#fff',
        flexShrink: 0,
        ...sx,
      }}
    >
      {SUPPORTED_LANGUAGES.map((lang) => {
        const active = current === lang.code;
        return (
          <Box
            key={lang.code}
            component="button"
            type="button"
            lang={lang.code}
            aria-pressed={active}
            title={lang.label}
            onClick={() => !active && i18n.changeLanguage(lang.code)}
            sx={{
              all: 'unset',
              cursor: active ? 'default' : 'pointer',
              px: size === 'small' ? 1 : 1.5,
              py: size === 'small' ? 0.25 : 0.5,
              borderRadius: '3px',
              fontSize: size === 'small' ? '0.75rem' : '0.8125rem',
              fontWeight: 600,
              lineHeight: 1.6,
              fontFamily: lang.code === 'en' ? 'Fira Sans, sans-serif' : 'inherit',
              color: active ? '#fff' : dark ? '#d0d5dd' : '#475467',
              bgcolor: active ? (dark ? '#5a67d8' : '#101828') : 'transparent',
              transition: 'background-color .15s, color .15s',
              '&:hover': active ? {} : { color: dark ? '#fff' : '#101828' },
              '&:focus-visible': { outline: '2px solid #5a67d8', outlineOffset: 1 },
            }}
          >
            {lang.shortLabel}
          </Box>
        );
      })}
    </Box>
  );
};

export default LanguageSwitcher;
