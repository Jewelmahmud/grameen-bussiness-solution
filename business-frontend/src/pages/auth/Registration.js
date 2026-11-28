import React, { useEffect, useState } from 'react';
import {
  Box,
  Typography,
  InputAdornment,
  IconButton,
  Alert,
  CircularProgress,
  Link as MuiLink,
  Select,
  MenuItem,
  Dialog,
  DialogTitle,
  DialogContent,
  ButtonBase,
  Button,
  Chip,
} from '@mui/material';
import {
  PersonOutline as PersonIcon,
  MailOutline as MailIcon,
  LockOutlined as LockIcon,
  VisibilityOutlined as VisibilityIcon,
  VisibilityOffOutlined as VisibilityOffIcon,
  CheckCircle as CheckCircleIcon,
  RadioButtonUnchecked as UncheckedIcon,
  Check as CheckIcon,
  Close as CloseIcon,
  StorefrontOutlined as StoreIcon,
} from '@mui/icons-material';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import AuthLayout, {
  C,
  AuthTextField,
  PrimaryButton,
  GoogleButton,
  OrDivider,
  authLinkSx,
} from '../../components/auth/AuthLayout';
import { DEFAULT_PLAN_ID, getPlanById, formatPlanPrice, normalizePlanId } from '../../config/plans';
import { usePlans } from '../../contexts/PlanContext';
import { planService } from '../../services/planService';
import { FEATURE_LABELS } from '../../config/planFeatures';
import IndustrySelector from '../../industry/IndustrySelector';
import { fetchIndustries } from '../../industry/industryApi';
import { findTypeSelection, getSelectedIndustry, getWebsiteLanguage, groupsFromCatalog, saveSelectedIndustry, displayIndustryName } from '../../industry/industryData';

const PlanPickerDialog = ({ plans, open, selectedId, onSelect, onClose }) => (
  <Dialog
    open={open}
    onClose={onClose}
    fullWidth
    maxWidth="sm"
    PaperProps={{ sx: { borderRadius: '14px', m: 2, width: 'calc(100% - 32px)' } }}
  >
    <DialogTitle sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, pb: 1 }}>
      <Box sx={{ flex: 1 }}>
        <Typography sx={{ fontWeight: 700, fontSize: '1.125rem', color: C.ink }}>প্ল্যান বেছে নিন</Typography>
        <Typography sx={{ fontSize: '0.8125rem', color: C.muted, mt: 0.25 }}>
          পরে যেকোনো সময় সেটিংস থেকে প্ল্যান পরিবর্তন করতে পারবেন।
        </Typography>
      </Box>
      <IconButton onClick={onClose} size="small" aria-label="বন্ধ করুন" sx={{ mt: -0.5, mr: -1 }}>
        <CloseIcon fontSize="small" />
      </IconButton>
    </DialogTitle>
    <DialogContent sx={{ display: 'grid', gap: 1.25, pb: 2.5 }}>
      {plans.map((plan) => {
        const selected = plan.id === selectedId;
        return (
          <ButtonBase
            key={plan.id}
            onClick={() => onSelect(plan.id)}
            aria-pressed={selected}
            sx={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 1.5,
              p: 1.75,
              textAlign: 'left',
              borderRadius: '10px',
              border: `${selected ? 2 : 1}px solid ${selected ? plan.color : C.line}`,
              bgcolor: selected ? `${plan.color}0d` : '#fff',
              transition: 'border-color 0.15s ease, background-color 0.15s ease',
              '&:hover': { borderColor: plan.color },
            }}
          >
            {selected ? (
              <CheckCircleIcon sx={{ color: plan.color, fontSize: 22, mt: 0.25 }} />
            ) : (
              <UncheckedIcon sx={{ color: C.lineStrong, fontSize: 22, mt: 0.25 }} />
            )}
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, flexWrap: 'wrap' }}>
                <Typography sx={{ fontWeight: 700, fontSize: '0.9375rem', color: C.ink }}>{plan.name}</Typography>
                {plan.popular && (
                  <Box
                    component="span"
                    sx={{
                      px: 0.75,
                      py: 0.125,
                      borderRadius: '6px',
                      fontSize: '0.6875rem',
                      fontWeight: 700,
                      color: C.brandDark,
                      bgcolor: C.brandSoft,
                    }}
                  >
                    জনপ্রিয়
                  </Box>
                )}
                <Typography sx={{ ml: 'auto', fontSize: '0.875rem', fontWeight: 700, color: C.ink }}>
                  {formatPlanPrice(plan)}
                </Typography>
              </Box>
              <Typography sx={{ fontSize: '0.8125rem', color: C.muted, mt: 0.25 }}>{plan.audience}</Typography>
              <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, mt: 1, display: 'grid', gap: 0.5 }}>
                {plan.features.slice(0, 3).map((feature) => (
                  <Box
                    component="li"
                    key={feature}
                    sx={{ display: 'flex', alignItems: 'center', gap: 0.75, fontSize: '0.8125rem', color: C.body }}
                  >
                    <CheckIcon sx={{ fontSize: 15, color: plan.color }} />
                    {feature}
                  </Box>
                ))}
              </Box>
              {plan.industry && Array.isArray(plan.planFeatures) && plan.planFeatures.length > 0 && (
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 1 }}>
                  {plan.planFeatures.filter((f) => FEATURE_LABELS[f]).slice(0, 5).map((f) => (
                    <Chip key={f} size="small" variant="outlined" label={FEATURE_LABELS[f]} />
                  ))}
                </Box>
              )}
            </Box>
          </ButtonBase>
        );
      })}
    </DialogContent>
  </Dialog>
);

