import React, { useEffect, useState } from 'react';
import {
  Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography,
} from '@mui/material';
import { financeApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import {
  ACCOUNT_TYPES, accountProblem, buildAccountPayload, canHaveOpening, typeLabel,
} from './accountingData';

/** Add an account of the tenant's own (the default chart is created separately). */
export const AccountDialog = ({ open, onClose, onSaved, api = financeApi }) => {
  const [form, setForm] = useState({ code: '', name: '', nameBn: '', type: '', opening: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) { setForm({ code: '', name: '', nameBn: '', type: '', opening: '' }); setError(''); }
  }, [open]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const withOpening = canHaveOpening({ type: form.type });
  const values = withOpening ? form : { ...form, opening: '' };
  const problem = accountProblem(values);

  const submit = async () => {
    setSaving(true);
    setError('');
    try {
      await api.createAccount(buildAccountPayload(values));
      onSaved();
    } catch (e) {
      setError(apiMessage(e, 'অ্যাকাউন্ট যোগ করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>নতুন অ্যাকাউন্ট</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Stack spacing={2}>
          <TextField label="কোড" value={form.code} onChange={set('code')} helperText="যেমন 1300 (প্রতিটি অ্যাকাউন্টের আলাদা কোড)" />
          <TextField label="নাম (ইংরেজি)" value={form.name} onChange={set('name')} />
          <TextField label="নাম (বাংলা)" value={form.nameBn} onChange={set('nameBn')} />
          <TextField select label="ধরন" value={form.type} SelectProps={{ native: true }} InputLabelProps={{ shrink: true }} onChange={set('type')}>
            <option value="">ধরন বেছে নিন</option>
            {ACCOUNT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </TextField>
          {withOpening && (
            <TextField type="number" label="প্রারম্ভিক জের (৳)" value={form.opening} onChange={set('opening')}
              helperText="হিসাব শুরুর দিনে এই অ্যাকাউন্টে যা ছিল; অন্য দিকটি মালিকের মূলধনে যায়" />
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>বাতিল</Button>
        <Button variant="contained" onClick={submit} disabled={Boolean(problem) || saving}>অ্যাকাউন্ট যোগ করুন</Button>
      </DialogActions>
    </Dialog>
  );
};

/** Opening balance of one asset or liability account (only before it has ledger entries; the server checks). */
export const OpeningBalanceDialog = ({ account, onClose, onSaved, api = financeApi }) => {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (account) { setValue(String(account.opening || 0)); setError(''); }
  }, [account]);

  const valid = String(value).trim() !== '' && Number.isFinite(Number(value));

  const submit = async () => {
    setSaving(true);
    setError('');
    try {
      await api.setOpeningBalance(account.id, Number(value));
      onSaved();
    } catch (e) {
      setError(apiMessage(e, 'প্রারম্ভিক জের সংরক্ষণ করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={Boolean(account)} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>প্রারম্ভিক জের</DialogTitle>
      <DialogContent dividers>
        {account && (
          <Typography variant="body2" sx={{ mb: 2 }}>
            {account.code} · {account.displayName} ({typeLabel(account.type)})
          </Typography>
        )}
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <TextField fullWidth type="number" label="প্রারম্ভিক জের (৳)" value={value} onChange={(e) => setValue(e.target.value)}
          helperText="অ্যাকাউন্টে লেনদেন শুরুর আগেই শুধু বদলানো যায়" />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>বাতিল</Button>
        <Button variant="contained" onClick={submit} disabled={!valid || saving}>সংরক্ষণ</Button>
      </DialogActions>
    </Dialog>
  );
};
