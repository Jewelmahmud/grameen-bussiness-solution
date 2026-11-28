import React, { useState } from 'react';
import {
  Box,
  Button,
  Container,
  Drawer,
  Grid,
  IconButton,
  Stack,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import {
  Close as CloseIcon,
  DownloadOutlined as DownloadIcon,
  HelpOutline as FaqIcon,
  LightbulbOutlined as ProblemIcon,
  LocalOfferOutlined as PricingIcon,
  Menu as MenuIcon,
  PlayCircleOutline as PlanIcon,
  PointOfSaleOutlined as HardwareIcon,
  WidgetsOutlined as ProductIcon,
} from '@mui/icons-material';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { changeLanguage } from '../../locales';

export const LANDING_RADIUS = '4px';
export const LANDING_COLORS = {
  ink: '#101828',
  body: '#475467',
  muted: '#667085',
  line: '#e4e7ec',
  lineStrong: '#d0d5dd',
  surface: '#f9fafb',
  brand: '#5a67d8',
  brandDark: '#434190',
  brandSoft: '#eef0fb',
  navy: '#0c1424',
  green: '#067647',
  greenSoft: '#ecfdf3',
  red: '#b42318',
};

const R = LANDING_RADIUS;
const C = LANDING_COLORS;

export const LANDING_NAV = [
  { labelKey: 'nav.problem', href: '#problem', Icon: ProblemIcon },
  { labelKey: 'nav.plan', href: '#plan', Icon: PlanIcon },
  { labelKey: 'nav.platform', href: '#platform', Icon: ProductIcon },
  { labelKey: 'nav.pricing', href: '#pricing', Icon: PricingIcon },
  { labelKey: 'nav.hardware', href: '#hardware', Icon: HardwareIcon },
  { labelKey: 'nav.download', to: '/download', Icon: DownloadIcon },
  { labelKey: 'nav.faq', href: '#faq', Icon: FaqIcon },
];

export const PrimaryBtn = ({ children, sx, ...props }) => (
  <Button
    disableElevation
    variant="contained"
    sx={{
      bgcolor: C.brand,
      color: '#fff',
      borderRadius: R,
      textTransform: 'none',
      fontWeight: 600,
      fontSize: '0.9375rem',
      px: 2.5,
      py: 1.1,
      boxShadow: 'none',
      '&:hover': { bgcolor: C.brandDark, boxShadow: 'none' },
      ...sx,
    }}
    {...props}
  >
    {children}
  </Button>
);

export const SecondaryBtn = ({ children, sx, ...props }) => (
  <Button
    variant="outlined"
    sx={{
      borderRadius: R,
      textTransform: 'none',
      fontWeight: 600,
      fontSize: '0.9375rem',
      px: 2.5,
      py: 1.1,
      color: C.ink,
      borderColor: C.lineStrong,
      bgcolor: '#fff',
      '&:hover': { borderColor: C.ink, bgcolor: '#fff' },
      ...sx,
    }}
    {...props}
  >
    {children}
  </Button>
);

export const Logo = ({ light }) => {
  const { t } = useTranslation('landing');
  return (
    <Box
      component={RouterLink}
      to="/"
      sx={{ display: 'flex', alignItems: 'center', gap: 1.25, textDecoration: 'none' }}
    >
      <Box
        sx={{
          width: 32,
          height: 32,
          borderRadius: R,
          bgcolor: C.brand,
          color: '#fff',
          display: 'grid',
          placeItems: 'center',
          fontWeight: 700,
          fontSize: '1rem',
          fontFamily: 'Fira Sans, sans-serif',
        }}
      >
        G
      </Box>
      <Box sx={{ lineHeight: 1 }}>
        <Typography sx={{ fontWeight: 700, fontSize: '1rem', color: light ? '#fff' : C.ink, lineHeight: 1.2 }}>
          {t('brand.name')}
        </Typography>
        <Typography
          sx={{
            fontSize: '0.6875rem',
            color: light ? '#98a2b3' : C.muted,
            fontFamily: 'Fira Sans, sans-serif',
            letterSpacing: '0.02em',
          }}
        >
          {t('brand.subtitle')}
        </Typography>
      </Box>
    </Box>
  );
};

const resolveHref = (href, isLanding) => {
  if (!href || !href.startsWith('#') || href === '#') return href;
  return isLanding ? href : `/${href}`;
};

const LanguagePillSwitch = ({ currentLang, onToggle, ariaLabel }) => (
  <Box
    component="button"
    type="button"
    data-testid="landing-lang-toggle"
    onClick={onToggle}
    aria-label={ariaLabel}
    sx={{
      all: 'unset',
      cursor: 'pointer',
      display: 'inline-flex',
      alignItems: 'center',
      p: '3px',
      borderRadius: '9999px',
      bgcolor: '#fff',
      border: `1px solid ${C.line}`,
      boxShadow: '0 1px 2px rgba(16,24,40,0.04)',
      userSelect: 'none',
      '&:focus-visible': {
        outline: `2px solid ${C.brand}`,
        outlineOffset: 2,
      },
    }}
  >
    {[
      { code: 'bn', label: 'বাং' },
      { code: 'en', label: 'EN' },
    ].map((opt) => {
      const active = currentLang === opt.code;
      return (
        <Box
          key={opt.code}
          component="span"
          sx={{
            px: 1.35,
            py: 0.45,
            borderRadius: '9999px',
            fontSize: '0.75rem',
            fontWeight: active ? 700 : 600,
            lineHeight: 1.2,
            color: active ? '#fff' : C.body,
            bgcolor: active ? C.ink : 'transparent',
            transition: 'background-color 0.18s ease, color 0.18s ease',
          }}
        >
          {opt.label}
        </Box>
      );
    })}
  </Box>
);

export const LandingHeader = () => {
  const { t, i18n } = useTranslation('landing');
  const theme = useTheme();
  // The full menu, language switch and buttons need about 1150px, so the menu
  // folds away first and the sign-in buttons only on narrower screens.
  const foldMenu = useMediaQuery(theme.breakpoints.down('lg'));
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const [drawer, setDrawer] = useState(false);
  const { pathname } = useLocation();
  const isLanding = pathname === '/';

  const currentLang = (i18n.resolvedLanguage || i18n.language || 'bn').slice(0, 2);
  const nextLang = currentLang === 'bn' ? 'en' : 'bn';

  return (
    <>
      <Box
        component="header"
        sx={{
          position: 'sticky',
          top: 0,
          zIndex: 10,
          bgcolor: 'rgba(255,255,255,0.97)',
          borderBottom: `1px solid ${C.line}`,
        }}
      >
        <Container maxWidth="lg">
          <Box sx={{ height: 64, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 3 }}>
            <Stack direction="row" spacing={3} alignItems="center" sx={{ minWidth: 0 }}>
              <Logo />
              {!foldMenu && (
                <Stack direction="row" spacing={1.75} component="nav">
                  {LANDING_NAV.map(({ labelKey, href, to, Icon }) => (
                    <Box
                      key={href || to}
                      component={to ? RouterLink : 'a'}
                      {...(to ? { to } : { href: resolveHref(href, isLanding) })}
                      sx={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 0.5,
                        fontSize: '0.8125rem',
                        whiteSpace: 'nowrap',
                        color: to && pathname === to ? C.ink : C.body,
                        textDecoration: 'none',
                        fontWeight: to && pathname === to ? 600 : 500,
                        '&:hover': { color: C.ink },
                      }}
                    >
                      {Icon && <Icon sx={{ fontSize: 15, color: to && pathname === to ? C.brand : C.muted }} />}
                      {t(labelKey)}
                    </Box>
                  ))}
                </Stack>
              )}
            </Stack>

            <Stack direction="row" spacing={1.25} alignItems="center" sx={{ flexShrink: 0 }}>
              <LanguagePillSwitch
                currentLang={currentLang}
                onToggle={() => changeLanguage(nextLang)}
                ariaLabel={t('nav.langSwitchAria')}
              />
              {!isMobile && (
                <>
                  <Button
                    component={RouterLink}
                    to="/login"
                    sx={{ textTransform: 'none', color: C.ink, fontWeight: 600, fontSize: '0.875rem', borderRadius: R, whiteSpace: 'nowrap' }}
                  >
                    {t('nav.login')}
                  </Button>
                  <PrimaryBtn component={RouterLink} to="/register" sx={{ py: 0.75, px: 1.75, fontSize: '0.875rem', whiteSpace: 'nowrap' }}>
                    {t('nav.register')}
                  </PrimaryBtn>
                </>
              )}
              {foldMenu && (
                <IconButton onClick={() => setDrawer(true)} aria-label={t('nav.menuAria')} sx={{ borderRadius: R }}>
                  <MenuIcon />
                </IconButton>
              )}
            </Stack>
          </Box>
        </Container>
      </Box>

      {/* Mobile drawer */}
      <Drawer anchor="right" open={drawer} onClose={() => setDrawer(false)} PaperProps={{ sx: { width: 280, borderRadius: 0 } }}>
        <Box sx={{ p: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: `1px solid ${C.line}` }}>
          <Logo />
          <IconButton onClick={() => setDrawer(false)} sx={{ borderRadius: R }}>
            <CloseIcon />
          </IconButton>
        </Box>
        <Stack sx={{ p: 2 }} spacing={0.5}>
          {LANDING_NAV.map(({ labelKey, href, to, Icon }) => (
            <Box
              key={href || to}
              component={to ? RouterLink : 'a'}
              {...(to ? { to } : { href: resolveHref(href, isLanding) })}
              onClick={() => setDrawer(false)}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1.25,
                py: 1.25,
                color: C.ink,
                textDecoration: 'none',
                fontWeight: 500,
                borderBottom: `1px solid ${C.line}`,
              }}
            >
              {Icon && <Icon sx={{ fontSize: 19, color: C.brand }} />}
              {t(labelKey)}
            </Box>
          ))}
          <Box sx={{ pt: 2 }}>
            <SecondaryBtn fullWidth component={RouterLink} to="/login" sx={{ mb: 1 }}>
              {t('nav.login')}
            </SecondaryBtn>
            <PrimaryBtn fullWidth component={RouterLink} to="/register">
              {t('nav.register')}
            </PrimaryBtn>
          </Box>
        </Stack>
      </Drawer>
    </>
  );
};

