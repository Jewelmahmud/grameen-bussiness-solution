import React, { useEffect, useState } from 'react';
import {
  Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography,
} from '@mui/material';
import { financeApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { buildWriteOffPayload, money, monthRange, writeOffProblem } from './halkhataData';

/**
 * Write off (part of) an uncollectable customer due as bad debt.
 * Reduces the customer's due and posts Dr Bad Debt / Cr Receivable without adding cash.
 */
const WriteOffDialog = ({ customer, onClose, onSaved, api = financeApi }) => {
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [date, setDate] = useState(monthRange().end);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!customer) return;
    setAmount(Number(customer.due) > 0 ? String(customer.due) : '');
    setReason('');
    setDate(monthRange().end);
    setError('');
  }, [customer]);

  const problem = customer ? writeOffProblem({ amount, due: customer.due, reason }) : null;

  const submit = async () => {
    setSaving(true);
    setError('');
    try {
      const result = await api.writeOffDue(
        buildWriteOffPayload({ customerId: customer.id, amount, reason, date }),
      );
      onSaved(result);
    } catch (e) {
      setError(apiMessage(e, 'বাকি মওকুফ করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={Boolean(customer)} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>অনাদায়ী বাকি মওকুফ</DialogTitle>
      <DialogContent dividers>
        {customer && (
          <Typography variant="body2" sx={{ mb: 1.5 }}>
            {customer.name} · {customer.phone} · মোট বাকি <strong>{money(customer.due)}</strong>
          </Typography>
        )}
        <Alert severity="warning" sx={{ mb: 2 }}>
          মওকুফ করলে গ্রাহকের বাকি কমবে এবং অনাদায়ী পাওনা খরচ হিসেবে হিসাবভুক্ত হবে — ক্যাশ বুকে কোনো নগদ টাকা যোগ হবে না।
        </Alert>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Stack spacing={2}>
          <TextField
            type="number"
            label="মওকুফের পরিমাণ (৳)"
            value={amount}
            inputProps={{ min: 0, step: '0.01' }}
            onChange={(e) => setAmount(e.target.value)}
          />
          <TextField
            required
            multiline
            rows={2}
            label="মওকুফের কারণ"
            placeholder="যেমন: গ্রাহক পলাতক / দীর্ঘদিন অনাদায়ী"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <TextField
            type="date"
            label="তারিখ"
            value={date}
            InputLabelProps={{ shrink: true }}
            onChange={(e) => setDate(e.target.value)}
          />
          {problem && <Alert severity="info">{problem}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>বাতিল</Button>
        <Button variant="contained" color="warning" onClick={submit} disabled={Boolean(problem) || saving}>
          মওকুফ নিশ্চিত করুন
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default WriteOffDialog;