const COUNTRY_OPTIONS = [
  { code: '+880', flag: '/images/flags/bd.svg' },
  { code: '+977', flag: '/images/flags/np.svg' },
  { code: '+92', flag: '/images/flags/pk.svg' },
  { code: '+94', flag: '/images/flags/sl.svg' },
  { code: '+975', flag: '/images/flags/bt.svg' },
  { code: '+93', flag: '/images/flags/af.svg' },
  { code: '+1', flag: '/images/flags/us.svg' },
  { code: '+49', flag: '/images/flags/de.svg' },
  { code: '+33', flag: '/images/flags/fr.svg' },
  { code: '+81', flag: '/images/flags/jp.svg' },
  { code: '+86', flag: '/images/flags/cn.svg' },
  { code: '+34', flag: '/images/flags/spanish.svg' },
];

const STRENGTH_LEVELS = [
  { label: 'দুর্বল', color: '#d92d20' },
  { label: 'মোটামুটি', color: '#f79009' },
  { label: 'ভালো', color: '#5a67d8' },
  { label: 'শক্তিশালী', color: '#079455' },
];

// Returns 0–4: one point each for length >= 8, mixed case, a digit, and a symbol.
const getPasswordStrength = (password) => {
  if (!password) return 0;
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  return Math.max(score, 1);
};

const flagFor = (code) => COUNTRY_OPTIONS.find((option) => option.code === code)?.flag || '/images/flags/bd.svg';

