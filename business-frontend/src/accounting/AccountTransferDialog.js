import React, { useEffect, useState } from 'react';
import {
  Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField,
} from '@mui/material';
import { financeApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';

const todayStr = () => new Date().toISOString().slice(0, 10);

/** Transfer funds between two active Cash/Bank/Asset accounts (e.g. Cash -> Bank). */
const AccountTransferDialog = ({ open, accounts = [], api = financeApi, onClose, onSaved }) => {
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayStr());
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const assetAccounts = accounts.filter((a) => a.type === 'asset' && a.isActive !== false);

  useEffect(() => {
    if (open) {
      setFromId('');
      setToId('');
      setAmount('');
      setDate(todayStr());
      setNote('');
      setError('');
    }
  }, [open]);

  const numericAmount = Number(amount);
  const invalid = !fromId
    || !toId
    || fromId === toId
    || !Number.isFinite(numericAmount)
    || numericAmount <= 0;

  const submit = async () => {
    if (fromId === toId) {
      setError('উৎস ও গন্তব্য অ্যাকাউন্ট আলাদা হতে হবে');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await api.createTransfer({
        from_account_uuid: fromId,
        to_account_uuid: toId,
        amount: numericAmount,
        transfer_date: date,
        description: note.trim() || undefined,
      });
      onSaved();
    } catch (e) {
      setError(apiMessage(e, 'অ্যাকাউন্ট ট্রান্সফার সম্পন্ন হয়নি'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>অ্যাকাউন্ট ট্রান্সফার (নগদ ↔ ব্যাংক)</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {fromId && toId && fromId === toId && (
          <Alert severity="warning" sx={{ mb: 2 }}>উৎস ও গন্তব্য অ্যাকাউন্ট একই হতে পারবে না</Alert>
        )}
        <Stack spacing={2}>
          <TextField
            select
            label="উৎস অ্যাকাউন্ট"
            value={fromId}
            SelectProps={{ native: true }}
            InputLabelProps={{ shrink: true }}
            onChange={(e) => setFromId(e.target.value)}
          >
            <option value="">অ্যাকাউন্ট বেছে নিন</option>
            {assetAccounts.map((a) => (
              <option key={a.id} value={a.id}>{`${a.code} · ${a.displayName}`}</option>
            ))}
          </TextField>

          <TextField
            select
            label="গন্তব্য অ্যাকাউন্ট"
            value={toId}
            SelectProps={{ native: true }}
            InputLabelProps={{ shrink: true }}
            onChange={(e) => setToId(e.target.value)}
          >
            <option value="">অ্যাকাউন্ট বেছে নিন</option>
            {assetAccounts.map((a) => (
              <option key={a.id} value={a.id}>{`${a.code} · ${a.displayName}`}</option>
            ))}
          </TextField>

          <TextField
            type="number"
            label="টাকার পরিমাণ (৳)"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputProps={{ min: 0.01, step: '0.01' }}
          />

          <TextField
            type="date"
            label="তারিখ"
            value={date}
            InputLabelProps={{ shrink: true }}
            onChange={(e) => setDate(e.target.value)}
          />

          <TextField
            label="বিবরণ / নোট"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="যেমন: ব্যাংক জমা বা ক্যাশ উত্তোলন"
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>বাতিল</Button>
        <Button variant="contained" onClick={submit} disabled={invalid || saving}>
          ট্রান্সফার করুন
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default AccountTransferDialog;
