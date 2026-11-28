import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Link, Stack, Tab, Table,
  TableBody, TableCell, TableContainer, TableHead, TableRow, Tabs, TextField, Typography,
} from '@mui/material';
import { financeApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { money } from './halkhataData';
import {
  SMS_STATUS, preselected, reminderResultText, smsLink,
} from './reminderData';

/** SMS due reminders: choose customers, check the message, send through the gateway. */
const ReminderDialog = ({ open, onClose, api = financeApi }) => {
  const [tab, setTab] = useState(0);
  const [data, setData] = useState(null);
  const [template, setTemplate] = useState('');
  const [picked, setPicked] = useState([]);
  const [log, setLog] = useState([]);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (text) => {
    setError('');
    try {
      const next = await api.getReminderPreview(text === undefined ? {} : { template: text });
      setData(next);
      setTemplate(next.template || '');
      setPicked(preselected(next.customers));
    } catch (e) {
      setData(null);
      setError(apiMessage(e, 'তাগাদার তালিকা লোড করা যায়নি'));
    }
  }, [api]);

  useEffect(() => {
    if (!open) return;
    setTab(0); setData(null); setResult(null); setLog([]);
    load();
  }, [open, load]);

  useEffect(() => {
    if (!open || tab !== 1) return;
    api.getReminderLog()
      .then((rows) => setLog(Array.isArray(rows) ? rows : []))
      .catch((e) => setError(apiMessage(e, 'পাঠানো বার্তার তালিকা লোড করা যায়নি')));
  }, [open, tab, api]);

  const customers = (data && data.customers) || [];
  const quota = (data && data.quota) || { limit: null, left: null };
  const canSend = Boolean(data && data.configured) && picked.length > 0 && quota.left !== 0 && !busy;
  const toggle = (id) => setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  const send = async () => {
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const sent = await api.sendReminders({ customer_uuids: picked, template: data.template });
      setResult(reminderResultText(sent, customers));
      await load(data.template);
    } catch (e) {
      setError(apiMessage(e, 'এসএমএস পাঠানো যায়নি'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>বাকির তাগাদা (SMS)</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {result && (
          <Alert severity={result.problems.length ? 'warning' : 'success'} sx={{ mb: 2 }} onClose={() => setResult(null)}>
            {result.summary}
            {result.problems.map((p) => <Typography key={p} variant="body2">{p}</Typography>)}
          </Alert>
        )}
        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }}>
          <Tab label="পাঠান" />
          <Tab label="পাঠানো বার্তা" />
        </Tabs>

        {tab === 0 && data && (
          <>
            {!data.configured && (
              <Alert severity="info" sx={{ mb: 2 }}>
                এসএমএস গেটওয়ে সেটআপ করা হয়নি, তাই এখান থেকে পাঠানো যাবে না। প্রতিটি গ্রাহকের পাশের
                “ফোনে পাঠান” দিয়ে নিজের ফোন থেকে পাঠাতে পারেন।
              </Alert>
            )}
            <TextField fullWidth multiline minRows={2} label="বার্তা" value={template} onChange={(e) => setTemplate(e.target.value)}
              helperText="{name} = গ্রাহকের নাম, {business} = দোকানের নাম, {due} = বাকি" />
            <Stack direction="row" spacing={2} alignItems="center" sx={{ my: 1 }}>
              <Button size="small" onClick={() => load(template)} disabled={!template.trim() || template === data.template}>
                বার্তা হালনাগাদ
              </Button>
              {quota.limit !== null && (
                <Typography variant="body2" color="text.secondary">
                  এই মাসে আর {Number(quota.left).toLocaleString('bn-BD')} টি পাঠানো যাবে (সীমা {Number(quota.limit).toLocaleString('bn-BD')})
                </Typography>
              )}
            </Stack>
            {customers.length > 0 && customers[0].message && (
              <Box sx={{ p: 1, mb: 2, bgcolor: 'grey.50', borderRadius: 1 }}>
                <Typography variant="caption" color="text.secondary">নমুনা ({customers[0].segments} টি এসএমএস):</Typography>
                <Typography variant="body2">{customers[0].message}</Typography>
              </Box>
            )}
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell padding="checkbox" /><TableCell>গ্রাহক</TableCell><TableCell>ফোন</TableCell>
                    <TableCell align="right">বাকি</TableCell><TableCell align="right">মেয়াদোত্তীর্ণ</TableCell><TableCell />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {customers.length === 0 && <TableRow><TableCell colSpan={6} align="center">কোনো গ্রাহকের বাকি নেই</TableCell></TableRow>}
                  {customers.map((c) => (
                    <TableRow key={c.customer_uuid}>
                      <TableCell padding="checkbox">
                        <Checkbox size="small" inputProps={{ 'aria-label': `বাছাই: ${c.name}` }}
                          checked={picked.includes(c.customer_uuid)} disabled={!c.phone_ok || c.reminded_today}
                          onChange={() => toggle(c.customer_uuid)} />
                      </TableCell>
                      <TableCell>
                        {c.name}{' '}
                        {c.reminded_today && <Chip size="small" label="আজ পাঠানো হয়েছে" />}
                        {!c.phone_ok && <Chip size="small" color="warning" label="ফোন সঠিক নয়" />}
                      </TableCell>
                      <TableCell>{c.phone}</TableCell>
                      <TableCell align="right">{money(c.due)}</TableCell>
                      <TableCell align="right">{Number(c.overdue) > 0 ? money(c.overdue) : '—'}</TableCell>
                      <TableCell align="right">
                        {c.phone_ok && (
                          <Link href={smsLink(c.phone, c.message)} aria-label={`ফোনে পাঠান: ${c.name}`}>ফোনে পাঠান</Link>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </>
        )}

        {tab === 1 && (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow><TableCell>তারিখ</TableCell><TableCell>গ্রাহক</TableCell><TableCell>বার্তা</TableCell><TableCell>অবস্থা</TableCell></TableRow>
              </TableHead>
              <TableBody>
                {log.length === 0 && <TableRow><TableCell colSpan={4} align="center">এখনো কোনো বার্তা পাঠানো হয়নি</TableCell></TableRow>}
                {log.map((m) => (
                  <TableRow key={m.sms_uuid}>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{m.sent_on}</TableCell>
                    <TableCell>{m.name || m.phone}</TableCell>
                    <TableCell>{m.message}</TableCell>
                    <TableCell>{SMS_STATUS[m.status] || m.status}{m.error ? ` · ${m.error}` : ''}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>বন্ধ করুন</Button>
        {tab === 0 && (
          <Button variant="contained" onClick={send} disabled={!canSend}>
            এসএমএস পাঠান ({picked.length.toLocaleString('bn-BD')})
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};

export default ReminderDialog;