const Registration = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { register, loading, error: authError } = useAuth();

  const [selectedPlanId, setSelectedPlanId] = useState(() => {
    const planParam = new URLSearchParams(location.search).get('plan') || localStorage.getItem('selectedPlan');
    return normalizePlanId(planParam || DEFAULT_PLAN_ID);
  });
  const [industryCatalog, setIndustryCatalog] = useState(null);
  const [selectedIndustry, setSelectedIndustry] = useState(() => getSelectedIndustry());
  const [industryPickerOpen, setIndustryPickerOpen] = useState(false);
  const [siteLang, setSiteLang] = useState(() => getWebsiteLanguage());
  const plans = usePlans(planService, selectedIndustry?.businessTypeUuid || null);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const syncLang = () => setSiteLang(getWebsiteLanguage());
    window.addEventListener('preferredLanguageChanged', syncLang);
    return () => window.removeEventListener('preferredLanguageChanged', syncLang);
  }, []);
  const [planPickerOpen, setPlanPickerOpen] = useState(false);
  const selectedPlan = getPlanById(plans, selectedPlanId);
  const hasIndustryCatalog = groupsFromCatalog(industryCatalog).length > 0;

  useEffect(() => {
    let active = true;
    fetchIndustries()
      .then((catalog) => {
        if (!active) return;
        setIndustryCatalog(catalog);
        const paramType = new URLSearchParams(location.search).get('businessType');
        const targetUuid = paramType || getSelectedIndustry()?.businessTypeUuid || '';
        if (targetUuid) {
          const matched = findTypeSelection(catalog, targetUuid);
          if (matched) {
            setSelectedIndustry(matched);
            saveSelectedIndustry(matched);
          }
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [location.search]);

  const handleIndustryChange = (sel) => {
    setSelectedIndustry(sel);
    saveSelectedIndustry(sel);
  };

  const handlePlanSelect = (planId) => {
    setSelectedPlanId(planId);
    setPlanPickerOpen(false);
    localStorage.setItem('selectedPlan', planId);
    // Keep the URL in sync so a refresh or shared link keeps the chosen plan
    const params = new URLSearchParams(location.search);
    params.set('plan', planId);
    navigate({ pathname: location.pathname, search: `?${params.toString()}` }, { replace: true });
  };

  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phoneNumber: '',
    password: '',
  });
  const [countryCode, setCountryCode] = useState('+880');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const passwordStrength = getPasswordStrength(formData.password);
  const strength = STRENGTH_LEVELS[passwordStrength - 1];

  const handleChange = (e) => {
    const value = e.target.value;
    setFormData({
      ...formData,
      [e.target.name]: value,
    });
    if (error) setError('');
  };

  const validateForm = () => {
    if (!formData.firstName || !formData.lastName || !formData.email || !formData.phoneNumber || !formData.password) {
      setError('সব ক্ষেত্র পূরণ করুন');
      return false;
    }

    if (formData.password.length < 8) {
      setError('পাসওয়ার্ড অন্তত ৮ অক্ষরের হতে হবে');
      return false;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(formData.email)) {
      setError('বৈধ ইমেইল ঠিকানা লিখুন');
      return false;
    }

    // Basic phone validation (should start with + and have digits)
    const phoneDigits = `${countryCode}${formData.phoneNumber}`.replace(/\s/g, '');
    const phoneRegex = /^\+[1-9]\d{1,14}$/;
    if (!phoneRegex.test(phoneDigits)) {
      setError('বৈধ ফোন নম্বর লিখুন (উদাহরণ: +8801712345678)');
      return false;
    }

    return true;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setIsSubmitting(true);

    try {
      if (!validateForm()) {
        setIsSubmitting(false);
        return;
      }

      // Persist plan and industry selection for setup
      localStorage.setItem('selectedPlan', selectedPlan.id);
      if (selectedIndustry?.businessTypeUuid) saveSelectedIndustry(selectedIndustry);

      const userData = {
        firstName: formData.firstName,
        lastName: formData.lastName,
        email: formData.email,
        phone: `${countryCode}${formData.phoneNumber}`.replace(/\s/g, ''),
        password: formData.password,
        plan: selectedPlan.id,
      };

      await register(userData);
      navigate('/verify', {
        state: {
          email: formData.email,
          phone: userData.phone,
          password: formData.password,
          plan: selectedPlan.id,
        },
      });
    } catch (err) {
      setError(err.message || authError || 'রেজিস্টেশন ব্যর্থ হয়েছে। আবার চেষ্টা করুন।');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignup = () => {
    console.log('Google signup clicked');
    // Implement Google signup here
  };

  return (
    <AuthLayout
      title="নতুন অ্যাকাউন্ট তৈরি করুন"
      subtitle="কয়েক মিনিটেই আপনার ব্যবসা ডিজিটাল করুন"
      headline="আপনার ব্যবসার মালামাল ও হিসাব-নিকাশ, এক প্ল্যাটফর্মে"
      subline="রেজিস্টার করুন এবং আজই স্টক, বিক্রয় ও বাকির হিসাব রাখা শুরু করুন — কোনো কার্ড লাগবে না।"
      footer={
        <>
          ইতিমধ্যে অ্যাকাউন্ট আছে?{' '}
          <MuiLink component={Link} to="/login" sx={authLinkSx}>
            লগইন করুন
          </MuiLink>
        </>
      }
    >
      {/* Selected plan */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1.5,
          p: 1.75,
          mb: 3,
          borderRadius: '10px',
          border: `1px solid ${C.line}`,
          bgcolor: C.surface,
        }}
      >
        <Box
          sx={{
            flexShrink: 0,
            width: 36,
            height: 36,
            borderRadius: '8px',
            display: 'grid',
            placeItems: 'center',
            bgcolor: `${selectedPlan.color}1a`,
          }}
        >
          <CheckCircleIcon sx={{ color: selectedPlan.color, fontSize: 20 }} />
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, flexWrap: 'wrap' }}>
            <Typography sx={{ fontWeight: 700, fontSize: '0.9375rem', color: C.ink }}>{selectedPlan.name}</Typography>
            <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, color: C.body }}>
              {formatPlanPrice(selectedPlan)}
            </Typography>
          </Box>
          <Typography noWrap sx={{ fontSize: '0.8125rem', color: C.muted, lineHeight: 1.5 }}>
            {selectedPlan.audience}
          </Typography>
        </Box>
        <MuiLink
          component="button"
          type="button"
          onClick={() => setPlanPickerOpen(true)}
          disabled={isSubmitting}
          sx={{ ...authLinkSx, fontSize: '0.8125rem', whiteSpace: 'nowrap', border: 0, bgcolor: 'transparent', cursor: 'pointer' }}
        >
          পরিবর্তন
        </MuiLink>
      </Box>

      <PlanPickerDialog
        plans={plans}
        open={planPickerOpen}
        selectedId={selectedPlan.id}
        onSelect={handlePlanSelect}
        onClose={() => setPlanPickerOpen(false)}
      />

      {hasIndustryCatalog && (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1.5,
            p: 1.75,
            mb: 3,
            mt: -1.5,
            borderRadius: '10px',
            border: `1px solid ${C.line}`,
            bgcolor: C.surface,
          }}
        >
          <Box
            sx={{
              flexShrink: 0,
              width: 36,
              height: 36,
              borderRadius: '8px',
              display: 'grid',
              placeItems: 'center',
              bgcolor: C.brandSoft,
            }}
          >
            <StoreIcon sx={{ color: C.brand, fontSize: 20 }} />
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography sx={{ fontWeight: 700, fontSize: '0.875rem', color: C.ink }}>
              {(selectedIndustry?.businessTypeUuid && displayIndustryName({
                name: selectedIndustry.businessTypeNameEn || selectedIndustry.businessTypeName,
                nameBn: selectedIndustry.businessTypeNameBn,
              }, siteLang)) || 'ব্যবসার ধরন বেছে নিন (ঐচ্ছিক)'}
            </Typography>
            <Typography noWrap sx={{ fontSize: '0.8125rem', color: C.muted, lineHeight: 1.5 }}>
              {selectedIndustry?.businessTypeUuid
                ? 'এই ধরন অনুযায়ী প্ল্যান ও ফিচার দেখানো হচ্ছে'
                : 'আপনার ব্যবসার ধরন অনুযায়ী উপযুক্ত প্ল্যান দেখতে বেছে নিন'}
            </Typography>
          </Box>
          <MuiLink
            component="button"
            type="button"
            onClick={() => setIndustryPickerOpen(true)}
            disabled={isSubmitting}
            sx={{ ...authLinkSx, fontSize: '0.8125rem', whiteSpace: 'nowrap', border: 0, bgcolor: 'transparent', cursor: 'pointer' }}
          >
            {selectedIndustry?.businessTypeUuid ? 'পরিবর্তন' : 'বেছে নিন'}
          </MuiLink>
        </Box>
      )}

      <Dialog
        open={industryPickerOpen}
        onClose={() => setIndustryPickerOpen(false)}
        fullWidth
        maxWidth="md"
        PaperProps={{ sx: { borderRadius: '14px', m: 2, width: 'calc(100% - 32px)' } }}
      >
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pb: 1 }}>
          <Typography sx={{ fontWeight: 700, fontSize: '1.125rem', color: C.ink }}>ব্যবসার ধরন বেছে নিন</Typography>
          <IconButton onClick={() => setIndustryPickerOpen(false)} size="small" aria-label="বন্ধ করুন">
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ pt: 1.5, pb: 2.5 }}>
          <IndustrySelector
            catalog={industryCatalog}
            value={selectedIndustry}
            onChange={handleIndustryChange}
          />
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 2 }}>
            <Button variant="contained" onClick={() => setIndustryPickerOpen(false)}>সম্পন্ন</Button>
          </Box>
        </DialogContent>
      </Dialog>

      <GoogleButton onClick={handleGoogleSignup}>Google দিয়ে রেজিস্টার করুন</GoogleButton>

      <OrDivider>অথবা ইমেইল দিয়ে</OrDivider>

      {(error || authError) && (
        <Alert severity="error" variant="outlined" sx={{ mb: 2.5, borderRadius: '8px', bgcolor: '#fef3f2' }}>
          {error || authError}
        </Alert>
      )}

      <Box component="form" onSubmit={handleSubmit} noValidate sx={{ display: 'grid', gap: 2.25 }}>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2.25 }}>
          <AuthTextField
            fullWidth
            label="নামের প্রথম অংশ"
            name="firstName"
            type="text"
            value={formData.firstName}
            onChange={handleChange}
            required
            disabled={isSubmitting}
            autoComplete="given-name"
            autoFocus
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <PersonIcon />
                </InputAdornment>
              ),
            }}
          />
          <AuthTextField
            fullWidth
            label="নামের শেষ অংশ"
            name="lastName"
            type="text"
            value={formData.lastName}
            onChange={handleChange}
            required
            disabled={isSubmitting}
            autoComplete="family-name"
          />
        </Box>

        <AuthTextField
          fullWidth
          label="ইমেইল ঠিকানা"
          name="email"
          type="email"
          value={formData.email}
          onChange={handleChange}
          required
          disabled={isSubmitting}
          autoComplete="email"
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <MailIcon />
              </InputAdornment>
            ),
          }}
        />

        <AuthTextField
          fullWidth
          label="ফোন নম্বর"
          name="phoneNumber"
          type="tel"
          value={formData.phoneNumber}
          onChange={handleChange}
          required
          disabled={isSubmitting}
          autoComplete="tel-national"
          placeholder="1712345678"
          InputLabelProps={{ shrink: true }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start" sx={{ mr: 1 }}>
                <Select
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  variant="standard"
                  disableUnderline
                  disabled={isSubmitting}
                  inputProps={{ 'aria-label': 'দেশের কোড' }}
                  renderValue={(code) => (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                      <Box
                        component="img"
                        src={flagFor(code)}
                        alt=""
                        sx={{ width: 20, height: 14, borderRadius: '2px', objectFit: 'cover' }}
                      />
                      <Typography sx={{ fontSize: '0.9375rem', fontWeight: 600, color: C.ink }}>{code}</Typography>
                    </Box>
                  )}
                  sx={{
                    pr: 1,
                    borderRight: `1px solid ${C.line}`,
                    '& .MuiSelect-select': { py: 0, pr: '24px !important', bgcolor: 'transparent !important' },
                  }}
                  MenuProps={{ PaperProps: { sx: { maxHeight: 300, borderRadius: '8px', mt: 1 } } }}
                >
                  {COUNTRY_OPTIONS.map((option) => (
                    <MenuItem key={option.code} value={option.code} sx={{ gap: 1.25, fontSize: '0.9rem' }}>
                      <Box
                        component="img"
                        src={option.flag}
                        alt=""
                        sx={{ width: 20, height: 14, borderRadius: '2px', objectFit: 'cover' }}
                      />
                      {option.code}
                    </MenuItem>
                  ))}
                </Select>
              </InputAdornment>
            ),
          }}
        />

        <Box>
          <AuthTextField
            fullWidth
            label="পাসওয়ার্ড"
            name="password"
            type={showPassword ? 'text' : 'password'}
            value={formData.password}
            onChange={handleChange}
            required
            disabled={isSubmitting}
            autoComplete="new-password"
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <LockIcon />
                </InputAdornment>
              ),
              endAdornment: (
                <InputAdornment position="end">
                  <IconButton
                    onClick={() => setShowPassword(!showPassword)}
                    edge="end"
                    disabled={isSubmitting}
                    aria-label={showPassword ? 'পাসওয়ার্ড লুকান' : 'পাসওয়ার্ড দেখুন'}
                  >
                    {showPassword ? <VisibilityOffIcon /> : <VisibilityIcon />}
                  </IconButton>
                </InputAdornment>
              ),
            }}
          />
          <Box sx={{ display: 'flex', gap: 0.75, mt: 1.25 }}>
            {STRENGTH_LEVELS.map((level, i) => (
              <Box
                key={level.label}
                sx={{
                  flex: 1,
                  height: 4,
                  borderRadius: 2,
                  transition: 'background-color 0.2s ease',
                  bgcolor: i < passwordStrength ? strength.color : C.line,
                }}
              />
            ))}
          </Box>
          <Typography sx={{ mt: 0.75, fontSize: '0.8125rem', color: C.muted }}>
            {strength && (
              <>
                পাসওয়ার্ড:{' '}
                <Box component="span" sx={{ fontWeight: 600, color: strength.color }}>
                  {strength.label}
                </Box>
                {' · '}
              </>
            )}
            অন্তত ৮ অক্ষর, বড়-ছোট হাতের অক্ষর ও সংখ্যা ব্যবহার করুন
          </Typography>
        </Box>

        <PrimaryButton type="submit" variant="contained" disabled={isSubmitting || loading} sx={{ mt: 0.5 }}>
          {isSubmitting || loading ? <CircularProgress size={22} color="inherit" /> : 'অ্যাকাউন্ট তৈরি করুন'}
        </PrimaryButton>

        <Typography sx={{ fontSize: '0.8125rem', color: C.muted, textAlign: 'center', lineHeight: 1.6 }}>
          রেজিস্টার করার মাধ্যমে আপনি আমাদের সেবার শর্তাবলী ও গোপনীয়তা নীতিতে সম্মতি দিচ্ছেন।
        </Typography>
      </Box>
    </AuthLayout>
  );
};

export default Registration;
