import React, { useState, useEffect, useRef } from 'react';
import {
  Box,
  Container,
  Typography,
  Button,
  Grid,
  Stack,
  Drawer,
  IconButton,
  Collapse,
  Chip,
  useTheme,
  useMediaQuery,
} from '@mui/material';
import {
  Check as CheckIcon,
  Add as AddIcon,
  Remove as RemoveIcon,
  Menu as MenuIcon,
  Close as CloseIcon,
  ArrowForward as ArrowForwardIcon,
  WifiOff as WifiOffIcon,
} from '@mui/icons-material';
import { useNavigate, Link as RouterLink } from 'react-router-dom';
import { usePlans } from '../../contexts/PlanContext';
import { planService } from '../../services/planService';
import { FEATURE_LABELS } from '../../config/planFeatures';
import IndustrySelector from '../../industry/IndustrySelector';
import { fetchIndustries } from '../../industry/industryApi';
import { groupsFromCatalog, saveSelectedIndustry } from '../../industry/industryData';
import { animate, stagger, remove } from 'animejs';
import {
  useScrollAnimation,
  AnimatedCounter,
  PulseDot,
  AmbientFloatingShapes,
} from './animations';

/* ------------------------------------------------------------------ */
/* Design tokens                                                        */
/* ------------------------------------------------------------------ */
const R = '4px';
const C = {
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

const toBn = (n) => Number(n).toLocaleString('bn-BD');

/* ------------------------------------------------------------------ */
/* Content                                                              */
/* ------------------------------------------------------------------ */
const NAV = [
  { label: 'সমস্যা ও সমাধান', href: '#problem' },
  { label: 'কীভাবে শুরু করবেন', href: '#plan' },
  { label: 'প্রোডাক্ট', href: '#platform' },
  { label: 'মূল্য', href: '#pricing' },
  { label: 'প্রশ্নোত্তর', href: '#faq' },
];

const INDUSTRIES = [
  {
    key: 'grocery',
    label: 'মুদি ও সুপারশপ',
    title: 'দ্রুত বিলিং, বাকি আর স্টক — এক জায়গায়',
    points: [
      'বারকোড স্ক্যান বা নাম লিখে সেকেন্ডে বিল',
      'কেজি, লিটার, পিস — খোলা ও প্যাকেট দুই ধরনের পণ্য',
      'গ্রাহকভিত্তিক বাকির হিসাব ও SMS তাগাদা',
      'স্টক কমে গেলে আগেই সতর্কবার্তা',
    ],
  },
  {
    key: 'pharmacy',
    label: 'ফার্মেসি',
    title: 'মেয়াদোত্তীর্ণ ওষুধের লোকসান বন্ধ করুন',
    points: [
      'প্রতিটি ব্যাচের মেয়াদ আলাদাভাবে সংরক্ষণ',
      'আগে মেয়াদ শেষ হবে এমন ব্যাচ আগে বিক্রি (FEFO)',
      'জেনেরিক নাম দিয়ে খোঁজা',
      '৩০/৬০/৯০ দিনের মেয়াদ রিপোর্ট',
    ],
  },
  {
    key: 'electronics',
    label: 'ইলেকট্রনিক্স ও মোবাইল',
    title: 'প্রতিটি ইউনিট ট্র্যাক করুন সিরিয়াল ধরে',
    points: [
      'IMEI / সিরিয়াল নম্বর ধরে ক্রয় ও বিক্রয়',
      'ওয়ারেন্টি কার্ড ও মেয়াদ স্বয়ংক্রিয়ভাবে',
      'সার্ভিস ও রিপেয়ার এন্ট্রি',
      'কিস্তি ও আংশিক পরিশোধ',
    ],
  },
  {
    key: 'wholesale',
    label: 'পাইকারি ও ডিস্ট্রিবিউশন',
    title: 'কার্টন থেকে পিস — হিসাব মিলবে নিখুঁতভাবে',
    points: [
      'কার্টন, বস্তা, ডজন — একাধিক ইউনিট রূপান্তর',
      'খুচরা ও পাইকারি আলাদা মূল্যতালিকা',
      'সাপ্লায়ার ও কাস্টমার লেজার',
      'একাধিক গুদামে স্টক ও ট্রান্সফার চালান',
    ],
  },
  {
    key: 'fashion',
    label: 'পোশাক ও ফ্যাশন',
    title: 'সাইজ আর রঙের ঝামেলা ছাড়াই স্টক',
    points: [
      'সাইজ ও রঙভিত্তিক ভ্যারিয়েশন',
      'প্রতিটি ভ্যারিয়েশনের আলাদা বারকোড লেবেল',
      'সিজনাল ডিসকাউন্ট ও অফার',
      'গ্রামীণবাজারে অনলাইনে একই স্টক থেকে বিক্রি',
    ],
  },
];

const FAQS = [
  {
    q: 'ইন্টারনেট না থাকলে কি বিক্রি বন্ধ হয়ে যাবে?',
    a: 'না। ডেস্কটপ ও মোবাইল পিওএস অফলাইনে পুরোপুরি কাজ করে। সব বিক্রি ডিভাইসে জমা থাকে এবং ইন্টারনেট ফিরলে নিজে থেকেই ক্লাউডে সিঙ্ক হয়ে যায়।',
  },
  {
    q: 'কোন প্রিন্টার ও বারকোড স্ক্যানার ব্যবহার করা যাবে?',
    a: 'বাজারে প্রচলিত ৫৮মিমি ও ৮০মিমি থার্মাল প্রিন্টার (USB ও ব্লুটুথ), এবং যেকোনো USB বারকোড স্ক্যানার সাপোর্ট করে। আলাদা ড্রাইভার বা সেটআপ সাধারণত লাগে না।',
  },
  {
    q: 'আমার আগের হিসাব কি এখানে আনা যাবে?',
    a: 'হ্যাঁ। Excel ফাইল থেকে পণ্য, গ্রাহক ও বাকির তালিকা একবারে ইমপোর্ট করা যায়। ব্যবসায়ী ও এন্টারপ্রাইজ প্ল্যানে আমাদের টিম ডেটা স্থানান্তরে সাহায্য করে।',
  },
  {
    q: 'বিল কীভাবে পরিশোধ করব?',
    a: 'বিকাশ, নগদ, রকেট বা ব্যাংক কার্ডে মাসিক বা বাৎসরিক পরিশোধ করতে পারবেন। বাৎসরিক নিলে প্রায় দুই মাসের মূল্য সাশ্রয় হয়।',
  },
  {
    q: 'পরে কি প্ল্যান পরিবর্তন করা যাবে?',
    a: 'যেকোনো সময় আপগ্রেড বা ডাউনগ্রেড করা যায়। আপনার সব ডেটা অক্ষত থাকে; শুধু প্ল্যান অনুযায়ী ফিচার চালু বা বন্ধ হয়।',
  },
  {
    q: 'আমার ব্যবসার তথ্য কি নিরাপদ?',
    a: 'প্রতিটি ব্যবসার ডেটা আলাদাভাবে সংরক্ষিত থাকে, এনক্রিপ্টেড সংযোগে আদান-প্রদান হয় এবং প্রতিদিন স্বয়ংক্রিয় ব্যাকআপ নেওয়া হয়। আপনার অনুমতি ছাড়া কেউ তা দেখতে পারে না।',
  },
];

const PARTNERS = [
  { src: '/images/payment/bkash.svg', alt: 'bKash' },
  { src: '/images/payment/nagad.svg', alt: 'Nagad' },
  { src: '/images/payment/rocket.png', alt: 'Rocket' },
  { src: '/images/payment/upay.png', alt: 'Upay' },
  { src: '/images/partners/sslcommerz.png', alt: 'SSLCommerz' },
  { src: '/images/partners/pathao.svg', alt: 'Pathao' },
  { src: '/images/partners/steadfast.svg', alt: 'Steadfast' },
];

/* ------------------------------------------------------------------ */
/* Small building blocks                                                */
/* ------------------------------------------------------------------ */
const Eyebrow = ({ children, light }) => (
  <Typography
    sx={{
      fontSize: '0.8125rem',
      fontWeight: 600,
      letterSpacing: '0.04em',
      color: light ? '#a4b0ff' : C.brand,
      mb: 1.5,
    }}
  >
    {children}
  </Typography>
);

const SectionTitle = ({ children, light, sx }) => (
  <Typography
    component="h2"
    sx={{
      fontSize: { xs: '1.75rem', md: '2.25rem' },
      fontWeight: 700,
      lineHeight: 1.25,
      letterSpacing: '-0.01em',
      color: light ? '#fff' : C.ink,
      ...sx,
    }}
  >
    {children}
  </Typography>
);

const PrimaryBtn = ({ children, sx, ...props }) => (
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

const SecondaryBtn = ({ children, sx, ...props }) => (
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

const Logo = ({ light }) => (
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
        গ্রামীণ বিজনেস
      </Typography>
      <Typography
        sx={{
          fontSize: '0.6875rem',
          color: light ? '#98a2b3' : C.muted,
          fontFamily: 'Fira Sans, sans-serif',
          letterSpacing: '0.02em',
        }}
      >
        Grameen Business Solution
      </Typography>
    </Box>
  </Box>
);

/* ------------------------------------------------------------------ */
/* Product mockups (rendered UI, animated with Anime.js)                */
/* ------------------------------------------------------------------ */
const DashboardMockup = () => {
  const mockupRef = useRef(null);
  const chartBarsRef = useRef(null);
  const tableRef = useRef(null);

  const rows = [
    { inv: 'INV-2041', name: 'রহিম স্টোর', amt: 4850, status: 'পরিশোধিত' },
    { inv: 'INV-2040', name: 'নগদ বিক্রি', amt: 1260, status: 'পরিশোধিত' },
    { inv: 'INV-2039', name: 'করিম ট্রেডার্স', amt: 12400, status: 'বাকি' },
    { inv: 'INV-2038', name: 'নগদ বিক্রি', amt: 680, status: 'পরিশোধিত' },
    { inv: 'INV-2037', name: 'সালমা ফার্মা', amt: 3320, status: 'আংশিক' },
  ];
  const statusColor = (s) =>
    s === 'পরিশোধিত' ? { c: C.green, b: C.greenSoft } : s === 'বাকি' ? { c: C.red, b: '#fef3f2' } : { c: '#b54708', b: '#fffaeb' };
  const bars = [38, 52, 44, 61, 57, 72, 66];

  useEffect(() => {
    const el = mockupRef.current;
    if (!el) return;

    // Smooth entrance
    animate(el, {
      opacity: [0, 1],
      translateY: [35, 0],
      scale: [0.96, 1],
      duration: 850,
      ease: 'outExpo',
    });

    // Bars growth animation
    if (chartBarsRef.current) {
      const barEls = chartBarsRef.current.querySelectorAll('.mockup-chart-bar');
      barEls.forEach((barEl, i) => {
        const targetHeight = barEl.getAttribute('data-height');
        animate(barEl, {
          height: ['0%', targetHeight],
          duration: 900,
          delay: 450 + i * 60,
          ease: 'outBack',
        });
      });
    }

    // Staggered table rows
    if (tableRef.current) {
      const rowEls = tableRef.current.querySelectorAll('.mockup-row');
      animate(rowEls, {
        opacity: [0, 1],
        translateX: [-12, 0],
        duration: 650,
        delay: stagger(70, { start: 650 }),
        ease: 'outQuad',
      });
    }

    // Subtle gentle float idle loop
    const floatAnim = animate(el, {
      translateY: [-3, 3],
      duration: 4000,
      ease: 'inOutQuad',
      loop: true,
      alternate: true,
      delay: 1100,
    });

    return () => {
      if (floatAnim && floatAnim.pause) floatAnim.pause();
      if (el) remove(el);
    };
  }, []);

  return (
    <Box
      ref={mockupRef}
      sx={{
        border: `1px solid ${C.line}`,
        borderRadius: R,
        bgcolor: '#fff',
        boxShadow: '0 1px 2px rgba(16,24,40,0.04), 0 16px 36px -8px rgba(16,24,40,0.12)',
        overflow: 'hidden',
        willChange: 'transform',
      }}
    >
      {/* window bar */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, px: 1.5, py: 1, borderBottom: `1px solid ${C.line}`, bgcolor: C.surface }}>
        {['#d0d5dd', '#d0d5dd', '#d0d5dd'].map((c, i) => (
          <Box key={i} sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: c }} />
        ))}
        <Box sx={{ ml: 1.5, flex: 1, maxWidth: 260, height: 18, borderRadius: R, bgcolor: '#fff', border: `1px solid ${C.line}`, px: 1, display: 'flex', alignItems: 'center' }}>
          <Typography sx={{ fontSize: '0.625rem', color: C.muted, fontFamily: 'Fira Sans, sans-serif' }}>
            app.grameenbusiness.com/dashboard
          </Typography>
        </Box>
      </Box>

      <Box sx={{ display: 'flex', minHeight: 340 }}>
        {/* sidebar */}
        <Box sx={{ width: 132, borderRight: `1px solid ${C.line}`, p: 1.5, display: { xs: 'none', sm: 'block' } }}>
          {['ড্যাশবোর্ড', 'বিক্রয়', 'ক্রয়', 'পণ্য ও স্টক', 'বাকির খাতা', 'হিসাব', 'রিপোর্ট'].map((m, i) => (
            <Box
              key={m}
              sx={{
                px: 1,
                py: 0.6,
                mb: 0.25,
                borderRadius: R,
                fontSize: '0.6875rem',
                fontWeight: i === 0 ? 600 : 400,
                color: i === 0 ? C.brandDark : C.body,
                bgcolor: i === 0 ? C.brandSoft : 'transparent',
              }}
            >
              {m}
            </Box>
          ))}
        </Box>

        {/* main */}
        <Box sx={{ flex: 1, p: 2, minWidth: 0 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', mb: 1.5 }}>
            <Typography sx={{ fontSize: '0.8125rem', fontWeight: 700, color: C.ink }}>আজকের সারাংশ</Typography>
            <Typography sx={{ fontSize: '0.625rem', color: C.muted }}>মিরপুর শাখা</Typography>
          </Box>

          <Grid container spacing={1} sx={{ mb: 1.5 }}>
            {[
              { l: 'আজকের বিক্রি', v: 24510, d: '+১২%' },
              { l: 'মোট লাভ', v: 5820, d: '+৮%' },
              { l: 'বাকি আদায়', v: 3200, d: '৪ জন' },
            ].map((k) => (
              <Grid item xs={4} key={k.l}>
                <Box sx={{ border: `1px solid ${C.line}`, borderRadius: R, p: 1 }}>
                  <Typography sx={{ fontSize: '0.5625rem', color: C.muted }}>{k.l}</Typography>
                  <Typography sx={{ fontSize: '0.875rem', fontWeight: 700, color: C.ink, lineHeight: 1.4 }}>
                    <AnimatedCounter value={k.v} prefix="৳" duration={1200} />
                  </Typography>
                  <Typography sx={{ fontSize: '0.5625rem', color: C.green, fontWeight: 600 }}>{k.d}</Typography>
                </Box>
              </Grid>
            ))}
          </Grid>

          {/* chart */}
          <Box sx={{ border: `1px solid ${C.line}`, borderRadius: R, p: 1, mb: 1.5 }}>
            <Typography sx={{ fontSize: '0.5625rem', color: C.muted, mb: 0.75 }}>গত ৭ দিনের বিক্রি</Typography>
            <Box ref={chartBarsRef} sx={{ display: 'flex', alignItems: 'flex-end', gap: 0.75, height: 48 }}>
              {bars.map((h, i) => (
                <Box
                  key={i}
                  className="mockup-chart-bar"
                  data-height={`${h}%`}
                  sx={{
                    flex: 1,
                    height: '0%',
                    bgcolor: i === bars.length - 1 ? C.brand : '#c7cdf3',
                    borderRadius: '2px 2px 0 0',
                  }}
                />
              ))}
            </Box>
          </Box>

          {/* table */}
          <Box ref={tableRef} sx={{ border: `1px solid ${C.line}`, borderRadius: R, overflow: 'hidden' }}>
            {rows.map((r, i) => {
              const s = statusColor(r.status);
              return (
                <Box
                  key={r.inv}
                  className="mockup-row"
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: '64px 1fr 64px 58px',
                    alignItems: 'center',
                    px: 1,
                    py: 0.6,
                    borderTop: i ? `1px solid ${C.line}` : 'none',
                    fontSize: '0.625rem',
                    color: C.body,
                  }}
                >
                  <Box sx={{ fontFamily: 'Fira Sans, sans-serif', color: C.muted }}>{r.inv}</Box>
                  <Box sx={{ color: C.ink, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name}</Box>
                  <Box sx={{ textAlign: 'right', fontWeight: 600, color: C.ink }}>৳{toBn(r.amt)}</Box>
                  <Box sx={{ textAlign: 'right' }}>
                    <Box component="span" sx={{ px: 0.6, py: 0.1, borderRadius: '2px', bgcolor: s.b, color: s.c, fontSize: '0.5625rem', fontWeight: 600 }}>
                      {r.status}
                    </Box>
                  </Box>
                </Box>
              );
            })}
          </Box>
        </Box>
      </Box>
    </Box>
  );
};

const LedgerMockup = () => {
  const containerRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const rows = containerRef.current.querySelectorAll('.ledger-row');
    animate(rows, {
      opacity: [0, 1],
      translateX: [-15, 0],
      duration: 650,
      delay: stagger(100, { start: 200 }),
      ease: 'outQuad',
    });
  }, []);

  return (
    <Box
      ref={containerRef}
      sx={{
        border: `1px solid ${C.line}`,
        borderRadius: R,
        bgcolor: '#fff',
        overflow: 'hidden',
        boxShadow: '0 4px 20px -4px rgba(16,24,40,0.08)',
      }}
    >
      <Box sx={{ px: 2, py: 1.5, borderBottom: `1px solid ${C.line}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Box>
          <Typography sx={{ fontSize: '0.875rem', fontWeight: 700, color: C.ink }}>করিম ট্রেডার্স</Typography>
          <Typography sx={{ fontSize: '0.6875rem', color: C.muted, fontFamily: 'Fira Sans, sans-serif' }}>+880 1712-345678</Typography>
        </Box>
        <Box sx={{ textAlign: 'right' }}>
          <Typography sx={{ fontSize: '0.6875rem', color: C.muted }}>মোট বাকি</Typography>
          <Typography sx={{ fontSize: '1rem', fontWeight: 700, color: C.red }}>
            <AnimatedCounter value={18650} prefix="৳" duration={1200} />
          </Typography>
        </Box>
      </Box>
      {[
        { d: '২৮ অক্টো', t: 'বিক্রি — INV-2039', a: '+১২,৪০০', c: C.red },
        { d: '২৫ অক্টো', t: 'বিকাশে পরিশোধ', a: '−৫,০০০', c: C.green },
        { d: '২০ অক্টো', t: 'বিক্রি — INV-1987', a: '+৮,২৫০', c: C.red },
        { d: '১৫ অক্টো', t: 'নগদ পরিশোধ', a: '−৩,০০০', c: C.green },
      ].map((r, i) => (
        <Box key={i} className="ledger-row" sx={{ display: 'grid', gridTemplateColumns: '72px 1fr auto', px: 2, py: 1.1, borderTop: i ? `1px solid ${C.line}` : 'none', fontSize: '0.8125rem' }}>
          <Box sx={{ color: C.muted }}>{r.d}</Box>
          <Box sx={{ color: C.ink }}>{r.t}</Box>
          <Box sx={{ color: r.c, fontWeight: 600 }}>{r.a}</Box>
        </Box>
      ))}
      <Box sx={{ px: 2, py: 1.25, bgcolor: C.surface, borderTop: `1px solid ${C.line}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Typography sx={{ fontSize: '0.75rem', color: C.body }}>পরবর্তী SMS তাগাদা: ১ নভেম্বর</Typography>
        <Box
          sx={{
            fontSize: '0.75rem',
            fontWeight: 600,
            color: C.brand,
            cursor: 'pointer',
            transition: 'transform 0.2s',
            '&:hover': { transform: 'scale(1.04)' },
          }}
        >
          এখনই পাঠান
        </Box>
      </Box>
    </Box>
  );
};

const ReceiptMockup = () => {
  const receiptRef = useRef(null);
  const statusRef = useRef(null);

  useEffect(() => {
    if (receiptRef.current) {
      animate(receiptRef.current, {
        opacity: [0, 1],
        translateY: [-24, 0],
        duration: 850,
        ease: 'outCubic',
      });
    }
    if (statusRef.current) {
      const cards = statusRef.current.querySelectorAll('.pos-status-card');
      animate(cards, {
        opacity: [0, 1],
        translateX: [20, 0],
        duration: 700,
        delay: stagger(140, { start: 250 }),
        ease: 'outQuad',
      });
    }
  }, []);

  return (
    <Box sx={{ display: 'flex', gap: 2, alignItems: 'flex-start', justifyContent: 'center' }}>
      <Box
        ref={receiptRef}
        sx={{
          width: 220,
          bgcolor: '#fff',
          border: `1px solid ${C.line}`,
          borderRadius: R,
          p: 2,
          fontFamily: '"Courier New", monospace',
          fontSize: '0.6875rem',
          color: C.ink,
          boxShadow: '0 4px 18px -4px rgba(16,24,40,0.08)',
        }}
      >
        <Box sx={{ textAlign: 'center', mb: 1 }}>
          <Box sx={{ fontWeight: 700, fontSize: '0.8125rem' }}>রহমান জেনারেল স্টোর</Box>
          <Box sx={{ color: C.muted }}>মিরপুর-১০, ঢাকা</Box>
        </Box>
        <Box sx={{ borderTop: '1px dashed #98a2b3', my: 1 }} />
        {[
          ['চাল (মিনিকেট) ৫কেজি', '৳৩৮০'],
          ['সয়াবিন তেল ১লি', '৳১৭৫'],
          ['মসুর ডাল ১কেজি', '৳১৩৫'],
          ['ডিটারজেন্ট ৫০০গ্রা', '৳৯০'],
        ].map(([a, b]) => (
          <Box key={a} sx={{ display: 'flex', justifyContent: 'space-between', py: 0.25 }}>
            <span>{a}</span>
            <span>{b}</span>
          </Box>
        ))}
        <Box sx={{ borderTop: '1px dashed #98a2b3', my: 1 }} />
        <Box sx={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
          <span>মোট</span>
          <span>৳৭৮০</span>
        </Box>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', color: C.muted }}>
          <span>বিকাশ</span>
          <span>৳৭৮০</span>
        </Box>
        <Box sx={{ borderTop: '1px dashed #98a2b3', my: 1 }} />
        <Box sx={{ textAlign: 'center', color: C.muted }}>ধন্যবাদ, আবার আসবেন</Box>
      </Box>

      <Box ref={statusRef} sx={{ display: { xs: 'none', sm: 'block' }, width: 180 }}>
        <Box className="pos-status-card" sx={{ border: `1px solid ${C.line}`, borderRadius: R, bgcolor: '#fff', p: 1.5, mb: 1.5, boxShadow: '0 2px 8px -2px rgba(16,24,40,0.04)' }}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.75 }}>
            <PulseDot color="#b54708" size={8} />
            <WifiOffIcon sx={{ fontSize: 16, color: '#b54708' }} />
            <Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: C.ink }}>অফলাইন মোড</Typography>
          </Stack>
          <Typography sx={{ fontSize: '0.6875rem', color: C.body, lineHeight: 1.5 }}>
            ১৪টি বিক্রি ডিভাইসে সংরক্ষিত। সংযোগ পেলেই সিঙ্ক হবে।
          </Typography>
        </Box>
        <Box className="pos-status-card" sx={{ border: `1px solid ${C.line}`, borderRadius: R, bgcolor: '#fff', p: 1.5, boxShadow: '0 2px 8px -2px rgba(16,24,40,0.04)' }}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.75 }}>
            <PulseDot color={C.green} size={8} />
            <Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: C.ink }}>সিঙ্ক সম্পন্ন</Typography>
          </Stack>
          <Typography sx={{ fontSize: '0.6875rem', color: C.body, lineHeight: 1.5 }}>
            সব বিক্রি ক্লাউডে আপডেট হয়েছে — ২ মিনিট আগে।
          </Typography>
        </Box>
      </Box>
    </Box>
  );
};

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */
const LandingPage = () => {
  const [industryCatalog, setIndustryCatalog] = useState(null);
  const [pricingIndustry, setPricingIndustry] = useState(null);
  const plans = usePlans(planService, pricingIndustry?.businessTypeUuid || null);
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const navigate = useNavigate();
  const [annual, setAnnual] = useState(false);
  const [industry, setIndustry] = useState(INDUSTRIES[0].key);
  const [openFaq, setOpenFaq] = useState(0);
  const [drawer, setDrawer] = useState(false);

  useEffect(() => {
    let active = true;
    fetchIndustries()
      .then((cat) => { if (active) setIndustryCatalog(cat); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const activeIndustry = INDUSTRIES.find((i) => i.key === industry);
  const selectPlan = (id) => {
    if (pricingIndustry?.businessTypeUuid) {
      saveSelectedIndustry(pricingIndustry);
      navigate(`/register?plan=${id}&businessType=${pricingIndustry.businessTypeUuid}`);
      return;
    }
    navigate(`/register?plan=${id}`);
  };

  // Anime.js refs & scroll-triggered reveal hooks
  const headerBarRef = useRef(null);
  const heroTextRef = useRef(null);
  const industriesContentRef = useRef(null);

  // Announcement bar entrance
  useEffect(() => {
    if (headerBarRef.current) {
      animate(headerBarRef.current, {
        opacity: [0, 1],
        translateY: [-20, 0],
        duration: 600,
        ease: 'outQuad',
      });
    }
  }, []);

  // Hero text entrance
  useEffect(() => {
    if (!heroTextRef.current) return;
    const items = heroTextRef.current.querySelectorAll('.anime-hero-item');
    animate(items, {
      opacity: [0, 1],
      translateY: [24, 0],
      duration: 800,
      delay: stagger(100, { start: 100 }),
      ease: 'outExpo',
    });
  }, []);

  // Problem section reveal
  const problemRef = useScrollAnimation((el) => {
    const header = el.querySelector('.anime-problem-header');
    if (header) {
      animate(header, {
        opacity: [0, 1],
        translateY: [20, 0],
        duration: 700,
        ease: 'outExpo',
      });
    }
    const cards = el.querySelectorAll('.anime-problem-card');
    if (cards.length) {
      animate(cards, {
        opacity: [0, 1],
        translateY: [25, 0],
        duration: 750,
        delay: stagger(110, { start: 150 }),
        ease: 'outExpo',
      });
    }
    const stakes = el.querySelector('.anime-problem-stakes');
    if (stakes) {
      animate(stakes, {
        opacity: [0, 1],
        scale: [0.98, 1],
        duration: 700,
        delay: 450,
        ease: 'outExpo',
      });
    }
  });

  // Guide section reveal
  const guideRef = useScrollAnimation((el) => {
    const left = el.querySelector('.anime-guide-left');
    if (left) {
      animate(left, {
        opacity: [0, 1],
        translateX: [-25, 0],
        duration: 750,
        ease: 'outExpo',
      });
    }
    const cards = el.querySelectorAll('.anime-guide-card');
    if (cards.length) {
      animate(cards, {
        opacity: [0, 1],
        translateY: [20, 0],
        scale: [0.96, 1],
        duration: 650,
        delay: stagger(90, { start: 200 }),
        ease: 'outBack',
      });
    }
  });

  // Partners logos reveal
  const partnersRef = useScrollAnimation((el) => {
    const logos = el.querySelectorAll('.anime-partner-logo');
    if (logos.length) {
      animate(logos, {
        opacity: [0, 0.6],
        scale: [0.85, 1],
        duration: 600,
        delay: stagger(70, { start: 100 }),
        ease: 'outBack',
      });
    }
  });

  // 3 Steps plan reveal
  const planRef = useScrollAnimation((el) => {
    const cards = el.querySelectorAll('.anime-plan-card');
    if (cards.length) {
      animate(cards, {
        opacity: [0, 1],
        translateY: [30, 0],
        duration: 750,
        delay: stagger(120, { start: 100 }),
        ease: 'outExpo',
      });
    }
    const badges = el.querySelectorAll('.anime-step-badge');
    if (badges.length) {
      animate(badges, {
        scale: [0, 1],
        duration: 600,
        delay: stagger(120, { start: 250 }),
        ease: 'outBack',
      });
    }
    const agreements = el.querySelectorAll('.anime-plan-agreement');
    if (agreements.length) {
      animate(agreements, {
        opacity: [0, 1],
        translateX: [-15, 0],
        duration: 600,
        delay: stagger(90, { start: 500 }),
        ease: 'outQuad',
      });
    }
  });

  // Success dark cards reveal
  const successRef = useScrollAnimation((el) => {
    const cards = el.querySelectorAll('.anime-success-card');
    if (cards.length) {
      animate(cards, {
        opacity: [0, 1],
        translateY: [25, 0],
        duration: 750,
        delay: stagger(120, { start: 100 }),
        ease: 'outExpo',
      });
    }
  });

  // Platform 4 pillars reveal
  const platformRef = useScrollAnimation((el) => {
    const cards = el.querySelectorAll('.anime-platform-card');
    if (cards.length) {
      animate(cards, {
        opacity: [0, 1],
        translateY: [25, 0],
        duration: 700,
        delay: stagger(100, { start: 100 }),
        ease: 'outExpo',
      });
    }
  });

  // Industry tab transition
  useEffect(() => {
    if (!industriesContentRef.current) return;
    animate(industriesContentRef.current, {
      opacity: [0, 1],
      translateX: [15, 0],
      duration: 400,
      ease: 'outQuad',
    });
    const points = industriesContentRef.current.querySelectorAll('.anime-industry-point');
    if (points.length) {
      animate(points, {
        opacity: [0, 1],
        translateY: [10, 0],
        duration: 350,
        delay: stagger(60, { start: 70 }),
        ease: 'outQuad',
      });
    }
  }, [industry]);

  // Pricing cards reveal
  const pricingRef = useScrollAnimation((el) => {
    const cards = el.querySelectorAll('.anime-pricing-card');
    if (cards.length) {
      animate(cards, {
        opacity: [0, 1],
        translateY: [30, 0],
        duration: 800,
        delay: stagger(110, { start: 100 }),
        ease: 'outExpo',
      });
    }
  });

  // FAQ items reveal
  const faqRef = useScrollAnimation((el) => {
    const items = el.querySelectorAll('.anime-faq-item');
    if (items.length) {
      animate(items, {
        opacity: [0, 1],
        translateY: [15, 0],
        duration: 600,
        delay: stagger(80, { start: 100 }),
        ease: 'outQuad',
      });
    }
  });

  // Final CTA reveal
  const finalCtaRef = useScrollAnimation((el) => {
    const items = el.querySelectorAll('.anime-cta-child');
    if (items.length) {
      animate(items, {
        opacity: [0, 1],
        translateY: [20, 0],
        duration: 750,
        delay: stagger(100, { start: 100 }),
        ease: 'outExpo',
      });
    }
  });

  return (
    <Box sx={{ bgcolor: '#fff', color: C.body, minHeight: '100vh' }}>
      {/* Announcement bar */}
      <Box ref={headerBarRef} sx={{ bgcolor: C.navy, color: '#d0d5dd', py: 0.9, textAlign: 'center', px: 2 }}>
        <Typography sx={{ fontSize: '0.8125rem' }}>
          নতুন: গ্রামীণবাজার ইন্টিগ্রেশন — একই স্টক থেকে দোকানে ও অনলাইনে বিক্রি করুন।{' '}
          <Box component="a" href="#platform" sx={{ color: '#fff', fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: 3 }}>
            বিস্তারিত
          </Box>
        </Typography>
      </Box>

      {/* Header */}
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
          <Box sx={{ height: 64, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Stack direction="row" spacing={5} alignItems="center">
              <Logo />
              {!isMobile && (
                <Stack direction="row" spacing={3.5} component="nav">
                  {NAV.map((n) => (
                    <Box
                      key={n.href}
                      component="a"
                      href={n.href}
                      sx={{ fontSize: '0.9375rem', color: C.body, textDecoration: 'none', fontWeight: 500, '&:hover': { color: C.ink } }}
                    >
                      {n.label}
                    </Box>
                  ))}
                </Stack>
              )}
            </Stack>

            {isMobile ? (
              <IconButton onClick={() => setDrawer(true)} aria-label="মেনু" sx={{ borderRadius: R }}>
                <MenuIcon />
              </IconButton>
            ) : (
              <Stack direction="row" spacing={1.5} alignItems="center">
                <Button
                  component={RouterLink}
                  to="/login"
                  sx={{ textTransform: 'none', color: C.ink, fontWeight: 600, fontSize: '0.9375rem', borderRadius: R }}
                >
                  লগইন
                </Button>
                <PrimaryBtn component={RouterLink} to="/register" sx={{ py: 0.8, px: 2 }}>
                  ফ্রি অ্যাকাউন্ট খুলুন
                </PrimaryBtn>
              </Stack>
            )}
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
          {NAV.map((n) => (
            <Box
              key={n.href}
              component="a"
              href={n.href}
              onClick={() => setDrawer(false)}
              sx={{ py: 1.25, color: C.ink, textDecoration: 'none', fontWeight: 500, borderBottom: `1px solid ${C.line}` }}
            >
              {n.label}
            </Box>
          ))}
          <Box sx={{ pt: 2 }}>
            <SecondaryBtn fullWidth component={RouterLink} to="/login" sx={{ mb: 1 }}>
              লগইন
            </SecondaryBtn>
            <PrimaryBtn fullWidth component={RouterLink} to="/register">
              ফ্রি অ্যাকাউন্ট খুলুন
            </PrimaryBtn>
          </Box>
        </Stack>
      </Drawer>

      {/* SB7 1-2: Character + their want (Hero) */}
      <Box component="section" sx={{ position: 'relative', pt: { xs: 6, md: 10 }, pb: { xs: 8, md: 12 }, borderBottom: `1px solid ${C.line}`, overflow: 'hidden' }}>
        <AmbientFloatingShapes />
        <Container maxWidth="lg" sx={{ position: 'relative', zIndex: 1 }}>
          <Grid container spacing={{ xs: 6, md: 8 }} alignItems="center">
            <Grid item xs={12} md={5.5} ref={heroTextRef}>
              <Box className="anime-hero-item">
                <Eyebrow>দোকানদার ও ব্যবসায়ীদের জন্য</Eyebrow>
              </Box>
              <Typography
                component="h1"
                className="anime-hero-item"
                sx={{
                  fontSize: { xs: '2.125rem', sm: '2.5rem', md: '3rem' },
                  fontWeight: 700,
                  lineHeight: 1.2,
                  letterSpacing: '-0.015em',
                  color: C.ink,
                  mb: 2.5,
                }}
              >
                দিন শেষে হিসাব মিলুক, এক নিমেষে।
              </Typography>
              <Typography className="anime-hero-item" sx={{ fontSize: { xs: '1rem', md: '1.125rem' }, lineHeight: 1.7, color: C.body, mb: 4, maxWidth: 480 }}>
                বিক্রি, স্টক আর বাকি — সব এক জায়গায়। ইন্টারনেট না থাকলেও বিক্রি চলবে। খাতা ছাড়াই জানুন আজ কত বিক্রি হলো, কত লাভ হলো, কার কাছে কত পাওনা।
              </Typography>
              <Stack className="anime-hero-item" direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 3 }}>
                <PrimaryBtn component={RouterLink} to="/register" endIcon={<ArrowForwardIcon sx={{ fontSize: 18 }} />} sx={{ py: 1.4, px: 3 }}>
                  ফ্রি শুরু করুন
                </PrimaryBtn>
                <SecondaryBtn href="#plan" sx={{ py: 1.4, px: 3 }}>
                  কীভাবে কাজ করে দেখুন
                </SecondaryBtn>
              </Stack>
              <Typography className="anime-hero-item" sx={{ fontSize: '0.875rem', color: C.muted }}>
                কোনো কার্ড লাগবে না · ৫ মিনিটে সেটআপ · যেকোনো সময় বাতিল
              </Typography>
            </Grid>
            <Grid item xs={12} md={6.5}>
              <DashboardMockup />
            </Grid>
          </Grid>
        </Container>
      </Box>

      {/* SB7 3 + 6: Problem (external / internal / philosophical) and Stakes */}
      <Box component="section" id="problem" ref={problemRef} sx={{ py: { xs: 8, md: 12 }, scrollMarginTop: 64 }}>
        <Container maxWidth="lg">
          <Box className="anime-problem-header" sx={{ maxWidth: 680, mb: { xs: 5, md: 7 } }}>
            <Eyebrow>সমস্যাটা আমরা জানি</Eyebrow>
            <SectionTitle sx={{ mb: 2 }}>সারাদিন বিক্রি করেও রাতে হিসাব মেলে না?</SectionTitle>
            <Typography sx={{ fontSize: '1.0625rem', lineHeight: 1.7 }}>
              ব্যবসা যত বাড়ে, খাতা তত অচল হয়ে পড়ে। এটা আপনার দোষ নয় — খাতা এত কিছু সামলানোর জন্য তৈরিই হয়নি।
            </Typography>
          </Box>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, border: `1px solid ${C.line}`, borderRadius: R, mb: { xs: 5, md: 7 } }}>
            {[
              { k: 'যা ঘটে', t: 'বাকি হারায়, স্টক ফুরায়, ইন্টারনেট গেলে বিক্রি থামে।', d: 'কে কত বাকি রেখেছে মনে রাখতে হয়। কোন পণ্য শেষ, দোকানে দাঁড়িয়ে বোঝা যায় না।' },
              { k: 'যা অনুভব করেন', t: 'দুশ্চিন্তা আর অনিশ্চয়তা।', d: 'লাভ হচ্ছে কি না আন্দাজে বলতে হয়। রাতে দোকান বন্ধ করেও মাথা থেকে হিসাব যায় না।' },
              { k: 'যেটা ঠিক নয়', t: 'পরিশ্রমী মানুষের হিসাব আন্দাজে চলা উচিত নয়।', d: 'যে সারাদিন খাটে, তার কষ্টের টাকা হারিয়ে যাওয়ার কথা নয়।' },
            ].map((p, i) => (
              <Box
                key={p.k}
                className="anime-problem-card"
                sx={{
                  p: { xs: 3, md: 3.5 },
                  borderLeft: { md: i ? `1px solid ${C.line}` : 'none' },
                  borderTop: { xs: i ? `1px solid ${C.line}` : 'none', md: 'none' },
                  transition: 'background-color 0.2s',
                  '&:hover': { bgcolor: '#fbfcfd' },
                }}
              >
                <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, color: C.red, mb: 2 }}>{p.k}</Typography>
                <Typography sx={{ fontSize: '1.0625rem', fontWeight: 700, color: C.ink, mb: 1, lineHeight: 1.4 }}>{p.t}</Typography>
                <Typography sx={{ fontSize: '0.9375rem', lineHeight: 1.65 }}>{p.d}</Typography>
              </Box>
            ))}
          </Box>

          {/* Stakes */}
          <Box className="anime-problem-stakes" sx={{ bgcolor: '#fef3f2', border: '1px solid #fecdca', borderRadius: R, p: { xs: 3, md: 4 } }}>
            <Typography sx={{ fontSize: '1.125rem', fontWeight: 700, color: C.ink, mb: 1.5 }}>
              এভাবে চললে প্রতি মাসে যা হারাচ্ছেন
            </Typography>
            <Stack spacing={1}>
              {[
                'আদায় না হওয়া বাকি টাকা',
                'মেয়াদ পেরিয়ে নষ্ট হওয়া বা অকারণে পড়ে থাকা পণ্য',
                'স্টক ফুরিয়ে যাওয়ায় ফিরে যাওয়া গ্রাহক',
                'প্রতিদিনের ঘণ্টার পর ঘণ্টা খাতা মেলানোর সময়',
              ].map((t) => (
                <Stack key={t} direction="row" spacing={1.25} alignItems="center">
                  <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: C.red, flexShrink: 0 }} />
                  <Typography sx={{ fontSize: '0.9375rem', color: C.ink }}>{t}</Typography>
                </Stack>
              ))}
            </Stack>
          </Box>
        </Container>
      </Box>

      {/* SB7 4: Guide (empathy + authority) */}
      <Box component="section" id="guide" ref={guideRef} sx={{ py: { xs: 8, md: 12 }, bgcolor: C.surface, borderTop: `1px solid ${C.line}`, scrollMarginTop: 64 }}>
        <Container maxWidth="lg">
          <Grid container spacing={{ xs: 5, md: 10 }} alignItems="center">
            <Grid item xs={12} md={6} className="anime-guide-left">
              <Eyebrow>আমরা পাশে আছি</Eyebrow>
              <SectionTitle sx={{ mb: 2 }}>আমরাও জানি, দোকান চালানো সহজ নয়</SectionTitle>
              <Typography sx={{ fontSize: '1.0625rem', lineHeight: 1.7 }}>
                বিদ্যুৎ চলে যায়, ইন্টারনেট ধীর, গ্রাহক বাকিতে কেনে — এই বাস্তবতা আমরা চিনি। তাই গ্রামীণ ইনোভেশন ল্যাব এমন একটি ব্যবস্থা বানিয়েছে যা বাংলায় চলে, অফলাইনেও কাজ করে, আর আপনার প্রতিদিনের কাজের মতো করেই সাজানো।
              </Typography>
            </Grid>
            <Grid item xs={12} md={6}>
              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
                {[
                  { t: 'বাংলা ইন্টারফেস', d: 'সম্পূর্ণ বাংলায়, ব্যবহার করা সহজ' },
                  { t: 'অফলাইন পিওএস', d: 'নেট ছাড়াও বিক্রি, পরে নিজে সিঙ্ক' },
                  { t: 'বিকাশ · নগদ · কুরিয়ার', d: 'দেশের পরিচিত সেবার সাথে সংযুক্ত' },
                  { t: 'গ্রামীণ ইনোভেশন ল্যাব', d: 'দেশীয় প্রতিষ্ঠানের উদ্যোগ' },
                ].map((a) => (
                  <Box
                    key={a.t}
                    className="anime-guide-card"
                    sx={{
                      bgcolor: '#fff',
                      border: `1px solid ${C.line}`,
                      borderRadius: R,
                      p: 2.5,
                      transition: 'border-color 0.2s, box-shadow 0.2s',
                      '&:hover': { borderColor: C.brand, boxShadow: '0 4px 12px rgba(90,103,216,0.08)' },
                    }}
                  >
                    <Typography sx={{ fontSize: '0.9375rem', fontWeight: 700, color: C.ink, mb: 0.5 }}>{a.t}</Typography>
                    <Typography sx={{ fontSize: '0.8125rem', lineHeight: 1.6 }}>{a.d}</Typography>
                  </Box>
                ))}
              </Box>
            </Grid>
          </Grid>
        </Container>
      </Box>

      {/* Integrations strip */}
      <Box ref={partnersRef} sx={{ py: 5, borderBottom: `1px solid ${C.line}`, bgcolor: C.surface }}>
        <Container maxWidth="lg">
          <Grid container alignItems="center" spacing={3}>
            <Grid item xs={12} md={3}>
              <Typography sx={{ fontSize: '0.875rem', color: C.muted, lineHeight: 1.5 }}>
                দেশের পরিচিত পেমেন্ট ও কুরিয়ার সেবার সাথে সংযুক্ত
              </Typography>
            </Grid>
            <Grid item xs={12} md={9}>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: { xs: 'flex-start', md: 'space-between' }, gap: { xs: 3, md: 2 } }}>
                {PARTNERS.map((p) => (
                  <Box
                    key={p.alt}
                    component="img"
                    className="anime-partner-logo"
                    src={p.src}
                    alt={p.alt}
                    sx={{ height: 26, maxWidth: 96, objectFit: 'contain', filter: 'grayscale(1)', opacity: 0.6, transition: 'all .25s ease', '&:hover': { filter: 'none', opacity: 1, transform: 'scale(1.08)' } }}
                  />
                ))}
              </Box>
            </Grid>
          </Grid>
        </Container>
      </Box>

      {/* SB7 5: Plan (process + agreement plan) and direct CTA */}
      <Box component="section" id="plan" ref={planRef} sx={{ py: { xs: 8, md: 12 }, scrollMarginTop: 64 }}>
        <Container maxWidth="lg">
          <Box sx={{ maxWidth: 640, mb: { xs: 4, md: 6 } }}>
            <Eyebrow>শুরু করা সহজ</Eyebrow>
            <SectionTitle sx={{ mb: 2 }}>তিন ধাপে চালু হবে আপনার দোকান</SectionTitle>
          </Box>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, gap: 3, mb: 4 }}>
            {[
              { n: '১', t: 'ফ্রি অ্যাকাউন্ট খুলুন', d: 'ব্যবসার ধরন বেছে নিন। কার্ড লাগবে না, ৫ মিনিটেই সেটআপ।' },
              { n: '২', t: 'পণ্য ও গ্রাহক যোগ করুন', d: 'একটি একটি করে অথবা Excel থেকে একবারে ইমপোর্ট করুন।' },
              { n: '৩', t: 'বিক্রি শুরু করুন', d: 'কাউন্টার বা মোবাইল থেকে বিল করুন। হিসাব নিজে থেকেই মিলে যাবে।' },
            ].map((s) => (
              <Box
                key={s.n}
                className="anime-plan-card"
                sx={{
                  border: `1px solid ${C.line}`,
                  borderRadius: R,
                  p: 3,
                  transition: 'border-color 0.2s, box-shadow 0.2s',
                  '&:hover': { borderColor: C.brand, boxShadow: '0 4px 16px rgba(90,103,216,0.08)' },
                }}
              >
                <Box
                  className="anime-step-badge"
                  sx={{
                    width: 32,
                    height: 32,
                    borderRadius: R,
                    bgcolor: C.brandSoft,
                    color: C.brandDark,
                    display: 'grid',
                    placeItems: 'center',
                    fontWeight: 700,
                    mb: 2,
                  }}
                >
                  {s.n}
                </Box>
                <Typography sx={{ fontSize: '1.125rem', fontWeight: 700, color: C.ink, mb: 1 }}>{s.t}</Typography>
                <Typography sx={{ fontSize: '0.9375rem', lineHeight: 1.65 }}>{s.d}</Typography>
              </Box>
            ))}
          </Box>

          {/* Agreement plan: removes the fear of trying */}
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 1, sm: 4 }} sx={{ mb: 4 }}>
            {['ফ্রি প্ল্যানে কোনো কার্ড লাগে না', 'আপনার ডেটা সবসময় আপনারই থাকে', 'যেকোনো সময় বাতিল বা প্ল্যান বদল'].map((t) => (
              <Stack key={t} className="anime-plan-agreement" direction="row" spacing={1} alignItems="center">
                <CheckIcon sx={{ fontSize: 18, color: C.green }} />
                <Typography sx={{ fontSize: '0.9375rem', color: C.ink }}>{t}</Typography>
              </Stack>
            ))}
          </Stack>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
            <PrimaryBtn component={RouterLink} to="/register" endIcon={<ArrowForwardIcon sx={{ fontSize: 18 }} />} sx={{ py: 1.4, px: 3 }}>
              ফ্রি অ্যাকাউন্ট খুলুন
            </PrimaryBtn>
            <SecondaryBtn href="#pricing" sx={{ py: 1.4, px: 3 }}>
              প্ল্যান ও মূল্য দেখুন
            </SecondaryBtn>
          </Stack>
        </Container>
      </Box>

      {/* SB7 7: Success */}
      <Box component="section" id="success" ref={successRef} sx={{ position: 'relative', py: { xs: 8, md: 12 }, bgcolor: C.navy, overflow: 'hidden' }}>
        <AmbientFloatingShapes dark />
        <Container maxWidth="lg" sx={{ position: 'relative', zIndex: 1 }}>
          <Box sx={{ maxWidth: 680, mb: { xs: 4, md: 6 } }}>
            <Eyebrow light>কল্পনা করুন</Eyebrow>
            <SectionTitle light sx={{ mb: 2 }}>খাতা বন্ধ করে নিশ্চিন্তে বাড়ি ফেরা</SectionTitle>
            <Typography sx={{ fontSize: '1.0625rem', color: '#98a2b3', lineHeight: 1.7 }}>
              যে দোকানদার এখন হিসাব নিয়ে চিন্তা করেন, তিনি পাবেন নিয়ন্ত্রণ, সময় আর আত্মবিশ্বাস।
            </Typography>
          </Box>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, gap: 3 }}>
            {[
              { t: 'আজকের হিসাব হাতের মুঠোয়', d: 'দিন শেষে এক নজরে বিক্রি, লাভ আর বাকি — মোবাইলেই।' },
              { t: 'টাকা আদায় হয় সময়মতো', d: 'স্বয়ংক্রিয় SMS তাগাদা, আর পরিশোধের সাথে সাথে হিসাব হালনাগাদ।' },
              { t: 'ব্যবসা বাড়ে নির্ভাবনায়', d: 'নতুন শাখা, অনলাইন বিক্রি বা বেশি পণ্য — একই হিসাবে সব সামলানো।' },
            ].map((s) => (
              <Box
                key={s.t}
                className="anime-success-card"
                sx={{
                  border: '1px solid #1d2939',
                  borderRadius: R,
                  p: 3,
                  bgcolor: 'rgba(16, 24, 40, 0.4)',
                  backdropFilter: 'blur(8px)',
                  transition: 'border-color 0.25s, transform 0.25s',
                  '&:hover': { borderColor: '#434190', transform: 'translateY(-2px)' },
                }}
              >
                <Typography sx={{ fontSize: '1.125rem', fontWeight: 700, color: '#fff', mb: 1 }}>{s.t}</Typography>
                <Typography sx={{ fontSize: '0.9375rem', color: '#98a2b3', lineHeight: 1.65 }}>{s.d}</Typography>
              </Box>
            ))}
          </Box>
        </Container>
      </Box>

      {/* Platform */}
      <Box component="section" id="platform" ref={platformRef} sx={{ py: { xs: 8, md: 12 }, scrollMarginTop: 64 }}>
        <Container maxWidth="lg">
          <Grid container spacing={4} sx={{ mb: { xs: 5, md: 7 } }}>
            <Grid item xs={12} md={6}>
              <Eyebrow>যা যা পাচ্ছেন</Eyebrow>
              <SectionTitle>যেখানে কাজ, সেখানেই আপনার হিসাব</SectionTitle>
            </Grid>
            <Grid item xs={12} md={6} sx={{ display: 'flex', alignItems: 'flex-end' }}>
              <Typography sx={{ fontSize: '1.0625rem', lineHeight: 1.7 }}>
                কাউন্টারে বিক্রি হলে মালিকের মোবাইলে সাথে সাথে দেখা যায়। অনলাইনে অর্ডার এলে দোকানের স্টক থেকেই কমে। আলাদা সফটওয়্যার, আলাদা খাতা — কিছুই লাগে না।
              </Typography>
            </Grid>
          </Grid>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: 'repeat(4, 1fr)' }, border: `1px solid ${C.line}`, borderRadius: R }}>
            {[
              { n: '০১', t: 'ওয়েব ড্যাশবোর্ড', d: 'ক্রয়, বিক্রয়, হিসাব আর রিপোর্ট — যেকোনো ব্রাউজার থেকে। মালিক ও ম্যানেজারের জন্য।' },
              { n: '০২', t: 'ডেস্কটপ পিওএস', d: 'কাউন্টারের কম্পিউটারে দ্রুত বিলিং। প্রিন্টার, স্ক্যানার, ক্যাশ ড্রয়ার সাপোর্ট। অফলাইনেও চলে।' },
              { n: '০৩', t: 'মোবাইল অ্যাপ', d: 'অ্যান্ড্রয়েড ফোনে বিক্রি, স্টক দেখা আর ব্লুটুথ প্রিন্টারে রসিদ। ছোট দোকানের জন্য যথেষ্ট।' },
              { n: '০৪', t: 'গ্রামীণবাজার', d: 'এক ক্লিকে পণ্য অনলাইনে তুলুন। অর্ডার, স্টক আর পেমেন্ট সরাসরি আপনার হিসাবে যোগ হয়।' },
            ].map((p, i) => (
              <Box
                key={p.n}
                className="anime-platform-card"
                sx={{
                  p: { xs: 3, md: 3.5 },
                  borderLeft: { md: i ? `1px solid ${C.line}` : 'none', sm: i % 2 ? `1px solid ${C.line}` : 'none' },
                  borderTop: { xs: i ? `1px solid ${C.line}` : 'none', sm: i > 1 ? `1px solid ${C.line}` : 'none', md: 'none' },
                  transition: 'background-color 0.2s',
                  '&:hover': { bgcolor: '#fbfcfd' },
                }}
              >
                <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, color: C.brand, mb: 3 }}>{p.n}</Typography>
                <Typography sx={{ fontSize: '1.125rem', fontWeight: 700, color: C.ink, mb: 1 }}>{p.t}</Typography>
                <Typography sx={{ fontSize: '0.9375rem', lineHeight: 1.65 }}>{p.d}</Typography>
              </Box>
            ))}
          </Box>
        </Container>
      </Box>

      {/* Feature rows */}
      <Box component="section" sx={{ py: { xs: 8, md: 12 }, bgcolor: C.surface, borderTop: `1px solid ${C.line}`, borderBottom: `1px solid ${C.line}` }}>
        <Container maxWidth="lg">
          <Grid container spacing={{ xs: 5, md: 10 }} alignItems="center" sx={{ mb: { xs: 10, md: 14 } }}>
            <Grid item xs={12} md={6}>
              <Eyebrow>বাকির খাতা</Eyebrow>
              <SectionTitle sx={{ mb: 2 }}>বাকি টাকা আর হারিয়ে যাবে না</SectionTitle>
              <Typography sx={{ fontSize: '1.0625rem', lineHeight: 1.7, mb: 3 }}>
                প্রতিটি গ্রাহকের লেনদেন তারিখসহ জমা থাকে। নির্দিষ্ট দিনে গ্রাহকের ফোনে স্বয়ংক্রিয় SMS যায়, আর বিকাশ বা নগদে পরিশোধ হলে হিসাব নিজেই আপডেট হয়।
              </Typography>
              <Stack spacing={1.25}>
                {['গ্রাহকভিত্তিক লেজার ও পূর্ণ ইতিহাস', 'নির্ধারিত সময়ে SMS তাগাদা', 'আংশিক পরিশোধ ও কিস্তি'].map((t) => (
                  <Stack key={t} direction="row" spacing={1.25} alignItems="center">
                    <CheckIcon sx={{ fontSize: 18, color: C.brand }} />
                    <Typography sx={{ fontSize: '0.9375rem', color: C.ink }}>{t}</Typography>
                  </Stack>
                ))}
              </Stack>
            </Grid>
            <Grid item xs={12} md={6}>
              <LedgerMockup />
            </Grid>
          </Grid>

          <Grid container spacing={{ xs: 5, md: 10 }} alignItems="center" direction={{ xs: 'column-reverse', md: 'row' }}>
            <Grid item xs={12} md={6}>
              <ReceiptMockup />
            </Grid>
            <Grid item xs={12} md={6}>
              <Eyebrow>অফলাইন পিওএস</Eyebrow>
              <SectionTitle sx={{ mb: 2 }}>নেট চলে গেলেও কাউন্টার থামবে না</SectionTitle>
              <Typography sx={{ fontSize: '1.0625rem', lineHeight: 1.7, mb: 3 }}>
                বিদ্যুৎ বা ইন্টারনেট যাওয়া-আসা এখানে স্বাভাবিক — তাই পিওএস তৈরি করা হয়েছে অফলাইনে চলার জন্য। বিক্রি, রসিদ প্রিন্ট আর স্টক আপডেট সব ডিভাইসেই হয়।
              </Typography>
              <Stack spacing={1.25}>
                {['৫৮ ও ৮০ মিমি থার্মাল প্রিন্টার', 'বারকোড স্ক্যানার ও ক্যাশ ড্রয়ার', 'সংযোগ ফিরলে স্বয়ংক্রিয় সিঙ্ক'].map((t) => (
                  <Stack key={t} direction="row" spacing={1.25} alignItems="center">
                    <CheckIcon sx={{ fontSize: 18, color: C.brand }} />
                    <Typography sx={{ fontSize: '0.9375rem', color: C.ink }}>{t}</Typography>
                  </Stack>
                ))}
              </Stack>
            </Grid>
          </Grid>
        </Container>
      </Box>

      {/* Industries */}
      <Box component="section" id="industries" sx={{ py: { xs: 8, md: 12 }, scrollMarginTop: 64 }}>
        <Container maxWidth="lg">
          <Box sx={{ maxWidth: 640, mb: { xs: 4, md: 6 } }}>
            <Eyebrow>ব্যবসার ধরন</Eyebrow>
            <SectionTitle sx={{ mb: 2 }}>আপনার ব্যবসার নিয়মেই কাজ করে</SectionTitle>
            <Typography sx={{ fontSize: '1.0625rem', lineHeight: 1.7 }}>
              সেটআপের সময় ব্যবসার ধরন বেছে নিলে প্রয়োজনীয় ফিচারগুলো আগে থেকেই সাজানো থাকে।
            </Typography>
          </Box>

          <Grid container spacing={0} sx={{ border: `1px solid ${C.line}`, borderRadius: R, overflow: 'hidden' }}>
            <Grid item xs={12} md={4} sx={{ borderRight: { md: `1px solid ${C.line}` }, borderBottom: { xs: `1px solid ${C.line}`, md: 'none' } }}>
              <Box sx={{ display: 'flex', flexDirection: { xs: 'row', md: 'column' }, overflowX: { xs: 'auto', md: 'visible' } }}>
                {INDUSTRIES.map((ind) => {
                  const active = ind.key === industry;
                  return (
                    <Box
                      key={ind.key}
                      component="button"
                      onClick={() => setIndustry(ind.key)}
                      sx={{
                        all: 'unset',
                        cursor: 'pointer',
                        flexShrink: 0,
                        px: 3,
                        py: { xs: 1.75, md: 2.25 },
                        fontSize: '0.9375rem',
                        fontWeight: active ? 600 : 500,
                        color: active ? C.ink : C.body,
                        bgcolor: active ? C.surface : 'transparent',
                        borderLeft: { md: `2px solid ${active ? C.brand : 'transparent'}` },
                        borderBottom: { xs: `2px solid ${active ? C.brand : 'transparent'}`, md: `1px solid ${C.line}` },
                        whiteSpace: 'nowrap',
                        '&:hover': { color: C.ink },
                        '&:last-of-type': { borderBottom: { md: 'none' } },
                      }}
                    >
                      {ind.label}
                    </Box>
                  );
                })}
              </Box>
            </Grid>
            <Grid item xs={12} md={8}>
              <Box ref={industriesContentRef} sx={{ p: { xs: 3, md: 5 } }}>
                <Typography sx={{ fontSize: { xs: '1.25rem', md: '1.5rem' }, fontWeight: 700, color: C.ink, mb: 3 }}>
                  {activeIndustry.title}
                </Typography>
                <Grid container spacing={2}>
                  {activeIndustry.points.map((p) => (
                    <Grid item xs={12} sm={6} key={p} className="anime-industry-point">
                      <Stack direction="row" spacing={1.25} alignItems="flex-start">
                        <CheckIcon sx={{ fontSize: 18, color: C.brand, mt: '3px' }} />
                        <Typography sx={{ fontSize: '0.9375rem', color: C.ink, lineHeight: 1.6 }}>{p}</Typography>
                      </Stack>
                    </Grid>
                  ))}
                </Grid>
                <Box sx={{ mt: 4, pt: 3, borderTop: `1px solid ${C.line}` }}>
                  <Box
                    component={RouterLink}
                    to="/register"
                    sx={{ fontSize: '0.9375rem', fontWeight: 600, color: C.brand, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 0.5, '&:hover': { color: C.brandDark } }}
                  >
                    {activeIndustry.label} হিসেবে শুরু করুন <ArrowForwardIcon sx={{ fontSize: 16 }} />
                  </Box>
                </Box>
              </Box>
            </Grid>
          </Grid>
        </Container>
      </Box>

      {/* Pricing */}
      <Box component="section" id="pricing" ref={pricingRef} sx={{ py: { xs: 8, md: 12 }, bgcolor: C.surface, borderTop: `1px solid ${C.line}`, scrollMarginTop: 64 }}>
        <Container maxWidth="lg">
          <Box sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, justifyContent: 'space-between', alignItems: { xs: 'flex-start', md: 'flex-end' }, gap: 3, mb: { xs: 4, md: 6 } }}>
            <Box sx={{ maxWidth: 560 }}>
              <Eyebrow>মূল্য</Eyebrow>
              <SectionTitle sx={{ mb: 1.5 }}>ব্যবসা যত বড়, প্ল্যান তত বড়</SectionTitle>
              <Typography sx={{ fontSize: '1.0625rem', lineHeight: 1.7 }}>
                ফ্রি দিয়ে শুরু করুন। প্রয়োজন হলে আপগ্রেড করুন — ডেটা যেমন আছে তেমনই থাকবে।
              </Typography>
            </Box>

            <Box sx={{ display: 'inline-flex', border: `1px solid ${C.lineStrong}`, borderRadius: R, bgcolor: '#fff', p: '3px' }}>
              {[
                { v: false, l: 'মাসিক' },
                { v: true, l: 'বাৎসরিক' },
              ].map((o) => (
                <Box
                  key={o.l}
                  component="button"
                  onClick={() => setAnnual(o.v)}
                  sx={{
                    all: 'unset',
                    cursor: 'pointer',
                    px: 2,
                    py: 0.75,
                    borderRadius: '3px',
                    fontSize: '0.875rem',
                    fontWeight: 600,
                    color: annual === o.v ? '#fff' : C.body,
                    bgcolor: annual === o.v ? C.ink : 'transparent',
                    transition: 'background-color 0.2s, color 0.2s',
                  }}
                >
                  {o.l}
                  {o.v && (
                    <Box component="span" sx={{ ml: 0.75, fontSize: '0.75rem', color: annual ? '#a6f4c5' : C.green }}>
                      ২ মাস ফ্রি
                    </Box>
                  )}
                </Box>
              ))}
            </Box>
          </Box>

          {groupsFromCatalog(industryCatalog).length > 0 && (
            <Box sx={{ mb: 4, p: 2.5, bgcolor: '#fff', border: `1px solid ${C.line}`, borderRadius: R }}>
              <Typography sx={{ fontWeight: 700, fontSize: '0.9375rem', color: C.ink, mb: 1.5 }}>
                আপনার ব্যবসার ধরন বেছে নিন (ঐচ্ছিক)
              </Typography>
              <IndustrySelector
                compact
                catalog={industryCatalog}
                value={pricingIndustry}
                onChange={setPricingIndustry}
              />
            </Box>
          )}

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: 'repeat(4, 1fr)' }, gap: 2 }}>
            {plans.map((p) => {
              const price = annual ? p.annual : p.monthly;
              return (
                <Box
                  key={p.id}
                  className="anime-pricing-card"
                  sx={{
                    bgcolor: '#fff',
                    border: `1px solid ${p.popular ? C.brand : C.line}`,
                    boxShadow: p.popular ? `0 0 0 1px ${C.brand}` : 'none',
                    borderRadius: R,
                    p: 3,
                    display: 'flex',
                    flexDirection: 'column',
                    position: 'relative',
                    transition: 'transform 0.25s, box-shadow 0.25s, border-color 0.25s',
                    '&:hover': {
                      transform: 'translateY(-4px)',
                      boxShadow: '0 12px 28px -6px rgba(16,24,40,0.12)',
                    },
                  }}
                >
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.5, minHeight: 28 }}>
                    <Typography sx={{ fontSize: '1.125rem', fontWeight: 700, color: C.ink }}>{p.name}</Typography>
                    {p.popular && (
                      <Box sx={{ fontSize: '0.75rem', fontWeight: 600, color: C.brandDark, bgcolor: C.brandSoft, px: 1, py: 0.25, borderRadius: R }}>
                        জনপ্রিয়
                      </Box>
                    )}
                  </Box>
                  <Typography sx={{ fontSize: '0.875rem', color: C.muted, mb: 3, minHeight: 42 }}>{p.audience}</Typography>

                  <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.75, mb: 0.5 }}>
                    <Typography sx={{ fontSize: '2.25rem', fontWeight: 700, color: C.ink, lineHeight: 1, letterSpacing: '-0.02em' }}>
                      <AnimatedCounter value={price} prefix="৳" duration={650} />
                    </Typography>
                    <Typography sx={{ fontSize: '0.875rem', color: C.muted }}>
                      {price === 0 ? 'চিরকাল' : annual ? '/ বছর' : '/ মাস'}
                    </Typography>
                  </Box>
                  <Typography sx={{ fontSize: '0.8125rem', color: C.muted, mb: 3, minHeight: 20 }}>
                    {annual && price > 0 ? `মাসে প্রায় ৳${toBn(Math.round(p.annual / 12))}` : price > 0 ? 'ভ্যাট প্রযোজ্য' : 'কোনো কার্ড লাগবে না'}
                  </Typography>

                  {p.popular ? (
                    <PrimaryBtn fullWidth onClick={() => selectPlan(p.id)} sx={{ mb: 3 }}>
                      {p.cta}
                    </PrimaryBtn>
                  ) : (
                    <SecondaryBtn fullWidth onClick={() => selectPlan(p.id)} sx={{ mb: 3 }}>
                      {p.cta}
                    </SecondaryBtn>
                  )}

                  <Box sx={{ borderTop: `1px solid ${C.line}`, pt: 2.5 }}>
                    <Stack spacing={1.25}>
                      {p.features.map((f) => (
                        <Stack key={f} direction="row" spacing={1.25} alignItems="flex-start">
                          <CheckIcon sx={{ fontSize: 16, color: C.ink, mt: '3px' }} />
                          <Typography sx={{ fontSize: '0.875rem', color: C.body, lineHeight: 1.55 }}>{f}</Typography>
                        </Stack>
                      ))}
                    </Stack>
                    {p.industry && Array.isArray(p.planFeatures) && p.planFeatures.length > 0 && (
                      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 1.5 }}>
                        {p.planFeatures.filter((f) => FEATURE_LABELS[f]).slice(0, 6).map((f) => (
                          <Chip key={f} size="small" variant="outlined" label={FEATURE_LABELS[f]} />
                        ))}
                      </Box>
                    )}
                  </Box>
                </Box>
              );
            })}
          </Box>

          <Typography sx={{ mt: 3, fontSize: '0.875rem', color: C.muted }}>
            বিকাশ, নগদ, রকেট ও ব্যাংক কার্ডে পরিশোধ করা যায়। যেকোনো সময় প্ল্যান পরিবর্তন বা বাতিল করতে পারবেন।
          </Typography>
        </Container>
      </Box>

      {/* FAQ */}
      <Box component="section" id="faq" ref={faqRef} sx={{ py: { xs: 8, md: 12 }, borderTop: `1px solid ${C.line}`, scrollMarginTop: 64 }}>
        <Container maxWidth="lg">
          <Grid container spacing={{ xs: 4, md: 8 }}>
            <Grid item xs={12} md={4}>
              <Eyebrow>প্রশ্নোত্তর</Eyebrow>
              <SectionTitle sx={{ mb: 2 }}>সাধারণ প্রশ্ন</SectionTitle>
              <Typography sx={{ fontSize: '1rem', lineHeight: 1.7, mb: 3 }}>
                আরও কিছু জানার থাকলে সরাসরি আমাদের সাথে কথা বলুন।
              </Typography>
              <Typography sx={{ fontSize: '0.875rem', color: C.muted }}>সাপোর্ট (সকাল ৯টা – রাত ৯টা)</Typography>
              <Typography sx={{ fontSize: '1.125rem', fontWeight: 700, color: C.ink, fontFamily: 'Fira Sans, sans-serif' }}>
                +880 9611-000000
              </Typography>
            </Grid>
            <Grid item xs={12} md={8}>
              <Box sx={{ borderTop: `1px solid ${C.line}` }}>
                {FAQS.map((f, i) => {
                  const open = openFaq === i;
                  return (
                    <Box key={f.q} className="anime-faq-item" sx={{ borderBottom: `1px solid ${C.line}` }}>
                      <Box
                        component="button"
                        onClick={() => setOpenFaq(open ? -1 : i)}
                        sx={{
                          all: 'unset',
                          cursor: 'pointer',
                          width: '100%',
                          boxSizing: 'border-box',
                          py: 2.5,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 2,
                        }}
                      >
                        <Typography sx={{ fontSize: '1.0625rem', fontWeight: 600, color: C.ink }}>{f.q}</Typography>
                        {open ? <RemoveIcon sx={{ fontSize: 20, color: C.muted }} /> : <AddIcon sx={{ fontSize: 20, color: C.muted }} />}
                      </Box>
                      <Collapse in={open}>
                        <Typography sx={{ pb: 2.5, pr: 5, fontSize: '0.9375rem', lineHeight: 1.75 }}>{f.a}</Typography>
                      </Collapse>
                    </Box>
                  );
                })}
              </Box>
            </Grid>
          </Grid>
        </Container>
      </Box>

      {/* Final CTA: stakes + success one last time */}
      <Box component="section" ref={finalCtaRef} sx={{ position: 'relative', bgcolor: C.navy, py: { xs: 7, md: 9 }, borderTop: '1px solid #1d2939', overflow: 'hidden' }}>
        <AmbientFloatingShapes dark />
        <Container maxWidth="lg" sx={{ position: 'relative', zIndex: 1 }}>
          <Box sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, justifyContent: 'space-between', alignItems: { xs: 'flex-start', md: 'center' }, gap: 4 }}>
            <Box className="anime-cta-child" sx={{ maxWidth: 600 }}>
              <SectionTitle light sx={{ mb: 1.5 }}>আরেকটা মাস খাতার হিসাবে কাটাবেন না</SectionTitle>
              <Typography sx={{ fontSize: '1.0625rem', color: '#98a2b3', lineHeight: 1.7 }}>
                ফ্রি অ্যাকাউন্ট খুলে প্রথম বিক্রিটা করে দেখুন। আজ থেকেই জানুন আপনার ব্যবসার আসল অবস্থা — পছন্দ না হলে কোনো খরচ নেই।
              </Typography>
            </Box>
            <Stack className="anime-cta-child" direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
              <PrimaryBtn component={RouterLink} to="/register" sx={{ py: 1.4, px: 3 }}>
                ফ্রি অ্যাকাউন্ট খুলুন
              </PrimaryBtn>
              <SecondaryBtn
                component={RouterLink}
                to="/login"
                sx={{ py: 1.4, px: 3, bgcolor: 'transparent', color: '#fff', borderColor: '#344054', '&:hover': { borderColor: '#fff', bgcolor: 'transparent' } }}
              >
                লগইন করুন
              </SecondaryBtn>
            </Stack>
          </Box>
        </Container>
      </Box>

      {/* Footer */}
      <Box component="footer" sx={{ bgcolor: C.navy, borderTop: '1px solid #1d2939', pt: 7, pb: 4 }}>
        <Container maxWidth="lg">
          <Grid container spacing={4} sx={{ mb: 6 }}>
            <Grid item xs={12} md={4}>
              <Logo light />
              <Typography sx={{ mt: 2, fontSize: '0.875rem', color: '#98a2b3', lineHeight: 1.7, maxWidth: 300 }}>
                বাংলাদেশের দোকান ও ব্যবসার জন্য তৈরি ইআরপি, পিওএস ও অনলাইন বিক্রির প্ল্যাটফর্ম। গ্রামীণ ইনোভেশন ল্যাবের একটি উদ্যোগ।
              </Typography>
            </Grid>
            {[
              { h: 'প্রোডাক্ট', l: [['ওয়েব ড্যাশবোর্ড', '#platform'], ['ডেস্কটপ পিওএস', '#platform'], ['মোবাইল অ্যাপ', '#platform'], ['মূল্য', '#pricing']] },
              { h: 'ব্যবসার ধরন', l: [['মুদি ও সুপারশপ', '#industries'], ['ফার্মেসি', '#industries'], ['ইলেকট্রনিক্স', '#industries'], ['পাইকারি', '#industries']] },
              { h: 'প্রতিষ্ঠান', l: [['গ্রামীণবাজার', 'https://grameenbazaar.com'], ['যোগাযোগ', '#faq'], ['গোপনীয়তা নীতি', '#'], ['শর্তাবলী', '#']] },
            ].map((col) => (
              <Grid item xs={6} sm={4} md={2.66} key={col.h}>
                <Typography sx={{ fontSize: '0.875rem', fontWeight: 600, color: '#fff', mb: 2 }}>{col.h}</Typography>
                <Stack spacing={1.25}>
                  {col.l.map(([t, h]) => (
                    <Box key={t} component="a" href={h} sx={{ fontSize: '0.875rem', color: '#98a2b3', textDecoration: 'none', '&:hover': { color: '#fff' } }}>
                      {t}
                    </Box>
                  ))}
                </Stack>
              </Grid>
            ))}
          </Grid>
          <Box sx={{ borderTop: '1px solid #1d2939', pt: 3, display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, justifyContent: 'space-between', gap: 1 }}>
            <Typography sx={{ fontSize: '0.8125rem', color: '#667085' }}>
              © {new Date().getFullYear().toLocaleString('bn-BD', { useGrouping: false })} গ্রামীণ বিজনেস সল্যুশন। সর্বস্বত্ব সংরক্ষিত।
            </Typography>
            <Typography sx={{ fontSize: '0.8125rem', color: '#667085' }}>ঢাকা, বাংলাদেশ</Typography>
          </Box>
        </Container>
      </Box>
    </Box>
  );
};

export default LandingPage;
