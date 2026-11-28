import React, { useEffect, useState } from 'react';
import {
  Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField,
} from '@mui/material';
import { apiMessage } from '../purchasing/purchaseData';
import {
  PLACEHOLDERS, buildEventPayload, eventForm, eventProblem,
} from './eventData';

/** Create a halkhata, or edit one that is still open. */
const EventDialog = ({ open, event, onClose, onSaved, api }) => {
  const [form, setForm] = useState(eventForm());
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (open) { setForm(eventForm(event)); setError(''); } }, [open, event]);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const problem = eventProblem(form);

  const submit = async () => {
    setSaving(true);
    setError('');
    try {
      const body = buildEventPayload(form);
      const saved = event
        ? await api.updateHalkhataEvent(event.event_uuid, body)
        : await api.createHalkhataEvent(body);
      onSaved(saved);
    } catch (e) {
      setError(apiMessage(e, 'হালখাতা সংরক্ষণ করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{event ? 'হালখাতা সম্পাদনা' : 'নতুন হালখাতা'}</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Stack spacing={2}>
          <TextField label="হালখাতার নাম" value={form.name} onChange={set('name')} />
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField fullWidth type="date" label="তারিখ" value={form.date} onChange={set('date')} InputLabelProps={{ shrink: true }} />
            <TextField fullWidth type="time" label="সময় (ঐচ্ছিক)" value={form.time} onChange={set('time')} InputLabelProps={{ shrink: true }} />
          </Stack>
          <TextField label="স্থান (ঐচ্ছিক)" value={form.venue} onChange={set('venue')} />
          <TextField multiline minRows={2} label="এই হালখাতার নিমন্ত্রণ বার্তা (ঐচ্ছিক)" value={form.message} onChange={set('message')}
            helperText={`ফাঁকা রাখলে সেটিংসের বার্তা যাবে। ${PLACEHOLDERS}`} />
          <TextField type="number" label="আপ্যায়ন বাজেট (৳, ঐচ্ছিক)" value={form.budget} onChange={set('budget')} inputProps={{ min: 0 }} />
          {problem && (form.name || form.date) && <Alert severity="info">{problem}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>বাতিল</Button>
        <Button variant="contained" onClick={submit} disabled={Boolean(problem) || saving}>
          {event ? 'সংরক্ষণ করুন' : 'তৈরি করুন'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default EventDialog;
