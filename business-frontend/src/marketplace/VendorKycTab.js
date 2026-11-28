import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import VerifiedUserIcon from '@mui/icons-material/VerifiedUser';
import { marketplaceSellerApi } from '../services/ErpApiService';
import {
  buildKycPayload,
  KYC_STATUS_COLORS,
  KYC_STATUS_LABELS,
  normalizeVendorKyc,
  PAYOUT_METHOD_LABELS,
  PAYOUT_SCHEDULE_LABELS,
} from './marketplaceData';

export default function VendorKycTab({ api = marketplaceSellerApi }) {
  const [form, setForm] = useState(normalizeVendorKyc({}));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadKyc = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getKyc();
      setForm(normalizeVendorKyc(data || {}));
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'KYC তথ্য লোড করা যায়নি');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    loadKyc();
  }, [loadKyc]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const updated = await api.submitKyc(buildKycPayload(form));
      setForm((prev) => normalizeVendorKyc({ ...prev, ...updated }));
      setNotice('ভেন্ডর KYC ও পেআউট তথ্য যাচাইয়ের জন্য জমা দেওয়া হয়েছে');
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'KYC তথ্য জমা দেওয়া যায়নি');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <Box sx={{ p: 4, textAlign: 'center' }}><CircularProgress size={28} /></Box>;
  }

  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, md: 3 } }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1.5} sx={{ mb: 2.5 }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <VerifiedUserIcon color="primary" />
          <Typography variant="h6" fontWeight={700}>ভেন্ডর KYC ও পেআউট সেটিংস</Typography>
        </Stack>
        <Chip
          label={KYC_STATUS_LABELS[form.verification_status] || form.verification_status}
          color={KYC_STATUS_COLORS[form.verification_status] || 'default'}
        />
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }}>{notice}</Alert>}
      {form.migration_pending && (
        <Alert severity="info" sx={{ mb: 2 }}>
          ডাটাবেস মাইগ্রেশন 033 (vendor_kyc) এখনো প্রয়োগ হয়নি; প্রয়োগের পর KYC জমা দেওয়া যাবে।
        </Alert>
      )}
      {form.rejection_reason && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          পূর্ববর্তী প্রত্যাখ্যানের কারণ: {form.rejection_reason}
        </Alert>
      )}

      <Box component="form" onSubmit={handleSubmit}>
        <Grid container spacing={2}>
          <Grid item xs={12} sm={6}>
            <TextField
              label="জাতীয় পরিচয়পত্র (NID নম্বর) *"
              value={form.nid_number}
              onChange={(e) => setForm((f) => ({ ...f, nid_number: e.target.value }))}
              placeholder="১০, ১৩ বা ১৭ সংখ্যার NID"
              required
              fullWidth
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField
              label="ট্রেড লাইসেন্স নম্বর"
              value={form.trade_license}
              onChange={(e) => setForm((f) => ({ ...f, trade_license: e.target.value }))}
              fullWidth
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField
              label="TIN নম্বর (ঐচ্ছিক)"
              value={form.tin_number}
              onChange={(e) => setForm((f) => ({ ...f, tin_number: e.target.value }))}
              fullWidth
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <FormControl fullWidth>
              <InputLabel>পেআউট সময়সূচী</InputLabel>
              <Select
                label="পেআউট সময়সূচী"
                value={form.payout_schedule}
                onChange={(e) => setForm((f) => ({ ...f, payout_schedule: e.target.value }))}
              >
                {Object.entries(PAYOUT_SCHEDULE_LABELS).map(([k, label]) => (
                  <MenuItem key={k} value={k}>{label}</MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} sm={6}>
            <FormControl fullWidth>
              <InputLabel>পেআউট মাধ্যম *</InputLabel>
              <Select
                label="পেআউট মাধ্যম *"
                value={form.payout_method}
                onChange={(e) => setForm((f) => ({ ...f, payout_method: e.target.value }))}
              >
                {Object.entries(PAYOUT_METHOD_LABELS).map(([k, label]) => (
                  <MenuItem key={k} value={k}>{label}</MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField
              label={form.payout_method === 'bank' ? 'ব্যাংক অ্যাকাউন্ট নম্বর *' : 'মোবাইল পেআউট নম্বর *'}
              value={form.payout_account}
              onChange={(e) => setForm((f) => ({ ...f, payout_account: e.target.value }))}
              placeholder={form.payout_method === 'bank' ? 'অ্যাকাউন্ট নম্বর' : '01XXXXXXXXX'}
              required
              fullWidth
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField
              label="অ্যাকাউন্টধারীর নাম"
              value={form.payout_account_name}
              onChange={(e) => setForm((f) => ({ ...f, payout_account_name: e.target.value }))}
              fullWidth
            />
          </Grid>
          {form.payout_method === 'bank' && (
            <Grid item xs={12} sm={6}>
              <TextField
                label="ব্যাংকের নাম *"
                value={form.payout_bank_name}
                onChange={(e) => setForm((f) => ({ ...f, payout_bank_name: e.target.value }))}
                required
                fullWidth
              />
            </Grid>
          )}
        </Grid>

        <Stack direction="row" justifyContent="flex-end" sx={{ mt: 3 }}>
          <Button
            type="submit"
            variant="contained"
            disabled={saving || form.migration_pending || form.verification_status === 'suspended'}
          >
            {saving ? 'জমা হচ্ছে...' : 'KYC যাচাইয়ের জন্য জমা দিন'}
          </Button>
        </Stack>
      </Box>
    </Paper>
  );
}