export const LandingFooter = () => {
  const { t, i18n } = useTranslation('landing');
  const { pathname } = useLocation();
  const isLanding = pathname === '/';
  const currentLang = (i18n.resolvedLanguage || i18n.language || 'bn').slice(0, 2);
  const year = new Date().getFullYear().toLocaleString(currentLang === 'bn' ? 'bn-BD' : 'en-US', { useGrouping: false });

  return (
    <Box component="footer" sx={{ bgcolor: C.navy, borderTop: '1px solid #1d2939', pt: 7, pb: 4 }}>
      <Container maxWidth="lg">
        <Grid container spacing={4} sx={{ mb: 6 }}>
          <Grid item xs={12} md={4}>
            <Logo light />
            <Typography sx={{ mt: 2, fontSize: '0.875rem', color: '#98a2b3', lineHeight: 1.7, maxWidth: 300 }}>
              {t('brand.tagline')}
            </Typography>
          </Grid>
          {[
            {
              h: t('footer.product'),
              l: [
                [t('footer.webDashboard'), '#platform'],
                [t('footer.posHardware'), '#hardware'],
                [t('footer.desktopPosDownload'), '/download'],
                [t('footer.mobileAppDownload'), '/download'],
                [t('footer.pricing'), '#pricing'],
              ],
            },
            {
              h: t('footer.industries'),
              l: [
                [t('footer.grocery'), '#industries'],
                [t('footer.pharmacy'), '#industries'],
                [t('footer.electronics'), '#industries'],
                [t('footer.wholesale'), '#industries'],
              ],
            },
            {
              h: t('footer.company'),
              l: [
                [t('footer.grameenbazaar'), 'https://grameenbazaar.com'],
                [t('footer.contact'), '#faq'],
                [t('footer.privacy'), '#'],
                [t('footer.terms'), '#'],
              ],
            },
          ].map((col) => (
            <Grid item xs={6} sm={4} md={2.66} key={col.h}>
              <Typography sx={{ fontSize: '0.875rem', fontWeight: 600, color: '#fff', mb: 2 }}>{col.h}</Typography>
              <Stack spacing={1.25}>
                {col.l.map(([label, h]) => (
                  <Box
                    key={label}
                    component={h.startsWith('/') ? RouterLink : 'a'}
                    {...(h.startsWith('/') ? { to: h } : { href: resolveHref(h, isLanding) })}
                    sx={{ fontSize: '0.875rem', color: '#98a2b3', textDecoration: 'none', '&:hover': { color: '#fff' } }}
                  >
                    {label}
                  </Box>
                ))}
              </Stack>
            </Grid>
          ))}
        </Grid>
        <Box sx={{ borderTop: '1px solid #1d2939', pt: 3, display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, justifyContent: 'space-between', gap: 1 }}>
          <Typography sx={{ fontSize: '0.8125rem', color: '#667085' }}>
            {t('brand.copyright', { year })}
          </Typography>
          <Typography sx={{ fontSize: '0.8125rem', color: '#667085' }}>{t('brand.location')}</Typography>
        </Box>
      </Container>
    </Box>
  );
};
