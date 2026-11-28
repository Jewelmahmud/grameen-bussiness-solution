import React from 'react';
import { Box, Typography, TextField, Button, Divider } from '@mui/material';
import { styled } from '@mui/material/styles';
import {
  Inventory2Outlined as InventoryIcon,
  ReceiptLongOutlined as ReceiptIcon,
  InsightsOutlined as InsightsIcon,
  WifiOff as WifiOffIcon,
  LockOutlined as LockIcon,
} from '@mui/icons-material';
import { Link as RouterLink } from 'react-router-dom';

/* ------------------------------------------------------------------ */
/* Design tokens (kept in sync with the landing page)                   */
/* ------------------------------------------------------------------ */
export const C = {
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
};

const FONT = '"SolaimanLipi", "Fira Sans", sans-serif';

const FEATURES = [
  { icon: InventoryIcon, title: 'স্টক ও পণ্য ব্যবস্থাপনা', text: 'প্রতিটি পণ্যের মজুদ, দাম ও ভ্যারিয়েশন এক জায়গায়।' },
  { icon: ReceiptIcon, title: 'বিক্রয়, ক্রয় ও বাকির হিসাব', text: 'POS থেকে রসিদ, সাপ্লায়ার পেমেন্ট ও হালখাতা।' },
  { icon: InsightsIcon, title: 'রিয়েল-টাইম রিপোর্ট', text: 'লাভ-ক্ষতি, বিক্রয় প্রবণতা ও দৈনিক সারসংক্ষেপ।' },
  { icon: WifiOffIcon, title: 'ইন্টারনেট ছাড়াও চলে', text: 'অফলাইনে বিক্রি করুন, সংযোগ পেলে স্বয়ংক্রিয় সিঙ্ক।' },
];

/* ------------------------------------------------------------------ */
/* Shared form primitives                                               */
/* ------------------------------------------------------------------ */
export const AuthTextField = styled(TextField)({
  '& .MuiInputLabel-root': {
    fontFamily: FONT,
    color: C.muted,
    '&.Mui-focused': { color: C.brand },
  },
  '& .MuiOutlinedInput-root': {
    fontFamily: FONT,
    borderRadius: 8,
    backgroundColor: '#fff',
    transition: 'box-shadow 0.15s ease, border-color 0.15s ease',
    '& .MuiOutlinedInput-notchedOutline': { borderColor: C.lineStrong },
    '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: '#98a2b3' },
    '&.Mui-focused': {
      boxShadow: `0 0 0 4px ${C.brandSoft}`,
      '& .MuiOutlinedInput-notchedOutline': { borderColor: C.brand, borderWidth: 1 },
    },
    '&.Mui-error.Mui-focused': { boxShadow: '0 0 0 4px #fee4e2' },
  },
  '& .MuiInputAdornment-root .MuiSvgIcon-root': { color: '#98a2b3', fontSize: 20 },
});

export const PrimaryButton = styled(Button)({
  width: '100%',
  height: 48,
  borderRadius: 8,
  textTransform: 'none',
  fontFamily: FONT,
  fontWeight: 600,
  fontSize: '1rem',
  backgroundColor: C.brand,
  boxShadow: '0 1px 2px rgba(16, 24, 40, 0.05)',
  '&:hover': { backgroundColor: C.brandDark, boxShadow: '0 4px 12px rgba(90, 103, 216, 0.25)' },
  '&.Mui-disabled': { backgroundColor: C.brand, color: '#fff', opacity: 0.7 },
});

const GOOGLE_ICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath fill='%234285F4' d='M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z'/%3E%3Cpath fill='%2334A853' d='M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z'/%3E%3Cpath fill='%23FBBC05' d='M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z'/%3E%3Cpath fill='%23EA4335' d='M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z'/%3E%3C/svg%3E";

export const GoogleButton = ({ children, ...props }) => (
  <Button
    variant="outlined"
    fullWidth
    startIcon={<Box component="img" src={GOOGLE_ICON} alt="" sx={{ width: 18, height: 18 }} />}
    sx={{
      height: 46,
      borderRadius: '8px',
      textTransform: 'none',
      fontFamily: FONT,
      fontWeight: 600,
      color: '#344054',
      borderColor: C.lineStrong,
      bgcolor: '#fff',
      boxShadow: '0 1px 2px rgba(16, 24, 40, 0.05)',
      '&:hover': { bgcolor: C.surface, borderColor: C.lineStrong },
    }}
    {...props}
  >
    {children}
  </Button>
);

export const OrDivider = ({ children }) => (
  <Divider sx={{ my: 3, color: C.muted, '&::before, &::after': { borderColor: C.line } }}>
    <Typography sx={{ fontFamily: FONT, fontSize: '0.8125rem', color: C.muted, px: 1 }}>{children}</Typography>
  </Divider>
);

export const authLinkSx = {
  color: C.brand,
  fontWeight: 600,
  textDecoration: 'none',
  '&:hover': { color: C.brandDark, textDecoration: 'underline' },
};

