import React, { useState } from 'react';
import {
  Box,
  Typography,
  InputAdornment,
  IconButton,
  Alert,
  CircularProgress,
  Checkbox,
  FormControlLabel,
  Link as MuiLink,
} from '@mui/material';
import {
  MailOutline as MailIcon,
  LockOutlined as LockIcon,
  VisibilityOutlined as VisibilityIcon,
  VisibilityOffOutlined as VisibilityOffIcon,
} from '@mui/icons-material';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import AuthLayout, {
  C,
  AuthTextField,
  PrimaryButton,
  GoogleButton,
  OrDivider,
  authLinkSx,
} from '../../components/auth/AuthLayout';

const Login = () => {
  const { t } = useTranslation('auth');
  const navigate = useNavigate();
  const { login, loading, error: authError } = useAuth();
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    rememberMe: true,
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setFormData({
      ...formData,
      [e.target.name]: value,
    });
    if (error) setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setIsSubmitting(true);

    try {
      if (!formData.email || !formData.password) {
        setError(t('login.fillAll'));
        setIsSubmitting(false);
        return;
      }

      const loginResult = await login(formData.email, formData.password);
      // login() already checked the tenant's business and chose the destination (setup or dashboard)
      navigate(loginResult?.redirectTo || '/business/dashboard');
    } catch (err) {
      if (err?.code === 'VERIFICATION_REQUIRED' || err?.statusCode === 401) {
        navigate('/verify', {
          state: { email: formData.email, phone: formData.email, password: formData.password },
        });
        return;
      }
      setError(err.message || authError || t('login.invalidCredentials'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleLogin = () => {
    console.log('Google login clicked');
    // Implement Google login here
  };

  return (
    <AuthLayout
      title={t('login.title')}
      subtitle={t('login.subtitle')}
      headline={t('login.headline')}
      subline={t('login.subline')}
      footer={
        <>
          {t('login.noAccount')}{' '}
          <MuiLink component={Link} to="/register" sx={authLinkSx}>
            {t('login.createAccount')}
          </MuiLink>
        </>
      }
    >
      <GoogleButton onClick={handleGoogleLogin}>Google দিয়ে লগইন করুন</GoogleButton>

      <OrDivider>অথবা ইমেইল দিয়ে</OrDivider>

      {(error || authError) && (
        <Alert severity="error" variant="outlined" sx={{ mb: 2.5, borderRadius: '8px', bgcolor: '#fef3f2' }}>
          {error || authError}
        </Alert>
      )}

      <Box component="form" onSubmit={handleSubmit} noValidate sx={{ display: 'grid', gap: 2.25 }}>
        <AuthTextField
          fullWidth
          label={t('login.emailLabel')}
          name="email"
          type="email"
          value={formData.email}
          onChange={handleChange}
          required
          disabled={isSubmitting}
          autoComplete="email"
          autoFocus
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
          label={t('login.passwordLabel')}
          name="password"
          type={showPassword ? 'text' : 'password'}
          value={formData.password}
          onChange={handleChange}
          required
          disabled={isSubmitting}
          autoComplete="current-password"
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

        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: -0.5 }}>
          <FormControlLabel
            control={
              <Checkbox
                checked={formData.rememberMe}
                onChange={handleChange}
                name="rememberMe"
                size="small"
                sx={{ color: C.lineStrong, '&.Mui-checked': { color: C.brand } }}
              />
            }
            label={<Typography sx={{ fontSize: '0.875rem', color: C.body }}>{t('login.rememberMe')}</Typography>}
          />
          <MuiLink
            href="#"
            onClick={(e) => {
              e.preventDefault();
              console.log('Forgot password clicked');
            }}
            sx={{ ...authLinkSx, fontSize: '0.875rem' }}
          >
            পাসওয়ার্ড ভুলে গেছেন?
          </MuiLink>
        </Box>

        <PrimaryButton type="submit" variant="contained" disabled={isSubmitting || loading}>
          {isSubmitting || loading ? <CircularProgress size={22} color="inherit" /> : t('login.submit')}
        </PrimaryButton>
      </Box>
    </AuthLayout>
  );
};

export default Login;
