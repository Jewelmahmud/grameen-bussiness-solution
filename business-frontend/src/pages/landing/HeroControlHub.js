import React, { useEffect, useState } from 'react';
import { Box, ButtonBase, Typography } from '@mui/material';
import {
  AccountTreeOutlined as BranchIcon,
  ArrowForward as ArrowIcon,
  LocalMallOutlined as BazaarIcon,
  ShoppingCartOutlined as EcommerceIcon,
  StorefrontOutlined as ShopIcon,
  WarehouseOutlined as WarehouseIcon,
} from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { LANDING_COLORS as C } from './LandingChrome';

export const ROTATE_MS = 3500;

const HUB_HEIGHT = 440;
const CARD_HEIGHT = 104;
const CARD_WIDTH = 30; // % of the hub
const PHONE_WIDTH = 30; // % of the hub
const PHONE_LEFT = (100 - PHONE_WIDTH) / 2;

/*
 * Premises sit on the left of the app and online channels on the right, in a
 * zig-zag so that five cards balance around one phone. Order matches the
 * `heroHub.channels` list in the landing translations.
 */
const SLOTS = [
  { key: 'shop', Icon: ShopIcon, color: '#067647', soft: '#ecfdf3', side: 'left', top: 20 },
  { key: 'warehouse', Icon: WarehouseIcon, color: '#b54708', soft: '#fffaeb', side: 'left', top: 170 },
  { key: 'branch', Icon: BranchIcon, color: '#434190', soft: '#eef0fb', side: 'left', top: 320 },
  { key: 'ecommerce', Icon: EcommerceIcon, color: '#175cd3', soft: '#eff8ff', side: 'right', top: 95 },
  { key: 'bazaar', Icon: BazaarIcon, color: '#c11574', soft: '#fdf2fa', side: 'right', top: 245 },
];

/** Path from the phone's edge out to a card, in a 100 x HUB_HEIGHT box. */
const linkPath = ({ side, top }) => {
  const end = top + CARD_HEIGHT / 2;
  const start = HUB_HEIGHT / 2 + (end - HUB_HEIGHT / 2) * 0.55;
  const from = side === 'left' ? PHONE_LEFT : 100 - PHONE_LEFT;
  const to = side === 'left' ? CARD_WIDTH : 100 - CARD_WIDTH;
  const mid = (from + to) / 2;
  return `M${from} ${start} C${mid} ${start} ${mid} ${end} ${to} ${end}`;
};

const prefersReducedMotion = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const ChannelCard = ({ slot, channel, active, onSelect }) => {
  const { Icon, color, soft, side, top } = slot;
  return (
    <ButtonBase
      aria-pressed={active}
      onClick={onSelect}
      focusRipple
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        justifyContent: 'center',
        textAlign: 'left',
        fontFamily: 'inherit',
        p: 1.25,
        bgcolor: '#fff',
        borderRadius: '10px',
        border: '1px solid',
        borderColor: active ? color : C.line,
        boxShadow: active
          ? `0 0 0 3px ${soft}, 0 14px 28px -12px rgba(16,24,40,0.28)`
          : '0 1px 2px rgba(16,24,40,0.05)',
        transform: { md: active ? 'translateY(-3px)' : 'none' },
        transition: 'border-color .25s, box-shadow .25s, transform .25s',
        '&:hover, &.Mui-focusVisible': { borderColor: color },
        position: { md: 'absolute' },
        top: { md: top },
        [side]: { md: 0 },
        width: { md: `${CARD_WIDTH}%` },
        minHeight: { md: CARD_HEIGHT },
        // The fifth card takes the whole row of the two-column phone layout.
        gridColumn: { xs: slot.key === 'bazaar' ? '1 / -1' : 'auto', md: 'auto' },
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mb: 0.5 }}>
        <Box sx={{ width: 28, height: 28, borderRadius: '8px', bgcolor: soft, color, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
          <Icon sx={{ fontSize: 18 }} />
        </Box>
        <Typography component="span" sx={{ fontSize: '0.8125rem', fontWeight: 700, color: C.ink, lineHeight: 1.25 }}>
          {channel.name}
        </Typography>
      </Box>
      <Typography component="span" sx={{ fontSize: '0.6875rem', color: C.body, lineHeight: 1.45 }}>
        {channel.tagline}
      </Typography>
      <Typography component="span" sx={{ mt: 0.5, fontSize: '0.6875rem', fontWeight: 700, color }}>
        {channel.metric}
      </Typography>
    </ButtonBase>
  );
};

