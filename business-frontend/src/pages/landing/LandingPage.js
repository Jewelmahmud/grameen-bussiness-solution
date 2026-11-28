import React, { useState, useEffect, useRef } from 'react';
import {
  Box,
  Container,
  Typography,
  Grid,
  Stack,
  Collapse,
  Chip,
} from '@mui/material';
import {
  Check as CheckIcon,
  Add as AddIcon,
  Remove as RemoveIcon,
  ArrowForward as ArrowForwardIcon,
  WifiOff as WifiOffIcon,
} from '@mui/icons-material';
import { useNavigate, Link as RouterLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { usePlans } from '../../contexts/PlanContext';
import { planService } from '../../services/planService';
import { FEATURE_LABELS } from '../../config/planFeatures';
import IndustrySelector from '../../industry/IndustrySelector';
import { fetchIndustries } from '../../industry/industryApi';
import { groupsFromCatalog, saveSelectedIndustry } from '../../industry/industryData';
import { animate, stagger } from 'animejs';
import {
  useScrollAnimation,
  AnimatedCounter,
  PulseDot,
  AmbientFloatingShapes,
} from './animations';

import {
  LANDING_COLORS as C,
  LANDING_RADIUS as R,
  LandingFooter,
  LandingHeader,
  PrimaryBtn,
  SecondaryBtn,
} from './LandingChrome';
import HardwareSection from './HardwareSection';
import HeroBottomScene from './HeroBottomScene';
import HeroControlHub from './HeroControlHub';

/* ------------------------------------------------------------------ */
/* Content                                                              */
/* ------------------------------------------------------------------ */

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

/* ------------------------------------------------------------------ */
/* Product mockups (rendered UI, animated with Anime.js)                */
/* ------------------------------------------------------------------ */
const formatNum = (n, lang) =>
  Math.round(Number(n || 0)).toLocaleString(lang === 'en' ? 'en-US' : 'bn-BD');

const LedgerMockup = () => {
  const { t, i18n } = useTranslation('landing');
  const lang = (i18n.resolvedLanguage || i18n.language || 'bn').slice(0, 2);
  const containerRef = useRef(null);
  const ledgerRows = t('mockups.ledger.rows', { returnObjects: true, defaultValue: [] });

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
          <Typography sx={{ fontSize: '0.875rem', fontWeight: 700, color: C.ink }}>{t('mockups.ledger.customer')}</Typography>
          <Typography sx={{ fontSize: '0.6875rem', color: C.muted, fontFamily: 'Fira Sans, sans-serif' }}>+880 1712-345678</Typography>
        </Box>
        <Box sx={{ textAlign: 'right' }}>
          <Typography sx={{ fontSize: '0.6875rem', color: C.muted }}>{t('mockups.ledger.totalDue')}</Typography>
          <Typography sx={{ fontSize: '1rem', fontWeight: 700, color: C.red }}>
            <AnimatedCounter value={18650} prefix="৳" duration={1200} format={(n) => formatNum(n, lang)} />
          </Typography>
        </Box>
      </Box>
      {(Array.isArray(ledgerRows) ? ledgerRows : []).map((r, i) => (
        <Box key={i} className="ledger-row" sx={{ display: 'grid', gridTemplateColumns: '72px 1fr auto', px: 2, py: 1.1, borderTop: i ? `1px solid ${C.line}` : 'none', fontSize: '0.8125rem' }}>
          <Box sx={{ color: C.muted }}>{r.d}</Box>
          <Box sx={{ color: C.ink }}>{r.t}</Box>
          <Box sx={{ color: r.kind === 'credit' ? C.green : C.red, fontWeight: 600 }}>{r.a}</Box>
        </Box>
      ))}
      <Box sx={{ px: 2, py: 1.25, bgcolor: C.surface, borderTop: `1px solid ${C.line}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Typography sx={{ fontSize: '0.75rem', color: C.body }}>{t('mockups.ledger.nextReminder')}</Typography>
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
          {t('mockups.ledger.sendNow')}
        </Box>
      </Box>
    </Box>
  );
};

const ReceiptMockup = () => {
  const { t } = useTranslation('landing');
  const receiptRef = useRef(null);
  const statusRef = useRef(null);
  const receiptItems = t('mockups.receipt.items', { returnObjects: true, defaultValue: [] });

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
          <Box sx={{ fontWeight: 700, fontSize: '0.8125rem' }}>{t('mockups.receipt.shopName')}</Box>
          <Box sx={{ color: C.muted }}>{t('mockups.receipt.address')}</Box>
        </Box>
        <Box sx={{ borderTop: '1px dashed #98a2b3', my: 1 }} />
        {(Array.isArray(receiptItems) ? receiptItems : []).map(([a, b]) => (
          <Box key={a} sx={{ display: 'flex', justifyContent: 'space-between', py: 0.25 }}>
            <span>{a}</span>
            <span>{b}</span>
          </Box>
        ))}
        <Box sx={{ borderTop: '1px dashed #98a2b3', my: 1 }} />
        <Box sx={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
          <span>{t('mockups.receipt.totalLabel')}</span>
          <span>{t('mockups.receipt.totalAmt')}</span>
        </Box>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', color: C.muted }}>
          <span>{t('mockups.receipt.payLabel')}</span>
          <span>{t('mockups.receipt.payAmt')}</span>
        </Box>
        <Box sx={{ borderTop: '1px dashed #98a2b3', my: 1 }} />
        <Box sx={{ textAlign: 'center', color: C.muted }}>{t('mockups.receipt.thanks')}</Box>
      </Box>

      <Box ref={statusRef} sx={{ display: { xs: 'none', sm: 'block' }, width: 180 }}>
        <Box className="pos-status-card" sx={{ border: `1px solid ${C.line}`, borderRadius: R, bgcolor: '#fff', p: 1.5, mb: 1.5, boxShadow: '0 2px 8px -2px rgba(16,24,40,0.04)' }}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.75 }}>
            <PulseDot color="#b54708" size={8} />
            <WifiOffIcon sx={{ fontSize: 16, color: '#b54708' }} />
            <Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: C.ink }}>{t('mockups.receipt.offlineTitle')}</Typography>
          </Stack>
          <Typography sx={{ fontSize: '0.6875rem', color: C.body, lineHeight: 1.5 }}>
            {t('mockups.receipt.offlineDesc')}
          </Typography>
        </Box>
        <Box className="pos-status-card" sx={{ border: `1px solid ${C.line}`, borderRadius: R, bgcolor: '#fff', p: 1.5, boxShadow: '0 2px 8px -2px rgba(16,24,40,0.04)' }}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.75 }}>
            <PulseDot color={C.green} size={8} />
            <Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: C.ink }}>{t('mockups.receipt.syncTitle')}</Typography>
          </Stack>
          <Typography sx={{ fontSize: '0.6875rem', color: C.body, lineHeight: 1.5 }}>
            {t('mockups.receipt.syncDesc')}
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
  const { t, i18n } = useTranslation('landing');
  const lang = (i18n.resolvedLanguage || i18n.language || 'bn').slice(0, 2);
  const [industryCatalog, setIndustryCatalog] = useState(null);
  const [pricingIndustry, setPricingIndustry] = useState(null);
  const plans = usePlans(planService, pricingIndustry?.businessTypeUuid || null);
  const navigate = useNavigate();
  const [annual, setAnnual] = useState(false);
  const [industry, setIndustry] = useState(INDUSTRIES[0].key);
  const [openFaq, setOpenFaq] = useState(0);

  useEffect(() => {
    let active = true;
    fetchIndustries()
      .then((cat) => { if (active) setIndustryCatalog(cat); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const translatedIndustries = t('industries.items', { returnObjects: true, defaultValue: INDUSTRIES });
  const industryList = Array.isArray(translatedIndustries) ? translatedIndustries : INDUSTRIES;
  const activeIndustry = industryList.find((i) => i.key === industry) || industryList[0];

  const problemCards = t('problem.cards', { returnObjects: true, defaultValue: [] });
  const problemStakes = t('problem.stakes', { returnObjects: true, defaultValue: [] });
  const guideCards = t('guide.cards', { returnObjects: true, defaultValue: [] });
  const planSteps = t('plan.steps', { returnObjects: true, defaultValue: [] });
  const planAgreements = t('plan.agreements', { returnObjects: true, defaultValue: [] });
  const successCards = t('success.cards', { returnObjects: true, defaultValue: [] });
  const ledgerPoints = t('features.ledger.points', { returnObjects: true, defaultValue: [] });
  const offlinePosPoints = t('features.offlinePos.points', { returnObjects: true, defaultValue: [] });
  const faqItems = t('faq.items', { returnObjects: true, defaultValue: FAQS });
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
          {t('announcement.text')}{' '}
          <Box component="a" href="#platform" sx={{ color: '#fff', fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: 3 }}>
            {t('announcement.cta')}
          </Box>
        </Typography>
      </Box>

      <LandingHeader />

      {/* SB7 1-2: Character + their want (Hero) */}
      <Box
        component="section"
        sx={{
          position: 'relative',
          minHeight: { xs: 'auto', md: 'calc(100vh - 102px)' },
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          pt: { xs: 5, md: 3 },
          pb: 0,
          borderBottom: `1px solid ${C.line}`,
          overflow: 'hidden',
        }}
      >
        <AmbientFloatingShapes />
        <Container
          maxWidth="lg"
          sx={{
            position: 'relative',
            zIndex: 1,
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            py: { xs: 2, md: 2 },
          }}
        >
          <Grid container spacing={{ xs: 5, lg: 6 }} alignItems="center">
            <Grid item xs={12} lg={5} ref={heroTextRef}>
              <Box className="anime-hero-item">
                <Eyebrow>{t('hero.eyebrow')}</Eyebrow>
              </Box>
              <Typography
                component="h1"
                className="anime-hero-item"
                sx={{
                  fontSize: { xs: '2.125rem', sm: '2.5rem', md: '3rem', lg: '2.75rem' },
                  fontWeight: 700,
                  lineHeight: 1.2,
                  letterSpacing: '-0.015em',
                  color: C.ink,
                  mb: 2.5,
                }}
              >
                {t('hero.title')}{' '}
                <Box component="span" sx={{ display: { sm: 'block' }, color: C.brand }}>
                  {t('hero.titleHighlight')}
                </Box>
              </Typography>
              <Typography className="anime-hero-item" sx={{ fontSize: { xs: '1rem', md: '1.125rem' }, lineHeight: 1.7, color: C.body, mb: 4, maxWidth: 480 }}>
                {t('hero.subtitle')}
              </Typography>
              <Stack className="anime-hero-item" direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 3 }}>
                <PrimaryBtn component={RouterLink} to="/register" endIcon={<ArrowForwardIcon sx={{ fontSize: 18 }} />} sx={{ py: 1.4, px: 3 }}>
                  {t('hero.primaryCta')}
                </PrimaryBtn>
                <SecondaryBtn href="#plan" sx={{ py: 1.4, px: 3 }}>
                  {t('hero.secondaryCta')}
                </SecondaryBtn>
              </Stack>
              <Typography className="anime-hero-item" sx={{ fontSize: '0.875rem', color: C.muted }}>
                {t('hero.note')}
              </Typography>
            </Grid>
            <Grid item xs={12} lg={7}>
              <HeroControlHub />
            </Grid>
          </Grid>
        </Container>
        <HeroBottomScene />
      </Box>

      {/* SB7 3 + 6: Problem (external / internal / philosophical) and Stakes */}
      <Box component="section" id="problem" ref={problemRef} sx={{ py: { xs: 8, md: 12 }, scrollMarginTop: 64 }}>
        <Container maxWidth="lg">
          <Box className="anime-problem-header" sx={{ maxWidth: 680, mb: { xs: 5, md: 7 } }}>
            <Eyebrow>{t('problem.eyebrow')}</Eyebrow>
            <SectionTitle sx={{ mb: 2 }}>{t('problem.title')}</SectionTitle>
            <Typography sx={{ fontSize: '1.0625rem', lineHeight: 1.7 }}>
              {t('problem.subtitle')}
            </Typography>
          </Box>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, border: `1px solid ${C.line}`, borderRadius: R, mb: { xs: 5, md: 7 } }}>
            {(Array.isArray(problemCards) ? problemCards : []).map((p, i) => (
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
              {t('problem.stakesTitle')}
            </Typography>
            <Stack spacing={1}>
              {(Array.isArray(problemStakes) ? problemStakes : []).map((item) => (
                <Stack key={item} direction="row" spacing={1.25} alignItems="center">
                  <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: C.red, flexShrink: 0 }} />
                  <Typography sx={{ fontSize: '0.9375rem', color: C.ink }}>{item}</Typography>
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
              <Eyebrow>{t('guide.eyebrow')}</Eyebrow>
              <SectionTitle sx={{ mb: 2 }}>{t('guide.title')}</SectionTitle>
              <Typography sx={{ fontSize: '1.0625rem', lineHeight: 1.7 }}>
                {t('guide.subtitle')}
              </Typography>
            </Grid>
            <Grid item xs={12} md={6}>
              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
                {(Array.isArray(guideCards) ? guideCards : []).map((a) => (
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
                {t('partners.caption')}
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
            <Eyebrow>{t('plan.eyebrow')}</Eyebrow>
            <SectionTitle sx={{ mb: 2 }}>{t('plan.title')}</SectionTitle>
          </Box>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, gap: 3, mb: 4 }}>
            {(Array.isArray(planSteps) ? planSteps : []).map((s) => (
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
            {(Array.isArray(planAgreements) ? planAgreements : []).map((item) => (
              <Stack key={item} className="anime-plan-agreement" direction="row" spacing={1} alignItems="center">
                <CheckIcon sx={{ fontSize: 18, color: C.green }} />
                <Typography sx={{ fontSize: '0.9375rem', color: C.ink }}>{item}</Typography>
              </Stack>
            ))}
          </Stack>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
            <PrimaryBtn component={RouterLink} to="/register" endIcon={<ArrowForwardIcon sx={{ fontSize: 18 }} />} sx={{ py: 1.4, px: 3 }}>
              {t('plan.primaryCta')}
            </PrimaryBtn>
            <SecondaryBtn href="#pricing" sx={{ py: 1.4, px: 3 }}>
              {t('plan.secondaryCta')}
            </SecondaryBtn>
          </Stack>
        </Container>
      </Box>

      {/* SB7 7: Success */}
      <Box component="section" id="success" ref={successRef} sx={{ position: 'relative', py: { xs: 8, md: 12 }, bgcolor: C.navy, overflow: 'hidden' }}>
        <AmbientFloatingShapes dark />
        <Container maxWidth="lg" sx={{ position: 'relative', zIndex: 1 }}>
          <Box sx={{ maxWidth: 680, mb: { xs: 4, md: 6 } }}>
            <Eyebrow light>{t('success.eyebrow')}</Eyebrow>
            <SectionTitle light sx={{ mb: 2 }}>{t('success.title')}</SectionTitle>
            <Typography sx={{ fontSize: '1.0625rem', color: '#98a2b3', lineHeight: 1.7 }}>
              {t('success.subtitle')}
            </Typography>
          </Box>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, gap: 3 }}>
            {(Array.isArray(successCards) ? successCards : []).map((s) => (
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
              <Eyebrow>{t('platform.eyebrow')}</Eyebrow>
              <SectionTitle>{t('platform.title')}</SectionTitle>
            </Grid>
            <Grid item xs={12} md={6} sx={{ display: 'flex', alignItems: 'flex-end' }}>
              <Typography sx={{ fontSize: '1.0625rem', lineHeight: 1.7 }}>
                {t('platform.subtitle')}
              </Typography>
            </Grid>
          </Grid>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: 'repeat(4, 1fr)' }, border: `1px solid ${C.line}`, borderRadius: R }}>
            {['web', 'desktop', 'mobile', 'bazaar'].map((key, i) => (
              <Box
                key={key}
                className="anime-platform-card"
                sx={{
                  p: { xs: 3, md: 3.5 },
                  borderLeft: { md: i ? `1px solid ${C.line}` : 'none', sm: i % 2 ? `1px solid ${C.line}` : 'none' },
                  borderTop: { xs: i ? `1px solid ${C.line}` : 'none', sm: i > 1 ? `1px solid ${C.line}` : 'none', md: 'none' },
                  transition: 'background-color 0.2s',
                  '&:hover': { bgcolor: '#fbfcfd' },
                }}
              >
                <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, color: C.brand, mb: 3 }}>{t(`platform.cards.${key}.n`)}</Typography>
                <Typography sx={{ fontSize: '1.125rem', fontWeight: 700, color: C.ink, mb: 1 }}>{t(`platform.cards.${key}.t`)}</Typography>
                <Typography sx={{ fontSize: '0.9375rem', lineHeight: 1.65 }}>{t(`platform.cards.${key}.d`)}</Typography>
              </Box>
            ))}
          </Box>
          <Box sx={{ mt: 3, display: 'flex', justifyContent: 'flex-end' }}>
            <SecondaryBtn component={RouterLink} to="/download" endIcon={<ArrowForwardIcon sx={{ fontSize: 16 }} />}>
              {t('platform.downloadCta')}
            </SecondaryBtn>
          </Box>
        </Container>
      </Box>

      {/* Feature rows */}
      <Box component="section" sx={{ py: { xs: 8, md: 12 }, bgcolor: C.surface, borderTop: `1px solid ${C.line}`, borderBottom: `1px solid ${C.line}` }}>
        <Container maxWidth="lg">
          <Grid container spacing={{ xs: 5, md: 10 }} alignItems="center" sx={{ mb: { xs: 10, md: 14 } }}>
            <Grid item xs={12} md={6}>
              <Eyebrow>{t('features.ledger.eyebrow')}</Eyebrow>
              <SectionTitle sx={{ mb: 2 }}>{t('features.ledger.title')}</SectionTitle>
              <Typography sx={{ fontSize: '1.0625rem', lineHeight: 1.7, mb: 3 }}>
                {t('features.ledger.subtitle')}
              </Typography>
              <Stack spacing={1.25}>
                {(Array.isArray(ledgerPoints) ? ledgerPoints : []).map((item) => (
                  <Stack key={item} direction="row" spacing={1.25} alignItems="center">
                    <CheckIcon sx={{ fontSize: 18, color: C.brand }} />
                    <Typography sx={{ fontSize: '0.9375rem', color: C.ink }}>{item}</Typography>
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
              <Eyebrow>{t('features.offlinePos.eyebrow')}</Eyebrow>
              <SectionTitle sx={{ mb: 2 }}>{t('features.offlinePos.title')}</SectionTitle>
              <Typography sx={{ fontSize: '1.0625rem', lineHeight: 1.7, mb: 3 }}>
                {t('features.offlinePos.subtitle')}
              </Typography>
              <Stack spacing={1.25}>
                {(Array.isArray(offlinePosPoints) ? offlinePosPoints : []).map((item) => (
                  <Stack key={item} direction="row" spacing={1.25} alignItems="center">
                    <CheckIcon sx={{ fontSize: 18, color: C.brand }} />
                    <Typography sx={{ fontSize: '0.9375rem', color: C.ink }}>{item}</Typography>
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
            <Eyebrow>{t('industries.eyebrow')}</Eyebrow>
            <SectionTitle sx={{ mb: 2 }}>{t('industries.title')}</SectionTitle>
            <Typography sx={{ fontSize: '1.0625rem', lineHeight: 1.7 }}>
              {t('industries.subtitle')}
            </Typography>
          </Box>

          <Grid container spacing={0} sx={{ border: `1px solid ${C.line}`, borderRadius: R, overflow: 'hidden' }}>
            <Grid item xs={12} md={4} sx={{ borderRight: { md: `1px solid ${C.line}` }, borderBottom: { xs: `1px solid ${C.line}`, md: 'none' } }}>
              <Box sx={{ display: 'flex', flexDirection: { xs: 'row', md: 'column' }, overflowX: { xs: 'auto', md: 'visible' } }}>
                {industryList.map((ind) => {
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
                    {t('industries.ctaSuffix', { label: activeIndustry.label })} <ArrowForwardIcon sx={{ fontSize: 16 }} />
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
              <Eyebrow>{t('pricing.eyebrow')}</Eyebrow>
              <SectionTitle sx={{ mb: 1.5 }}>{t('pricing.title')}</SectionTitle>
              <Typography sx={{ fontSize: '1.0625rem', lineHeight: 1.7 }}>
                {t('pricing.subtitle')}
              </Typography>
            </Box>

            <Box sx={{ display: 'inline-flex', border: `1px solid ${C.lineStrong}`, borderRadius: R, bgcolor: '#fff', p: '3px' }}>
              {[
                { v: false, l: t('pricing.monthly') },
                { v: true, l: t('pricing.annual') },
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
                      {t('pricing.twoMonthsFree')}
                    </Box>
                  )}
                </Box>
              ))}
            </Box>
          </Box>

          {groupsFromCatalog(industryCatalog).length > 0 && (
            <Box sx={{ mb: 4, p: 2.5, bgcolor: '#fff', border: `1px solid ${C.line}`, borderRadius: R }}>
              <Typography sx={{ fontWeight: 700, fontSize: '0.9375rem', color: C.ink, mb: 1.5 }}>
                {t('pricing.optionalIndustry')}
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
              const planName = lang === 'en'
                ? t(`pricing.plans.${p.id}.name`, { defaultValue: p.nameEn || p.name })
                : p.name;
              const planAudience = lang === 'en'
                ? t(`pricing.plans.${p.id}.audience`, { defaultValue: p.audience })
                : p.audience;
              const planCta = lang === 'en'
                ? t(`pricing.plans.${p.id}.cta`, { defaultValue: p.cta })
                : p.cta;
              const translatedFeatures = lang === 'en'
                ? t(`pricing.plans.${p.id}.features`, { returnObjects: true, defaultValue: p.features })
                : p.features;
              const planFeaturesList = Array.isArray(translatedFeatures) ? translatedFeatures : p.features;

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
                    <Typography sx={{ fontSize: '1.125rem', fontWeight: 700, color: C.ink }}>{planName}</Typography>
                    {p.popular && (
                      <Box sx={{ fontSize: '0.75rem', fontWeight: 600, color: C.brandDark, bgcolor: C.brandSoft, px: 1, py: 0.25, borderRadius: R }}>
                        {t('pricing.popular')}
                      </Box>
                    )}
                  </Box>
                  <Typography sx={{ fontSize: '0.875rem', color: C.muted, mb: 3, minHeight: 42 }}>{planAudience}</Typography>

                  <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.75, mb: 0.5 }}>
                    <Typography sx={{ fontSize: '2.25rem', fontWeight: 700, color: C.ink, lineHeight: 1, letterSpacing: '-0.02em' }}>
                      <AnimatedCounter value={price} prefix="৳" duration={650} format={(n) => formatNum(n, lang)} />
                    </Typography>
                    <Typography sx={{ fontSize: '0.875rem', color: C.muted }}>
                      {price === 0 ? t('pricing.forever') : annual ? t('pricing.perYear') : t('pricing.perMonth')}
                    </Typography>
                  </Box>
                  <Typography sx={{ fontSize: '0.8125rem', color: C.muted, mb: 3, minHeight: 20 }}>
                    {annual && price > 0
                      ? t('pricing.approxPerMonth', {
                          amount: Math.round(p.annual / 12).toLocaleString(lang === 'en' ? 'en-US' : 'bn-BD'),
                        })
                      : price > 0
                        ? t('pricing.vatApplies')
                        : t('pricing.noCard')}
                  </Typography>

                  {p.popular ? (
                    <PrimaryBtn fullWidth onClick={() => selectPlan(p.id)} sx={{ mb: 3 }}>
                      {planCta}
                    </PrimaryBtn>
                  ) : (
                    <SecondaryBtn fullWidth onClick={() => selectPlan(p.id)} sx={{ mb: 3 }}>
                      {planCta}
                    </SecondaryBtn>
                  )}

                  <Box sx={{ borderTop: `1px solid ${C.line}`, pt: 2.5 }}>
                    <Stack spacing={1.25}>
                      {planFeaturesList.map((f) => (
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
            {t('pricing.footnote')}
          </Typography>
        </Container>
      </Box>

      <HardwareSection />

      {/* FAQ */}
      <Box component="section" id="faq" ref={faqRef} sx={{ py: { xs: 8, md: 12 }, borderTop: `1px solid ${C.line}`, scrollMarginTop: 64 }}>
        <Container maxWidth="lg">
          <Grid container spacing={{ xs: 4, md: 8 }}>
            <Grid item xs={12} md={4}>
              <Eyebrow>{t('faq.eyebrow')}</Eyebrow>
              <SectionTitle sx={{ mb: 2 }}>{t('faq.title')}</SectionTitle>
              <Typography sx={{ fontSize: '1rem', lineHeight: 1.7, mb: 3 }}>
                {t('faq.subtitle')}
              </Typography>
              <Typography sx={{ fontSize: '0.875rem', color: C.muted }}>{t('faq.supportHours')}</Typography>
              <Typography sx={{ fontSize: '1.125rem', fontWeight: 700, color: C.ink, fontFamily: 'Fira Sans, sans-serif' }}>
                +880 9611-000000
              </Typography>
            </Grid>
            <Grid item xs={12} md={8}>
              <Box sx={{ borderTop: `1px solid ${C.line}` }}>
                {(Array.isArray(faqItems) ? faqItems : FAQS).map((f, i) => {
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
              <SectionTitle light sx={{ mb: 1.5 }}>{t('finalCta.title')}</SectionTitle>
              <Typography sx={{ fontSize: '1.0625rem', color: '#98a2b3', lineHeight: 1.7 }}>
                {t('finalCta.subtitle')}
              </Typography>
            </Box>
            <Stack className="anime-cta-child" direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
              <PrimaryBtn component={RouterLink} to="/register" sx={{ py: 1.4, px: 3 }}>
                {t('finalCta.primaryCta')}
              </PrimaryBtn>
              <SecondaryBtn
                component={RouterLink}
                to="/login"
                sx={{ py: 1.4, px: 3, bgcolor: 'transparent', color: '#fff', borderColor: '#344054', '&:hover': { borderColor: '#fff', bgcolor: 'transparent' } }}
              >
                {t('finalCta.secondaryCta')}
              </SecondaryBtn>
            </Stack>
          </Box>
        </Container>
      </Box>

      <LandingFooter />
    </Box>
  );
};

export default LandingPage;
