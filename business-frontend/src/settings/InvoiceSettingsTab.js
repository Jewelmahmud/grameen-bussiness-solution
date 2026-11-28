import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Checkbox, FormControlLabel, IconButton, Paper, Stack, Table, TableBody, TableCell, TableRow,
  TextField, Typography,
} from '@mui/material';
import { Delete as DeleteIcon } from '@mui/icons-material';
import { businessSettingsApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';

export const WEEKDAYS = ['রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'];
const TEXTS = [
  ['invoice_header', 'ইনভয়েসের শিরোনাম লেখা', 2],
  ['invoice_footer', 'ইনভয়েসের নিচের লেখা', 2],
  ['invoice_terms', 'ইনভয়েসের শর্তাবলি', 3],
];

const formOf = (s = {}) => ({
  number_prefix: s.number_prefix || '',
  invoice_header: s.invoice_header || '',
  invoice_footer: s.invoice_footer || '',
  invoice_terms: s.invoice_terms || '',
  weekly_off_days: (s.weekly_off_days || []).map(Number),
});

/** The active business's invoice number and texts, weekly off days, holidays and warehouse branches. */
const InvoiceSettingsTab = ({ api = businessSettingsApi }) => {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(formOf());
  const [holiday, setHoliday] = useState({ date: '', name: '' });
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async ({ keepForm = false } = {}) => {
    try {
      const loaded = await api.get();
      setData(loaded);
      if (!keepForm) setForm(formOf(loaded?.settings));
    } catch (e) {
      setMessage({ severity: 'error', text: apiMessage(e, 'সেটিংস লোড করা যায়নি') });
    }
  }, [api]);

  useEffect(() => { load(); }, [load]);

  const run = async (work, done, fallback, options) => {
    setSaving(true); setMessage(null);
    try {
      await work();
      if (done) setMessage({ severity: 'success', text: done });
      await load(options);
    } catch (e) {
      setMessage({ severity: 'error', text: apiMessage(e, fallback) });
    } finally {
      setSaving(false);
    }
  };

  const save = () => run(() => api.save(form), 'সেটিংস সংরক্ষিত হয়েছে', 'সেটিংস সংরক্ষণ করা যায়নি');
  const addHoliday = () => run(async () => {
    await api.addHoliday({ holiday_date: holiday.date, name: holiday.name.trim() });
    setHoliday({ date: '', name: '' });
  }, 'ছুটি যোগ হয়েছে', 'ছুটি যোগ করা যায়নি', { keepForm: true });

  const toggle = (day) => setForm((f) => ({
    ...f,
    weekly_off_days: f.weekly_off_days.includes(day)
      ? f.weekly_off_days.filter((d) => d !== day)
      : [...f.weekly_off_days, day].sort((a, b) => a - b),
  }));

  return (
    <Stack spacing={2}>
      {message && <Alert severity={message.severity} onClose={() => setMessage(null)}>{message.text}</Alert>}

      <Paper sx={{ p: 2 }}>
        <Typography variant="subtitle1" fontWeight={600} sx={{ mb: 1 }}>ইনভয়েস</Typography>
        <Stack spacing={2}>
          <Box>
            <TextField label="নম্বরের আদ্যক্ষর" value={form.number_prefix} inputProps={{ maxLength: 8 }}
              onChange={(e) => setForm((f) => ({ ...f, number_prefix: e.target.value.toUpperCase() }))} />
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              নতুন ইনভয়েস নম্বর হবে এমন: {form.number_prefix || 'POS'}-261128-12345। প্রধান শাখা ছাড়া অন্য শাখার বিক্রয়ে শাখার কোডও যোগ হবে। আগের নম্বর বদলাবে না।
            </Typography>
          </Box>
          {TEXTS.map(([key, label, rows]) => (
            <TextField key={key} label={label} value={form[key]} multiline minRows={rows}
              onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} />
          ))}
        </Stack>
        <Typography variant="subtitle2" sx={{ mt: 2 }}>সাপ্তাহিক ছুটি</Typography>
        <Stack direction="row" flexWrap="wrap">
          {WEEKDAYS.map((label, day) => (
            <FormControlLabel key={label} label={label}
              control={<Checkbox checked={form.weekly_off_days.includes(day)} onChange={() => toggle(day)} />} />
          ))}
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          ছুটির দিন উপস্থিতি ও বেতনের কর্মদিবসে ধরা হয়। পরিশোধের তারিখ এতে সরে না।
        </Typography>
        <Button variant="contained" onClick={save} disabled={saving || !data}>সেটিংস সংরক্ষণ করুন</Button>
      </Paper>

      <Paper sx={{ p: 2 }}>
        <Typography variant="subtitle1" fontWeight={600} sx={{ mb: 1 }}>ছুটির তালিকা</Typography>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 1 }}>
          <TextField type="date" size="small" label="ছুটির তারিখ" InputLabelProps={{ shrink: true }} value={holiday.date}
            onChange={(e) => setHoliday((h) => ({ ...h, date: e.target.value }))} />
          <TextField size="small" label="ছুটির নাম" value={holiday.name} onChange={(e) => setHoliday((h) => ({ ...h, name: e.target.value }))} />
          <Button variant="outlined" onClick={addHoliday} disabled={saving || !holiday.date || !holiday.name.trim()}>ছুটি যোগ করুন</Button>
        </Stack>
        {data && data.holidays.length === 0 && <Typography variant="body2" color="text.secondary">কোনো ছুটি লেখা নেই</Typography>}
        <Table size="small">
          <TableBody>
            {(data?.holidays || []).map((h) => (
              <TableRow key={h.holiday_uuid}>
                <TableCell>{h.holiday_date}</TableCell>
                <TableCell>{h.name}</TableCell>
                <TableCell align="right">
                  <IconButton size="small" aria-label={`ছুটি মুছুন: ${h.name}`}
                    onClick={() => run(() => api.deleteHoliday(h.holiday_uuid), 'ছুটি মোছা হয়েছে', 'ছুটি মোছা যায়নি', { keepForm: true })}>
                    <DeleteIcon fontSize="small" />
                  </IconButton>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Paper>

      <Paper sx={{ p: 2 }}>
        <Typography variant="subtitle1" fontWeight={600}>কোন গুদাম কোন শাখার</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>গুদামটি থেকে বিক্রয়ের ইনভয়েসে সেই শাখার কোড বসবে।</Typography>
        <Stack spacing={1.5}>
          {(data?.warehouses || []).map((w) => (
            <TextField key={w.warehouse_uuid} select size="small" label={`শাখা: ${w.name}`} value={w.branch_uuid || ''}
              SelectProps={{ native: true }} InputLabelProps={{ shrink: true }} sx={{ maxWidth: 420 }}
              onChange={(e) => run(() => api.setWarehouseBranch(w.warehouse_uuid, e.target.value), 'গুদামের শাখা বদলেছে', 'শাখা বদলানো যায়নি', { keepForm: true })}>
              <option value="">কোনো শাখা নয়</option>
              {(data?.branches || []).map((b) => (
                <option key={b.branch_uuid} value={b.branch_uuid}>{`${b.name} (${b.code})${b.is_main ? ' · প্রধান' : ''}`}</option>
              ))}
            </TextField>
          ))}
        </Stack>
      </Paper>
    </Stack>
  );
};

export default InvoiceSettingsTab;
