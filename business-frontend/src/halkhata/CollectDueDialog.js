import React, { useEffect, useState } from 'react';
import {
  Alert, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Stack, TextField, Typography,
} from '@mui/material';
import { financeApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import {
  PAYMENT_METHODS, buildCollectPayload, collectProblem, money, monthRange,
} from './halkhataData';

/**
 * Collect (part of) a customer's due: starts at everything owed. More than that only as an
 * advance, which the shop holds until the next credit sale uses it.
 */
const CollectDueDialog = ({ customer, onClose, onSaved, api = financeApi }) => {
  const [amount, setAmount] = useState('');
  const [advance, setAdvance] = useState(false);
  const [method, setMethod] = useState('cash');
  const [date, setDate] = useState(monthRange().end);
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!customer) return;
    const owes = Number(customer.due) > 0;
    setAmount(owes ? String(customer.due) : ''); setAdvance(!owes); setMethod('cash'); setDate(monthRange().end);
    setReference(''); setNote(''); setError('');
  }, [customer]);

  const problem = customer ? collectProblem({ amount, due: customer.due, advance }) : null;

  const submit = async () => {
    setSaving(true);
    setError('');
    try {
      const result = await api.collectDue(buildCollectPayload({ customerId: customer.id, amount, method, date, reference, note, advance }));
      onSaved(result);
    } catch (e) {
      setError(apiMessage(e, 'আদায় সংরক্ষণ করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={Boolean(customer)} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{customer && Number(customer.due) <= 0 ? 'অগ্রিম জমা' : 'বাকি আদায়'}</DialogTitle>
      <DialogContent dividers>
        {customer && (
          <Typography variant="body2" sx={{ mb: 2 }}>
            {customer.name} · {customer.phone} · {Number(customer.due) < 0 ? 'অগ্রিম জমা আছে' : 'মোট বাকি'}{' '}
            <strong>{money(Math.abs(Number(customer.due) || 0))}</strong>
          </Typography>
        )}
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Stack spacing={2}>
          <TextField type="number" label="আদায়ের পরিমাণ" value={amount} inputProps={{ min: 0, step: '0.01' }}
            onChange={(e) => setAmount(e.target.value)} />
          <FormControlLabel
            control={<Checkbox size="small" checked={advance} disabled={Boolean(customer) && Number(customer.due) <= 0}
              onChange={(e) => setAdvance(e.target.checked)} />}
            label="অগ্রিম হিসেবে নিন (অতিরিক্ত টাকা জমা থাকবে)"
          />
          <TextField select label="পদ্ধতি" value={method} SelectProps={{ native: true }} InputLabelProps={{ shrink: true }}
            onChange={(e) => setMethod(e.target.value)}>
            {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </TextField>
          <TextField type="date" label="তারিখ" value={date} InputLabelProps={{ shrink: true }} onChange={(e) => setDate(e.target.value)} />
          <TextField label="রেফারেন্স (ঐচ্ছিক)" value={reference} onChange={(e) => setReference(e.target.value)}
            helperText="যেমন বিকাশ ট্রানজেকশন আইডি" />
          <TextField label="নোট (ঐচ্ছিক)" value={note} onChange={(e) => setNote(e.target.value)} />
          {problem && <Alert severity="info">{problem}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>বাতিল</Button>
        <Button variant="contained" onClick={submit} disabled={Boolean(problem) || saving}>আদায় করুন</Button>
      </DialogActions>
    </Dialog>
  );
};

export default CollectDueDialog;
