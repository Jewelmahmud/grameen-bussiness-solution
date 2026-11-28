import React, { useEffect, useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from '@mui/material';
import { purchasingApi } from '../services/ErpApiService';
import { PAYMENT_METHODS, apiMessage, buildPaymentPayload } from './purchaseData';
import { formatMoney } from '../utils/format';

/** Pay the supplier against an order: starts at everything still owed, never above it. */
const PayPurchaseDialog = ({ open, po, onClose, onPaid, api = purchasingApi }) => {
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('cash');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !po) return;
    setAmount(po.payable); setMethod('cash'); setReference(''); setNotes(''); setError('');
  }, [open, po]);

  const changeAmount = (value) => {
    if (value === '') { setAmount(''); return; }
    setAmount(Math.min(po.payable, Math.max(0, Number(value) || 0)));
  };

  const submit = async () => {
    setSaving(true);
    setError('');
    try {
      onPaid(await api.payPurchaseOrder(po.id, buildPaymentPayload({ amount, method, reference, notes })));
    } catch (e) {
      setError(apiMessage(e, 'পেমেন্ট করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>সরবরাহকারীকে পেমেন্ট{po ? ` - ${po.number}` : ''}</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {po && (
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            মোট {formatMoney(po.total)} · পরিশোধ {formatMoney(po.paid)} · বাকি {formatMoney(po.payable)}
          </Typography>
        )}
        <Stack spacing={2}>
          <TextField type="number" label="পরিমাণ" value={amount} inputProps={{ min: 0, max: po ? po.payable : undefined }}
            onChange={(e) => changeAmount(e.target.value)} />
          <TextField select label="পদ্ধতি" value={method} SelectProps={{ native: true }} InputLabelProps={{ shrink: true }}
            onChange={(e) => setMethod(e.target.value)}>
            {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </TextField>
          <TextField label="ট্রানজেকশন / রেফারেন্স" value={reference} onChange={(e) => setReference(e.target.value)} />
          <TextField label="নোট" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>বাতিল</Button>
        <Button variant="contained" onClick={submit} disabled={!(Number(amount) > 0) || saving}>পেমেন্ট করুন</Button>
      </DialogActions>
    </Dialog>
  );
};

export default PayPurchaseDialog;