const AppPhone = ({ labels, channel, active }) => {
  const { Icon, color, soft } = SLOTS[active];
  return (
    <Box
      sx={{
        position: { md: 'absolute' },
        top: { md: 8 },
        left: { md: `${PHONE_LEFT}%` },
        width: { xs: '100%', md: `${PHONE_WIDTH}%` },
        maxWidth: { xs: 260, md: 'none' },
        height: { md: HUB_HEIGHT - 16 },
        mx: { xs: 'auto', md: 0 },
        mb: { xs: 2, md: 0 },
        p: '7px',
        bgcolor: C.ink,
        borderRadius: '28px',
        boxShadow: '0 28px 50px -22px rgba(67,65,144,0.55)',
      }}
    >
      <Box
        data-testid="hub-app-screen"
        sx={{ height: '100%', bgcolor: '#fff', borderRadius: '22px', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}
      >
        <Box sx={{ background: `linear-gradient(150deg, ${C.brand}, ${C.brandDark})`, color: '#fff', px: 1.5, pt: 1.25, pb: 1.5 }}>
          <Box sx={{ width: 44, height: 4, borderRadius: 2, bgcolor: 'rgba(255,255,255,0.35)', mx: 'auto', mb: 1 }} />
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6, mb: 1 }}>
            <Box sx={{ width: 18, height: 18, borderRadius: '5px', bgcolor: '#fff', color: C.brandDark, display: 'grid', placeItems: 'center', fontSize: '0.625rem', fontWeight: 800 }}>
              G
            </Box>
            <Typography component="span" sx={{ fontSize: '0.625rem', fontWeight: 600, lineHeight: 1.3 }}>
              {labels.appName}
            </Typography>
          </Box>
          <Typography sx={{ fontSize: '0.625rem', opacity: 0.8 }}>{labels.todayLabel}</Typography>
          <Typography sx={{ fontSize: '1.5rem', fontWeight: 700, lineHeight: 1.3 }}>{labels.todayValue}</Typography>
        </Box>

        {/* Remounted per channel so each one fades in. */}
        <Box
          key={channel.name}
          sx={{
            flex: 1,
            p: 1.25,
            display: 'flex',
            flexDirection: 'column',
            animation: 'hubIn .45s ease both',
            '@keyframes hubIn': { from: { opacity: 0, transform: 'translateY(8px)' }, to: { opacity: 1, transform: 'none' } },
            '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mb: 1 }}>
            <Box sx={{ width: 26, height: 26, borderRadius: '8px', bgcolor: soft, color, display: 'grid', placeItems: 'center' }}>
              <Icon sx={{ fontSize: 16 }} />
            </Box>
            <Typography data-testid="hub-active-name" sx={{ fontSize: '0.75rem', fontWeight: 700, color: C.ink, lineHeight: 1.25 }}>
              {channel.name}
            </Typography>
          </Box>
          {channel.stats.map((s) => (
            <Box key={s.l} sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 0.5, py: 0.85, borderTop: `1px solid ${C.line}` }}>
              <Typography component="span" sx={{ fontSize: '0.6875rem', color: C.body, lineHeight: 1.35 }}>{s.l}</Typography>
              <Typography component="span" sx={{ fontSize: '0.75rem', fontWeight: 700, color: C.ink, whiteSpace: 'nowrap' }}>{s.v}</Typography>
            </Box>
          ))}
          {/* Part of the picture, not a control: the visitor is not signed in. */}
          <Box sx={{ mt: 'auto', pt: 1 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5, bgcolor: color, color: '#fff', borderRadius: '8px', py: 0.9, px: 0.5, fontSize: '0.6875rem', fontWeight: 600, textAlign: 'center' }}>
              {channel.action}
              <ArrowIcon sx={{ fontSize: 13 }} />
            </Box>
          </Box>
        </Box>

        <Box aria-hidden="true" sx={{ display: 'flex', justifyContent: 'space-around', borderTop: `1px solid ${C.line}`, py: 0.75 }}>
          {SLOTS.map((slot, i) => (
            <Box
              key={slot.key}
              sx={{ width: 26, height: 22, borderRadius: '6px', display: 'grid', placeItems: 'center', color: i === active ? slot.color : '#98a2b3', bgcolor: i === active ? slot.soft : 'transparent' }}
            >
              <slot.Icon sx={{ fontSize: 15 }} />
            </Box>
          ))}
        </Box>
      </Box>
    </Box>
  );
};

