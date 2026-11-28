import React, { useEffect, useState } from 'react';
import {
  Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField,
} from '@mui/material';
import { purchasingApi } from '../services/ErpApiService';
import { PAYMENT_METHODS } from '../finance/financeData';
import { apiMessage } from './purchaseData';

/** Money paid to a supplier before the goods; it can later be used against a purchase order. */
const SupplierAdvanceDialog = ({ open, onClose, onSaved, api = purchasingApi }) => {
  const [suppliers, setSuppliers] = useState([]);
  const [supplier, setSupplier] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('cash');
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    setSupplier(''); setAmount(''); setMethod('cash'); setReference(''); setError('');
    api.listSuppliers({ limit: 200 })
      .then((data) => { if (alive) setSuppliers((data && data.items) || []); })
      .catch((e) => { if (alive) setError(apiMessage(e, 'সরবরাহকারীর তালিকা লোড করা যায়নি')); });
    return () => { alive = false; };
  }, [open, api]);

  const ready = Boolean(supplier) && Number(amount) > 0;

  const submit = async () => {
    setSaving(true);
    setError('');
    try {
      const body = { amount: Number(amount), method };
      if (reference.trim()) body.transaction_id = reference.trim();
      onSaved(await api.paySupplierAdvance(supplier, body));
    } catch (e) {
      setError(apiMessage(e, 'অগ্রিম সংরক্ষণ করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>সরবরাহকারীকে অগ্রিম</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Stack spacing={2}>
          <TextField select label="সরবরাহকারী" value={supplier} SelectProps={{ native: true }} InputLabelProps={{ shrink: true }}
            onChange={(e) => setSupplier(e.target.value)}>
            <option value="">নির্বাচন করুন</option>
            {suppliers.map((s) => <option key={s.supplier_uuid} value={s.supplier_uuid}>{s.name}</option>)}
          </TextField>
          <TextField type="number" label="পরিমাণ" value={amount} inputProps={{ min: 0, step: '0.01' }}
            onChange={(e) => setAmount(e.target.value)} />
          <TextField select label="পদ্ধতি" value={method} SelectProps={{ native: true }} InputLabelProps={{ shrink: true }}
            onChange={(e) => setMethod(e.target.value)}>
            {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </TextField>
          <TextField label="রেফারেন্স (ঐচ্ছিক)" value={reference} onChange={(e) => setReference(e.target.value)} />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>বাতিল</Button>
        <Button variant="contained" onClick={submit} disabled={!ready || saving}>অগ্রিম দিন</Button>
      </DialogActions>
    </Dialog>
  );
};

export default SupplierAdvanceDialog;
