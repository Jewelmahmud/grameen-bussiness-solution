import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Grid,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import AccountBalanceWalletIcon from '@mui/icons-material/AccountBalanceWallet';
import { marketplaceSellerApi } from '../services/ErpApiService';
import {
  KYC_STATUS_COLORS,
  KYC_STATUS_LABELS,
  PAYOUT_METHOD_LABELS,
  PAYOUT_SCHEDULE_LABELS,
} from './marketplaceData';

export default function VendorWalletTab({ api = marketplaceSellerApi }) {
  const [wallet, setWallet] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await api.getWallet();
        if (active) setWallet(data);
      } catch (err) {
        if (active) setError(err?.response?.data?.message || err?.message || 'ওয়ালেট তথ্য লোড করা যায়নি');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [api]);

  if (loading) return <Box sx={{ p: 4, textAlign: 'center' }}><CircularProgress size={28} /></Box>;
  if (error) return <Alert severity="error">{error}</Alert>;

  const cfg = wallet?.payout_config;

  return (
    <Box>
      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid item xs={6} sm={3}>
          <Card variant="outlined"><CardContent>
            <Typography variant="caption" color="text.secondary">মোট অনলাইন বিক্রি</Typography>
            <Typography variant="h6" fontWeight={700}>৳{Number(wallet?.gross_sales || 0).toLocaleString('bn-BD')}</Typography>
          </CardContent></Card>
        </Grid>
        <Grid item xs={6} sm={3}>
          <Card variant="outlined"><CardContent>
            <Typography variant="caption" color="text.secondary">প্ল্যাটফর্ম কমিশন (৫%)</Typography>
            <Typography variant="h6" fontWeight={700} color="warning.main">৳{Number(wallet?.total_commission || 0).toLocaleString('bn-BD')}</Typography>
          </CardContent></Card>
        </Grid>
        <Grid item xs={6} sm={3}>
          <Card variant="outlined"><CardContent>
            <Typography variant="caption" color="text.secondary">সম্পন্ন আয় (উত্তোলনযোগ্য)</Typography>
            <Typography variant="h6" fontWeight={700} color="success.main">৳{Number(wallet?.net_earnings || 0).toLocaleString('bn-BD')}</Typography>
          </CardContent></Card>
        </Grid>
        <Grid item xs={6} sm={3}>
          <Card variant="outlined"><CardContent>
            <Typography variant="caption" color="text.secondary">অপেক্ষমাণ আয় (চলমান অর্ডার)</Typography>
            <Typography variant="h6" fontWeight={700}>৳{Number(wallet?.pending_earnings || 0).toLocaleString('bn-BD')}</Typography>
          </CardContent></Card>
        </Grid>
      </Grid>

      <Paper variant="outlined" sx={{ p: 2.5 }}>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
          <AccountBalanceWalletIcon color="primary" />
          <Typography variant="h6" fontWeight={700}>পেআউট অ্যাকাউন্ট</Typography>
        </Stack>
        {!cfg ? (
          <Alert severity="info">
            এখনো পেআউট অ্যাকাউন্ট সেট করা হয়নি। &quot;ভেন্ডর KYC ও পেআউট&quot; ট্যাব থেকে আপনার বিকাশ/নগদ/ব্যাংক তথ্য জমা দিন।
          </Alert>
        ) : (
          <Stack spacing={1}>
            <Typography>
              <strong>মাধ্যম:</strong> {PAYOUT_METHOD_LABELS[cfg.payout_method] || cfg.payout_method} — {cfg.payout_account}
            </Typography>
            <Typography>
              <strong>সময়সূচী:</strong> {PAYOUT_SCHEDULE_LABELS[cfg.payout_schedule] || cfg.payout_schedule}
            </Typography>
            <Stack direction="row" spacing={1} alignItems="center">
              <Typography><strong>KYC স্ট্যাটাস:</strong></Typography>
              <Chip
                size="small"
                label={KYC_STATUS_LABELS[cfg.verification_status] || cfg.verification_status}
                color={KYC_STATUS_COLORS[cfg.verification_status] || 'default'}
              />
            </Stack>
          </Stack>
        )}
      </Paper>
    </Box>
  );
}