/* ------------------------------------------------------------------ */
/* Layout                                                               */
/* ------------------------------------------------------------------ */
const Logo = ({ light }) => (
  <Box component={RouterLink} to="/" sx={{ display: 'inline-flex', alignItems: 'center', gap: 1.25, textDecoration: 'none' }}>
    <Box
      sx={{
        width: 36,
        height: 36,
        borderRadius: '8px',
        bgcolor: C.brand,
        color: '#fff',
        display: 'grid',
        placeItems: 'center',
        fontWeight: 700,
        fontSize: '1.05rem',
        fontFamily: 'Fira Sans, sans-serif',
        boxShadow: light ? '0 0 0 1px rgba(255,255,255,0.12)' : 'none',
      }}
    >
      G
    </Box>
    <Box>
      <Typography sx={{ fontFamily: FONT, fontWeight: 700, fontSize: '1.05rem', color: light ? '#fff' : C.ink, lineHeight: 1.2 }}>
        গ্রামীণ বিজনেস
      </Typography>
      <Typography
        sx={{
          fontSize: '0.6875rem',
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          color: light ? 'rgba(255,255,255,0.55)' : C.muted,
          fontFamily: 'Fira Sans, sans-serif',
          lineHeight: 1.2,
        }}
      >
        Business Solution
      </Typography>
    </Box>
  </Box>
);

const BrandPanel = ({ headline, subline }) => (
  <Box
    sx={{
      display: { xs: 'none', md: 'flex' },
      flexDirection: 'column',
      justifyContent: 'space-between',
      width: { md: '44%', lg: '46%' },
      maxWidth: 680,
      minHeight: '100vh',
      position: 'sticky',
      top: 0,
      p: { md: 5, lg: 7 },
      bgcolor: C.navy,
      color: '#fff',
      overflow: 'hidden',
      // Fine grid + soft brand glow
      backgroundImage: [
        'radial-gradient(ellipse 80% 60% at 100% 0%, rgba(90,103,216,0.35) 0%, rgba(90,103,216,0) 60%)',
        'radial-gradient(ellipse 60% 50% at 0% 100%, rgba(90,103,216,0.18) 0%, rgba(90,103,216,0) 60%)',
        'linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px)',
        'linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px)',
      ].join(','),
      backgroundSize: 'auto, auto, 40px 40px, 40px 40px',
    }}
  >
    <Logo light />

    <Box sx={{ my: 6, maxWidth: 480 }}>
      <Typography
        component="h2"
        sx={{
          fontFamily: FONT,
          fontWeight: 700,
          fontSize: { md: '2rem', lg: '2.5rem' },
          lineHeight: 1.25,
          letterSpacing: '-0.01em',
          mb: 2,
        }}
      >
        {headline}
      </Typography>
      <Typography sx={{ fontFamily: FONT, color: 'rgba(255,255,255,0.7)', fontSize: '1.0625rem', lineHeight: 1.7, mb: 5 }}>
        {subline}
      </Typography>

      <Box sx={{ display: 'grid', gap: 2.5 }}>
        {FEATURES.map(({ icon: Icon, title, text }) => (
          <Box key={title} sx={{ display: 'flex', gap: 2, alignItems: 'flex-start' }}>
            <Box
              sx={{
                flexShrink: 0,
                width: 40,
                height: 40,
                borderRadius: '8px',
                display: 'grid',
                placeItems: 'center',
                bgcolor: 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.1)',
                color: '#a4b0ff',
              }}
            >
              <Icon sx={{ fontSize: 20 }} />
            </Box>
            <Box>
              <Typography sx={{ fontFamily: FONT, fontWeight: 600, fontSize: '0.975rem', lineHeight: 1.4 }}>{title}</Typography>
              <Typography sx={{ fontFamily: FONT, color: 'rgba(255,255,255,0.6)', fontSize: '0.875rem', lineHeight: 1.6 }}>
                {text}
              </Typography>
            </Box>
          </Box>
        ))}
      </Box>
    </Box>

    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 2,
        pt: 3,
        borderTop: '1px solid rgba(255,255,255,0.1)',
        color: 'rgba(255,255,255,0.5)',
        fontSize: '0.8125rem',
        fontFamily: FONT,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <LockIcon sx={{ fontSize: 16 }} />
        <span>এনক্রিপ্টেড ও নিরাপদ সংযোগ</span>
      </Box>
      <span>© {new Date().getFullYear()} গ্রামীণ ইনোভেশন ল্যাব</span>
    </Box>
  </Box>
);

/**
 * Split-screen shell shared by the login and registration pages:
 * a dark brand panel on the left (hidden on mobile) and the form on the right.
 */
const AuthLayout = ({ title, subtitle, headline, subline, children, footer }) => (
  <Box
    sx={{
      minHeight: '100vh',
      display: 'flex',
      bgcolor: '#fff',
      fontFamily: FONT,
      '& .MuiTypography-root, & .MuiInputBase-root, & .MuiFormLabel-root, & .MuiButton-root, & .MuiAlert-message': {
        fontFamily: FONT,
      },
    }}
  >
    <BrandPanel headline={headline} subline={subline} />

    <Box
      component="main"
      sx={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        minHeight: '100vh',
        px: { xs: 2.5, sm: 4 },
        py: { xs: 3, sm: 4 },
      }}
    >
      <Box sx={{ display: { xs: 'block', md: 'none' }, mb: 4 }}>
        <Logo />
      </Box>

      <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Box sx={{ width: '100%', maxWidth: 420, py: { md: 4 } }}>
          <Typography
            component="h1"
            sx={{ fontFamily: FONT, fontWeight: 700, fontSize: { xs: '1.625rem', sm: '1.875rem' }, color: C.ink, lineHeight: 1.3, mb: 1 }}
          >
            {title}
          </Typography>
          {subtitle && (
            <Typography sx={{ fontFamily: FONT, color: C.body, fontSize: '0.975rem', mb: 4 }}>{subtitle}</Typography>
          )}
          {children}
        </Box>
      </Box>

      {footer && (
        <Box sx={{ textAlign: 'center', pt: 3, fontFamily: FONT, fontSize: '0.8125rem', color: C.muted }}>{footer}</Box>
      )}
    </Box>
  </Box>
);

export default AuthLayout;
