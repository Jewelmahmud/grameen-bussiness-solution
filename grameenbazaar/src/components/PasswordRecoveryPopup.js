import React, { useState } from 'react';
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
import { Email as EmailIcon, Close as CloseIcon } from '@mui/icons-material';
import { useAuthPopup } from '../contexts/AuthPopupContext';

const GRADIENT = 'linear-gradient(45deg, #5e35b1 30%, #1e88e5 90%)';
const COLORS = {
  primary: '#5e35b1',
  cream: '#faf8f5',
  ink: '#1a1a1a',
  inkLight: '#5c5c5c',
};

const PasswordRecoveryPopup = () => {
  const { recoveryOpen, closePasswordRecoveryPopup, openAuthPopup } = useAuthPopup();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleClose = () => {
    setEmail('');
    setError('');
    setSuccess(false);
    closePasswordRecoveryPopup();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!email.trim()) {
      setError('ইমেইল দিন');
      return;
    }
    if (!/\S+@\S+\.\S+/.test(email)) {
      setError('সঠিক ইমেইল লিখুন');
      return;
    }
    setIsSubmitting(true);
    try {
      // TODO: Replace with your API call, e.g. POST /auth/forgot-password
      // await api.post('/auth/forgot-password', { email: email.trim() });
      await new Promise((r) => setTimeout(r, 800));
      setSuccess(true);
    } catch (err) {
      setError(err?.message || 'কিছু ভুল হয়েছে। আবার চেষ্টা করুন।');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleBackToLogin = () => {
    handleClose();
    openAuthPopup('login');
  };

  return (
    <Dialog
      open={recoveryOpen}
      onClose={handleClose}
      maxWidth="xs"
      fullWidth
      PaperProps={{
        sx: {
          borderRadius: 3,
          overflow: 'hidden',
          boxShadow: `0 24px 48px ${alpha(COLORS.ink, 0.25)}`,
        },
      }}
      slotProps={{ backdrop: { sx: { backgroundColor: 'rgba(0,0,0,0.45)' } } }}
    >
      <DialogContent sx={{ p: 0 }}>
        <Box sx={{ position: 'relative' }}>
          <IconButton
            onClick={handleClose}
            sx={{
              position: 'absolute',
              right: 12,
              top: 12,
              zIndex: 10,
              color: COLORS.inkLight,
              backgroundColor: 'rgba(255,255,255,0.9)',
              '&:hover': { backgroundColor: '#fff' },
            }}
            size="small"
          >
            <CloseIcon />
          </IconButton>

          {/* Header strip with gradient */}
          <Box
            sx={{
              background: GRADIENT,
              py: 3,
              px: 3,
              textAlign: 'center',
            }}
          >
            <Typography variant="h5" sx={{ fontWeight: 700, color: '#fff' }}>
              পাসওয়ার্ড পুনরুদ্ধার
            </Typography>
            <Typography variant="body2" sx={{ color: alpha('#fff', 0.9), mt: 1 }}>
              আপনার ইমেইলে রিসেট লিংক পাঠানো হবে
            </Typography>
          </Box>

          <Box sx={{ px: 3, py: 3, backgroundColor: COLORS.cream }}>
            {success ? (
              <>
                <Alert severity="success" sx={{ mb: 2, borderRadius: 2 }}>
                  চেক করুন: আমরা <strong>{email}</strong> এ একটি লিংক পাঠিয়েছি। ইমেইল না পেলে স্প্যাম ফোল্ডার দেখুন।
                </Alert>
                <Button
                  fullWidth
                  variant="contained"
                  onClick={handleBackToLogin}
                  sx={{
                    py: 1.5,
                    borderRadius: 2,
                    textTransform: 'none',
                    fontWeight: 600,
                    background: GRADIENT,
                    '&:hover': { background: GRADIENT, filter: 'brightness(1.05)' },
                  }}
                >
                  লগইনে ফিরে যান
                </Button>
              </>
            ) : (
              <Box component="form" onSubmit={handleSubmit}>
                {error && (
                  <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }} onClose={() => setError('')}>
                    {error}
                  </Alert>
                )}
                <TextField
                  fullWidth
                  label="ইমেইল"
                  name="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="your@email.com"
                  error={!!error}
                  variant="outlined"
                  sx={{
                    mb: 2,
                    '& .MuiOutlinedInput-root': {
                      borderRadius: 2,
                      backgroundColor: '#fff',
                      '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: COLORS.primary, borderWidth: 2 },
                    },
                    '& .MuiInputLabel-root.Mui-focused': { color: COLORS.primary },
                  }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start" sx={{ color: COLORS.inkLight }}>
                        <EmailIcon fontSize="small" />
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
                    borderRadius: 2,
                    textTransform: 'none',
                    fontWeight: 600,
                    background: GRADIENT,
                    '&:hover': { background: GRADIENT, filter: 'brightness(1.05)' },
                  }}
                >
                  {isSubmitting ? 'পাঠানো হচ্ছে...' : 'রিসেট লিংক পাঠান'}
                </Button>
                <Typography variant="body2" sx={{ mt: 2, textAlign: 'center', color: COLORS.inkLight }}>
                  মনে পড়ে গেছে?{' '}
                  <MuiLink
                    component="button"
                    type="button"
                    variant="body2"
                    onClick={handleBackToLogin}
                    sx={{
                      color: COLORS.primary,
                      fontWeight: 700,
                      textDecoration: 'none',
                      '&:hover': { textDecoration: 'underline' },
                    }}
                  >
                    লগইন করুন
                  </MuiLink>
                </Typography>
              </Box>
            )}
          </Box>
        </Box>
      </DialogContent>
    </Dialog>
  );
};

export default PasswordRecoveryPopup;
