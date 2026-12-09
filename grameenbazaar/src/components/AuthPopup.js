import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  Box,
  Typography,
  TextField,
  Button,
  Link as MuiLink,
  InputAdornment,
  IconButton,
  Alert,
  alpha,
} from '@mui/material';
import {
  Person as PersonIcon,
  Lock as LockIcon,
  Phone as PhoneIcon,
  Visibility as VisibilityIcon,
  VisibilityOff as VisibilityOffIcon,
  Google as GoogleIcon,
  Facebook as FacebookIcon,
  Close as CloseIcon,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { FEATURES } from '../config/siteInfo';
import { useAuthPopup } from '../contexts/AuthPopupContext';
import { useAuth } from '../contexts/AuthContext';
import { normalizeBdPhone } from '../api/gilab';

const GRADIENT = 'linear-gradient(45deg, #5e35b1 30%, #1e88e5 90%)';
const COLORS = {
  primary: '#5e35b1',
  primaryLight: '#1e88e5',
  cream: '#faf8f5',
  ink: '#1a1a1a',
  inkLight: '#5c5c5c',
};

// GiLab Auth rule: at least 8 characters.
const MIN_PASSWORD = 8;
const EMAIL_RE = /^\S+@\S+\.\S+$/;
const EMPTY_FORM = { identifier: '', email: '', password: '', firstName: '', lastName: '', phone: '', confirmPassword: '' };

const AuthPopup = () => {
  const navigate = useNavigate();
  const { open, initialTab, redirectAfterLogin, closeAuthPopup, openPasswordRecoveryPopup } = useAuthPopup();
  const { login, register: doRegister, verifyPhoneAndLogin, resendCode } = useAuth();

  const [showRegister, setShowRegister] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Phone number waiting for its SMS code, and the password to sign in with afterwards.
  const [verification, setVerification] = useState(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyInfo, setVerifyInfo] = useState('');

  useEffect(() => {
    if (open) {
      setShowRegister(initialTab === 'register');
      setFormData(EMPTY_FORM);
      setErrors({});
      setSubmitError('');
      setVerification(null);
      setVerifyCode('');
      setVerifyInfo('');
    }
  }, [open, initialTab]);

  const handleShowRegister = () => {
    setSubmitError('');
    setErrors({});
    setShowRegister(true);
  };
  const handleShowLogin = () => {
    setSubmitError('');
    setErrors({});
    setShowRegister(false);
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: '' }));
  };

  const validateLogin = () => {
    const newErrors = {};
    const id = formData.identifier.trim();
    if (!id) newErrors.identifier = 'মোবাইল নম্বর বা ইমেইল প্রয়োজন';
    else if (!normalizeBdPhone(id) && !EMAIL_RE.test(id)) newErrors.identifier = 'মোবাইল নম্বর বা ইমেইল সঠিক নয়';
    if (!formData.password) newErrors.password = 'পাসওয়ার্ড প্রয়োজন';
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const validateRegister = () => {
    const newErrors = {};
    if (!formData.firstName.trim()) newErrors.firstName = 'প্রথম নাম প্রয়োজন';
    if (!formData.lastName.trim()) newErrors.lastName = 'শেষের নাম প্রয়োজন';
    if (formData.email && !EMAIL_RE.test(formData.email.trim())) newErrors.email = 'ইমেইল সঠিক নয়';
    if (!formData.phone) newErrors.phone = 'মোবাইল নম্বর প্রয়োজন';
    else if (!normalizeBdPhone(formData.phone)) newErrors.phone = 'সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)';
    if (!formData.password) newErrors.password = 'পাসওয়ার্ড প্রয়োজন';
    else if (formData.password.length < MIN_PASSWORD) newErrors.password = 'পাসওয়ার্ড অন্তত ৮ অক্ষর';
    if (!formData.confirmPassword) newErrors.confirmPassword = 'পাসওয়ার্ড নিশ্চিত করুন';
    else if (formData.password !== formData.confirmPassword) newErrors.confirmPassword = 'পাসওয়ার্ড মিলছে না';
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const finishSignIn = () => {
    if (redirectAfterLogin) navigate(redirectAfterLogin);
    closeAuthPopup({ skipRedirect: true });
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    if (!validateLogin()) return;
    setIsSubmitting(true);
    try {
      await login(formData.identifier.trim(), formData.password);
      finishSignIn();
    } catch (err) {
      const phone = normalizeBdPhone(formData.identifier);
      if (err && err.code === 'VERIFICATION_REQUIRED' && phone) {
        setVerification({ phone, password: formData.password });
      } else {
        setSubmitError(err?.message || 'লগইন ব্যর্থ। আবার চেষ্টা করুন।');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    if (!validateRegister()) return;
    setIsSubmitting(true);
    try {
      const { phone } = await doRegister({
        phone: normalizeBdPhone(formData.phone),
        password: formData.password,
        firstName: formData.firstName.trim(),
        lastName: formData.lastName.trim(),
        email: formData.email.trim(),
      });
      setVerification({ phone, password: formData.password });
    } catch (err) {
      setSubmitError(err?.message || 'রেজিস্ট্রেশন ব্যর্থ।');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifySubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    if (!verifyCode.trim()) {
      setSubmitError('যাচাই কোড লিখুন');
      return;
    }
    setIsSubmitting(true);
    try {
      await verifyPhoneAndLogin({ phone: verification.phone, code: verifyCode.trim(), password: verification.password });
      finishSignIn();
    } catch (err) {
      setSubmitError(err?.message || 'কোড যাচাই করা যায়নি');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResend = async () => {
    setSubmitError('');
    try {
      await resendCode(verification.phone);
      setVerifyInfo('নতুন কোড পাঠানো হয়েছে');
    } catch (err) {
      setSubmitError(err?.message || 'কোড পাঠানো যায়নি');
    }
  };

  const handleGoogleLogin = () => console.log('Google login');
  const handleFacebookLogin = () => console.log('Facebook login');

  const inputSx = {
    mb: 2,
    '& .MuiOutlinedInput-root': {
      borderRadius: 2,
      backgroundColor: '#fff',
      '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: COLORS.primary, borderWidth: 2 },
    },
    '& .MuiInputLabel-root.Mui-focused': { color: COLORS.primary },
  };

  return (
    <Dialog
      open={open}
      onClose={closeAuthPopup}
      maxWidth="md"
      fullWidth
      PaperProps={{
        sx: {
          borderRadius: 3,
          overflow: 'hidden',
          minHeight: 480,
          maxHeight: '90vh',
          boxShadow: `0 24px 48px ${alpha(COLORS.ink, 0.25)}`,
        },
      }}
      slotProps={{ backdrop: { sx: { backgroundColor: 'rgba(0,0,0,0.45)' } } }}
    >
      <DialogContent sx={{ p: 0, overflow: 'hidden', minHeight: 480 }}>
        {/* Close button */}
        <IconButton
          onClick={() => closeAuthPopup()}
          sx={{
            position: 'absolute',
            right: 12,
            top: 12,
            zIndex: 10,
            color: COLORS.inkLight,
            backgroundColor: 'rgba(255,255,255,0.9)',
            '&:hover': { backgroundColor: 'rgba(255,255,255,1)' },
          }}
          size="small"
        >
          <CloseIcon />
        </IconButton>

        {verification ? (
          <Box
            component="form"
            aria-label="যাচাই ফর্ম"
            noValidate
            onSubmit={handleVerifySubmit}
            sx={{ minHeight: 480, display: 'flex', flexDirection: 'column', justifyContent: 'center', px: { xs: 3, sm: 8 }, py: 6, backgroundColor: COLORS.cream }}
          >
            <Typography variant="h5" sx={{ fontWeight: 700, color: COLORS.ink, mb: 1 }}>
              মোবাইল নম্বর যাচাই
            </Typography>
            <Typography variant="body1" sx={{ color: COLORS.inkLight, mb: 3 }}>
              {verification.phone} নম্বরে SMS-এ পাঠানো কোডটি লিখুন।
            </Typography>
            {submitError && (
              <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }} onClose={() => setSubmitError('')}>
                {submitError}
              </Alert>
            )}
            {verifyInfo && (
              <Alert severity="success" sx={{ mb: 2, borderRadius: 2 }}>
                {verifyInfo}
              </Alert>
            )}
            <TextField
              fullWidth
              label="যাচাই কোড"
              name="code"
              value={verifyCode}
              onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
              inputProps={{ inputMode: 'numeric', autoComplete: 'one-time-code' }}
              variant="outlined"
              sx={inputSx}
            />
            <Button
              type="submit"
              fullWidth
              variant="contained"
              size="large"
              disabled={isSubmitting}
              sx={{ py: 1.5, borderRadius: 3, fontWeight: 700, background: GRADIENT, '&:hover': { background: GRADIENT, filter: 'brightness(1.05)' } }}
            >
              {isSubmitting ? 'যাচাই হচ্ছে...' : 'যাচাই করুন'}
            </Button>
            <Button type="button" onClick={handleResend} sx={{ mt: 2, color: COLORS.primary }}>
              আবার কোড পাঠান
            </Button>
          </Box>
        ) : (
        // Sliding container: two full-width views (login | register)
        <Box
          sx={{
            display: 'flex',
            width: '200%',
            minHeight: 480,
            transition: 'transform 0.45s ease-in-out',
            transform: showRegister ? 'translateX(-50%)' : 'translateX(0)',
          }}
        >
          {/* ========== VIEW 1: Login form | Hello Friend CTA ========== */}
          <Box sx={{ flex: '0 0 50%', display: 'flex', flexDirection: 'row', minHeight: 480 }}>
            {/* Left – Login form */}
            <Box
              sx={{
                flex: '0 0 50%',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                px: 4,
                py: 4,
                backgroundColor: COLORS.cream,
              }}
            >
              <Typography variant="h4" sx={{ fontWeight: 700, color: COLORS.ink, mb: 3 }}>
                লগইন
              </Typography>
              <Box sx={{ display: 'flex', gap: 2, mb: 3 }}>
                <IconButton
                  onClick={handleFacebookLogin}
                  sx={{
                    width: 48,
                    height: 48,
                    border: '1px solid',
                    borderColor: alpha(COLORS.ink, 0.2),
                    borderRadius: '50%',
                    backgroundColor: '#fff',
                    color: COLORS.ink,
                    '&:hover': { backgroundColor: alpha('#4267B2', 0.08), color: '#4267B2' },
                  }}
                >
                  <FacebookIcon />
                </IconButton>
                <IconButton
                  onClick={handleGoogleLogin}
                  sx={{
                    width: 48,
                    height: 48,
                    border: '1px solid',
                    borderColor: alpha(COLORS.ink, 0.2),
                    borderRadius: '50%',
                    backgroundColor: '#fff',
                    color: COLORS.ink,
                    '&:hover': { backgroundColor: alpha('#DB4437', 0.08), color: '#DB4437' },
                  }}
                >
                  <GoogleIcon />
                </IconButton>
              </Box>
              <Typography variant="body2" sx={{ color: COLORS.inkLight, mb: 2 }}>
                অথবা আপনার অ্যাকাউন্ট ব্যবহার করুন
              </Typography>
              {submitError && !showRegister && (
                <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }} onClose={() => setSubmitError('')}>
                  {submitError}
                </Alert>
              )}
              <Box component="form" aria-label="লগইন ফর্ম" noValidate onSubmit={handleLoginSubmit}>
                <TextField
                  fullWidth
                  placeholder="মোবাইল নম্বর বা ইমেইল"
                  name="identifier"
                  autoComplete="username"
                  value={formData.identifier}
                  onChange={handleChange}
                  required
                  error={!!errors.identifier}
                  helperText={errors.identifier}
                  variant="outlined"
                  sx={{ ...inputSx, '& .MuiOutlinedInput-root': { backgroundColor: alpha(COLORS.ink, 0.04) } }}
                />
                <TextField
                  fullWidth
                  placeholder="পাসওয়ার্ড"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  value={formData.password}
                  onChange={handleChange}
                  required
                  error={!!errors.password}
                  helperText={errors.password}
                  variant="outlined"
                  sx={inputSx}
                  InputProps={{
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton size="small" onClick={() => setShowPassword(!showPassword)} sx={{ color: COLORS.inkLight }}>
                          {showPassword ? <VisibilityOffIcon /> : <VisibilityIcon />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  }}
                />
                {FEATURES.passwordRecovery && (
                <MuiLink
                  component="button"
                  type="button"
                  variant="body2"
                  onClick={openPasswordRecoveryPopup}
                  sx={{
                    display: 'block',
                    mb: 2,
                    color: COLORS.inkLight,
                    textDecoration: 'none',
                    '&:hover': { textDecoration: 'underline', color: COLORS.primary },
                  }}
                >
                  পাসওয়ার্ড ভুলে গেছেন?
                </MuiLink>
                )}
                <Button
                  type="submit"
                  fullWidth
                  variant="contained"
                  size="large"
                  disabled={isSubmitting}
                  sx={{
                    py: 1.5,
                    fontSize: '1rem',
                    borderRadius: 3,
                    textTransform: 'uppercase',
                    fontWeight: 700,
                    letterSpacing: 1,
                    background: GRADIENT,
                    boxShadow: `0 4px 14px ${alpha(COLORS.primary, 0.4)}`,
                    '&:hover': { background: GRADIENT, filter: 'brightness(1.05)', boxShadow: `0 6px 20px ${alpha(COLORS.primary, 0.5)}` },
                  }}
                >
                  {isSubmitting ? 'লগইন হচ্ছে...' : 'লগইন'}
                </Button>
              </Box>
            </Box>

            {/* Right – Hello Friend CTA */}
            <Box
              sx={{
                flex: '0 0 50%',
                position: 'relative',
                overflow: 'hidden',
              }}
            >
              <Box
                sx={{
                  position: 'absolute',
                  inset: 0,
                  backgroundImage: 'url(/images/login.jpg)',
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                }}
              />
              <Box
                sx={{
                  position: 'absolute',
                  inset: 0,
                  background: GRADIENT,
                  opacity: 0.75,
                }}
              />
              <Box
                sx={{
                  position: 'relative',
                  zIndex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  px: 4,
                  py: 4,
                  minHeight: '100%',
                }}
              >
              <Typography variant="h4" sx={{ fontWeight: 700, color: '#fff', mb: 2, textAlign: 'center' }}>
                গ্রামীন বাজারে স্বাগতম
              </Typography>
              <Typography
                variant="body1"
                sx={{
                  color: alpha('#fff', 0.95),
                  textAlign: 'center',
                  mb: 4,
                  maxWidth: 280,
                  lineHeight: 1.6,
                }}
              >
                আপনার তথ্য দিয়ে রেজিস্টার করুন এবং আমাদের সাথে যাত্রা শুরু করুন
              </Typography>
              <Button
                variant="outlined"
                onClick={handleShowRegister}
                sx={{
                  py: 1.5,
                  px: 4,
                  borderRadius: 3,
                  textTransform: 'uppercase',
                  fontWeight: 700,
                  letterSpacing: 1,
                  border: '2px solid #fff',
                  color: '#fff',
                  '&:hover': {
                    border: '2px solid #fff',
                    backgroundColor: 'rgba(255,255,255,0.15)',
                  },
                }}
              >
                রেজিস্টার
              </Button>
              </Box>
            </Box>
          </Box>

          {/* ========== VIEW 2: Text + Login link | Register form ========== */}
          <Box sx={{ flex: '0 0 50%', display: 'flex', flexDirection: 'row', minHeight: 480 }}>
            {/* Left – “Already have account?” + Login link (gradient panel) */}
            <Box
              sx={{
                flex: '0 0 50%',
                position: 'relative',
                overflow: 'hidden',
              }}
            >
              <Box
                sx={{
                  position: 'absolute',
                  inset: 0,
                  backgroundImage: 'url(/images/login.jpg)',
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                }}
              />
              <Box
                sx={{
                  position: 'absolute',
                  inset: 0,
                  background: GRADIENT,
                  opacity: 0.75,
                }}
              />
              <Box
                sx={{
                  position: 'relative',
                  zIndex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  px: 4,
                  py: 4,
                  minHeight: '100%',
                }}
              >
              <Typography variant="h5" sx={{ fontWeight: 700, color: '#fff', mb: 2, textAlign: 'center' }}>
                ইতিমধ্যে অ্যাকাউন্ট আছে?
              </Typography>
              <Typography
                variant="body1"
                sx={{
                  color: alpha('#fff', 0.95),
                  textAlign: 'center',
                  mb: 4,
                  maxWidth: 260,
                  lineHeight: 1.6,
                }}
              >
                আপনার অ্যাকাউন্টে প্রবেশ করতে এখানে লগইন করুন
              </Typography>
              <Button
                variant="outlined"
                onClick={handleShowLogin}
                sx={{
                  py: 1.5,
                  px: 4,
                  borderRadius: 3,
                  textTransform: 'uppercase',
                  fontWeight: 700,
                  letterSpacing: 1,
                  border: '2px solid #fff',
                  color: '#fff',
                  '&:hover': {
                    border: '2px solid #fff',
                    backgroundColor: 'rgba(255,255,255,0.15)',
                  },
                }}
              >
                লগইন
              </Button>
              </Box>
            </Box>

            {/* Right – Register form */}
            <Box
              sx={{
                flex: '0 0 50%',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                px: 4,
                py: 4,
                backgroundColor: COLORS.cream,
                borderLeft: `1px solid ${alpha(COLORS.primary, 0.15)}`,
              }}
            >
              <Typography variant="h5" sx={{ fontWeight: 700, color: COLORS.ink, mb: 3 }}>
                রেজিস্টার
              </Typography>
              {submitError && showRegister && (
                <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }} onClose={() => setSubmitError('')}>
                  {submitError}
                </Alert>
              )}
              <Box component="form" aria-label="রেজিস্টার ফর্ম" noValidate onSubmit={handleRegisterSubmit}>
                <Box sx={{ display: 'flex', gap: 2, mb: 2 }}>
                  <TextField
                    label="প্রথম নাম"
                    name="firstName"
                    value={formData.firstName}
                    onChange={handleChange}
                    error={!!errors.firstName}
                    helperText={errors.firstName}
                    variant="outlined"
                    sx={{ flex: 1, ...inputSx, mb: 0 }}
                    InputProps={{
                      startAdornment: (
                        <InputAdornment position="start" sx={{ color: COLORS.inkLight }}>
                          <PersonIcon fontSize="small" />
                        </InputAdornment>
                      ),
                    }}
                  />
                  <TextField
                    label="শেষের নাম"
                    name="lastName"
                    value={formData.lastName}
                    onChange={handleChange}
                    error={!!errors.lastName}
                    helperText={errors.lastName}
                    variant="outlined"
                    sx={{ flex: 1, ...inputSx, mb: 0 }}
                    InputProps={{
                      startAdornment: (
                        <InputAdornment position="start" sx={{ color: COLORS.inkLight }}>
                          <PersonIcon fontSize="small" />
                        </InputAdornment>
                      ),
                    }}
                  />
                </Box>
                <TextField
                  fullWidth
                  label="ইমেইল (ঐচ্ছিক)"
                  name="email"
                  type="email"
                  value={formData.email}
                  onChange={handleChange}
                  error={!!errors.email}
                  helperText={errors.email}
                  variant="outlined"
                  sx={inputSx}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start" sx={{ color: COLORS.inkLight }}>
                        <PersonIcon fontSize="small" />
                      </InputAdornment>
                    ),
                  }}
                />
                <TextField
                  fullWidth
                  label="মোবাইল নম্বর"
                  name="phone"
                  type="tel"
                  value={formData.phone}
                  onChange={handleChange}
                  required
                  error={!!errors.phone}
                  helperText={errors.phone}
                  variant="outlined"
                  sx={inputSx}
                  placeholder="01XXXXXXXXX"
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start" sx={{ color: COLORS.inkLight }}>
                        <PhoneIcon fontSize="small" sx={{ mr: 0.5 }} />
                        +880
                      </InputAdornment>
                    ),
                  }}
                />
                <TextField
                  fullWidth
                  label="পাসওয়ার্ড"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  value={formData.password}
                  onChange={handleChange}
                  required
                  error={!!errors.password}
                  helperText={errors.password}
                  variant="outlined"
                  sx={inputSx}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start" sx={{ color: COLORS.inkLight }}>
                        <LockIcon fontSize="small" />
                      </InputAdornment>
                    ),
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton size="small" onClick={() => setShowPassword(!showPassword)} sx={{ color: COLORS.inkLight }}>
                          {showPassword ? <VisibilityOffIcon /> : <VisibilityIcon />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  }}
                />
                <TextField
                  fullWidth
                  label="পাসওয়ার্ড নিশ্চিত করুন"
                  name="confirmPassword"
                  type={showPassword ? 'text' : 'password'}
                  value={formData.confirmPassword}
                  onChange={handleChange}
                  required
                  error={!!errors.confirmPassword}
                  helperText={errors.confirmPassword}
                  variant="outlined"
                  sx={inputSx}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start" sx={{ color: COLORS.inkLight }}>
                        <LockIcon fontSize="small" />
                      </InputAdornment>
                    ),
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          size="small"
                          onClick={() => setShowPassword(!showPassword)}
                          sx={{ color: COLORS.inkLight }}
                          aria-label={showPassword ? 'পাসওয়ার্ড লুকান' : 'পাসওয়ার্ড দেখুন'}
                        >
                          {showPassword ? <VisibilityOffIcon /> : <VisibilityIcon />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  }}
                />
                <Button
                  type="submit"
                  fullWidth
                  variant="contained"
                  size="large"
                  disabled={isSubmitting}
                  sx={{
                    py: 1.5,
                    fontSize: '1rem',
                    borderRadius: 3,
                    textTransform: 'uppercase',
                    fontWeight: 700,
                    letterSpacing: 1,
                    background: GRADIENT,
                    boxShadow: `0 4px 14px ${alpha(COLORS.primary, 0.4)}`,
                    '&:hover': { background: GRADIENT, filter: 'brightness(1.05)' },
                  }}
                >
                  {isSubmitting ? 'রেজিস্টার হচ্ছে...' : 'রেজিস্টার'}
                </Button>
              </Box>
              {FEATURES.passwordRecovery && (
              <MuiLink
                component="button"
                type="button"
                variant="body2"
                onClick={openPasswordRecoveryPopup}
                sx={{
                  display: 'block',
                  mt: 2,
                  textAlign: 'center',
                  color: COLORS.inkLight,
                  textDecoration: 'none',
                  '&:hover': { textDecoration: 'underline', color: COLORS.primary },
                }}
              >
                পাসওয়ার্ড ভুলে গেছেন?
              </MuiLink>
              )}
            </Box>
          </Box>
        </Box>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default AuthPopup;