/**
 * One app in the middle, the five parts of a business around it. It tours them
 * by itself until the visitor picks one.
 */
const HeroControlHub = () => {
  const { t } = useTranslation('landing');
  const labels = t('heroHub', { returnObjects: true });
  const channels = Array.isArray(labels.channels) ? labels.channels : [];
  const [active, setActive] = useState(0);
  const [pointing, setPointing] = useState(false);
  const [focused, setFocused] = useState(false);
  const [chosen, setChosen] = useState(false);
  const touring = !pointing && !focused && !chosen;

  useEffect(() => {
    if (!touring || prefersReducedMotion()) return undefined;
    const timer = setInterval(() => setActive((i) => (i + 1) % SLOTS.length), ROTATE_MS);
    return () => clearInterval(timer);
  }, [touring]);

  if (!channels.length) return null;

  const select = (i) => {
    setActive(i);
    setChosen(true);
  };

  return (
    <Box
      data-testid="hero-control-hub"
      role="group"
      aria-label={labels.ariaLabel}
      onMouseEnter={() => setPointing(true)}
      onMouseLeave={() => setPointing(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      sx={{ width: '100%', maxWidth: 660, mx: 'auto' }}
    >
      <Box sx={{ position: 'relative', height: { md: HUB_HEIGHT } }}>
        <Box
          component="svg"
          aria-hidden="true"
          viewBox={`0 0 100 ${HUB_HEIGHT}`}
          preserveAspectRatio="none"
          sx={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            display: { xs: 'none', md: 'block' },
            '& path': { fill: 'none', vectorEffect: 'non-scaling-stroke', strokeLinecap: 'round' },
            '& .hub-flow': { strokeDasharray: '2 7', animation: 'hubFlow 1s linear infinite' },
            '@keyframes hubFlow': { from: { strokeDashoffset: 18 }, to: { strokeDashoffset: 0 } },
            '@media (prefers-reduced-motion: reduce)': { '& .hub-flow': { animation: 'none' } },
          }}
        >
          {SLOTS.map((slot, i) => (
            <g key={slot.key}>
              <path d={linkPath(slot)} stroke={i === active ? slot.color : '#c9d0e8'} strokeWidth={i === active ? 2 : 1.5} strokeOpacity={i === active ? 0.35 : 1} />
              <path className="hub-flow" d={linkPath(slot)} stroke={i === active ? slot.color : '#8b96d8'} strokeWidth={i === active ? 3.5 : 2} />
            </g>
          ))}
        </Box>

        <AppPhone labels={labels} channel={channels[active]} active={active} />

        <Box sx={{ display: { xs: 'grid', md: 'contents' }, gridTemplateColumns: '1fr 1fr', gap: 1.25 }}>
          {SLOTS.map((slot, i) => (
            <ChannelCard key={slot.key} slot={slot} channel={channels[i]} active={i === active} onSelect={() => select(i)} />
          ))}
        </Box>
      </Box>
      <Typography sx={{ mt: 0.75, fontSize: '0.6875rem', color: C.muted, textAlign: 'center' }}>
        {labels.sample}
      </Typography>
    </Box>
  );
};

export default HeroControlHub;
