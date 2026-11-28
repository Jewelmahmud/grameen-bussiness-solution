import React, { useEffect, useState } from 'react';
import {
  Alert, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Stack, TextField, Typography,
} from '@mui/material';
import { apiMessage } from '../purchasing/purchaseData';
import { PAYMENT_METHODS, money } from './halkhataData';
import { attendProblem, buildAttendPayload } from './eventData';

const EMPTY = { amount: '', method: 'cash', treat: '', advance: false };

/** A customer came to the halkhata; money taken here is an ordinary due collection. */
const AttendDialog = ({ invitation, onClose, onSaved, api }) => {
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (invitation) { setForm(EMPTY); setError(''); } }, [invitation]);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const problem = invitation ? attendProblem({ ...form, due: invitation.current_due }) : null;
  const due = Number(invitation?.current_due) || 0;

  const submit = async () => {
    setSaving(true);
    setError('');
    try {
      onSaved(await api.attendHalkhata(invitation.invitation_uuid, buildAttendPayload(form)));
    } catch (e) {
      setError(apiMessage(e, 'উপস্থিতি সংরক্ষণ করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={Boolean(invitation)} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>উপস্থিতি ও আদায়</DialogTitle>
      <DialogContent dividers>
        {invitation && (
          <Typography variant="body2" sx={{ mb: 2 }}>
            {invitation.name} · {invitation.phone} · {due < 0 ? 'অগ্রিম জমা আছে' : 'এখন বাকি'} <strong>{money(Math.abs(due))}</strong>
          </Typography>
        )}
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Stack spacing={2}>
          <TextField type="number" label="আদায়ের পরিমাণ (৳)" value={form.amount} onChange={set('amount')}
            inputProps={{ min: 0, step: '0.01' }} helperText="টাকা না দিলে ফাঁকা রাখুন" />
          <FormControlLabel
            control={<Checkbox size="small" checked={form.advance} onChange={(e) => setForm((f) => ({ ...f, advance: e.target.checked }))} />}
            label="অগ্রিম হিসেবে নিন (অতিরিক্ত টাকা জমা থাকবে)"
          />
          <TextField select label="পদ্ধতি" value={form.method} onChange={set('method')} SelectProps={{ native: true }} InputLabelProps={{ shrink: true }}>
            {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </TextField>
          <TextField label="আপ্যায়ন (ঐচ্ছিক)" value={form.treat} onChange={set('treat')} helperText="যেমন মিষ্টির প্যাকেট" />
          {problem && <Alert severity="info">{problem}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>বাতিল</Button>
        <Button variant="contained" onClick={submit} disabled={Boolean(problem) || saving}>সংরক্ষণ করুন</Button>
      </DialogActions>
    </Dialog>
  );
};

export default AttendDialog;
