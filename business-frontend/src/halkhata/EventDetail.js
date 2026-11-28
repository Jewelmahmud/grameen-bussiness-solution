import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Grid, Link, Paper,
  Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography,
} from '@mui/material';
import { ArrowBack as BackIcon } from '@mui/icons-material';
import { apiMessage } from '../purchasing/purchaseData';
import { money } from './halkhataData';
import { reminderResultText, smsLink } from './reminderData';
import {
  EVENT_STATUS, INVITATION_STATUS, isOpen, nextStatuses, treatEstimate, unsent,
} from './eventData';
import EventDialog from './EventDialog';
import InviteDialog from './InviteDialog';
import AttendDialog from './AttendDialog';

const bn = (n) => Number(n || 0).toLocaleString('bn-BD');

const Stat = ({ label, value }) => (
  <Grid item xs={6} md={3}>
    <Card variant="outlined"><CardContent>
      <Typography variant="caption" color="text.secondary">{label}</Typography>
      <Typography variant="h6">{value}</Typography>
    </CardContent></Card>
  </Grid>
);

/** One halkhata: its invitation list, SMS, attendance and status. */
const EventDetail = ({ eventUuid, onBack, api }) => {
  const [event, setEvent] = useState(null);
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null);
  const [editing, setEditing] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [attending, setAttending] = useState(null);
  const [asking, setAsking] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setEvent(await api.getHalkhataEvent(eventUuid));
    } catch (e) {
      setError(apiMessage(e, 'হালখাতা লোড করা যায়নি'));
    }
  }, [api, eventUuid]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    // only used for the treat estimate; the screen works without it
    api.getHalkhataSettings().then(setSettings).catch(() => setSettings(null));
  }, [api]);

  const run = async (work, failure) => {
    setBusy(true);
    setError('');
    setNotice(null);
    try {
      await work();
      await load();
    } catch (e) {
      setError(apiMessage(e, failure));
    } finally {
      setBusy(false);
    }
  };

  const sendSms = (body) => run(async () => {
    const result = await api.sendHalkhataSms(eventUuid, body);
    const names = event.invitations.map((i) => ({ customer_uuid: i.user_uuid, name: i.name }));
    const text = reminderResultText(result, names);
    setNotice({ severity: text.problems.length ? 'warning' : 'success', text: text.summary, lines: text.problems });
  }, 'এসএমএস পাঠানো যায়নি');

  const changeStatus = () => {
    const status = asking;
    setAsking(null);
    run(() => api.updateHalkhataEvent(eventUuid, { status }), 'অবস্থা বদলানো যায়নি');
  };

  const open = event ? isOpen(event.status) : false;
  const attendable = event && event.status !== 'cancelled';
  const waiting = event ? unsent(event.invitations) : [];
  const estimate = event ? treatEstimate(event, settings) : 0;

  return (
    <Box>
      <Button startIcon={<BackIcon />} onClick={onBack} sx={{ mb: 1 }}>তালিকায় ফিরুন</Button>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {notice && (
        <Alert severity={notice.severity} sx={{ mb: 2 }} onClose={() => setNotice(null)}>
          {notice.text}
          {(notice.lines || []).map((line) => <Typography key={line} variant="body2">{line}</Typography>)}
        </Alert>
      )}
      {event && (
        <>
          <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={2} sx={{ mb: 2 }}>
            <Box>
              <Typography variant="h6" fontWeight={700}>
                {event.event_name} <Chip size="small" color={EVENT_STATUS[event.status]?.color} label={EVENT_STATUS[event.status]?.label || event.status} />
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {[event.event_date, String(event.event_time || '').slice(0, 5), event.venue].filter(Boolean).join(' · ')}
              </Typography>
            </Box>
            {open && (
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                <Button variant="contained" onClick={() => setInviting(true)}>গ্রাহক আমন্ত্রণ</Button>
                <Button variant="outlined" onClick={() => sendSms({})} disabled={busy || !event.sms_configured || waiting.length === 0}>
                  এসএমএস পাঠান ({bn(waiting.length)})
                </Button>
                <Button variant="outlined" onClick={() => setEditing(true)}>সম্পাদনা</Button>
                {nextStatuses(event.status).map((s) => (
                  <Button key={s} color={s === 'cancelled' ? 'error' : 'primary'} onClick={() => setAsking(s)} disabled={busy}>
                    {EVENT_STATUS[s].action}
                  </Button>
                ))}
              </Stack>
            )}
          </Stack>

          <Grid container spacing={2} sx={{ mb: 2 }}>
            <Stat label="আমন্ত্রিত" value={bn(event.invited)} />
            <Stat label="উপস্থিত" value={bn(event.attended)} />
            <Stat label="আদায়" value={money(event.collected)} />
            <Stat label="আপ্যায়ন বাজেট" value={Number(event.treat_budget) > 0 ? money(event.treat_budget) : '—'} />
          </Grid>
          {estimate > 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              সেটিংসের প্রতি জনের বাজেট ধরে আনুমানিক আপ্যায়ন খরচ {money(estimate)}
            </Typography>
          )}
          {open && !event.sms_configured && (
            <Alert severity="info" sx={{ mb: 2 }}>
              এসএমএস গেটওয়ে সেটআপ করা হয়নি, তাই এখান থেকে পাঠানো যাবে না। প্রতিটি গ্রাহকের পাশের “ফোনে পাঠান” দিয়ে
              নিজের ফোন থেকে পাঠাতে পারেন।
            </Alert>
          )}

          <TableContainer component={Paper}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>গ্রাহক</TableCell><TableCell>ফোন</TableCell><TableCell>কোড</TableCell>
                  <TableCell align="right">আমন্ত্রণের সময় বাকি</TableCell><TableCell align="right">এখন বাকি</TableCell>
                  <TableCell>অবস্থা</TableCell><TableCell align="right">দিলেন</TableCell><TableCell />
                </TableRow>
              </TableHead>
              <TableBody>
                {event.invitations.length === 0 && (
                  <TableRow><TableCell colSpan={8} align="center">এখনো কাউকে আমন্ত্রণ করা হয়নি</TableCell></TableRow>
                )}
                {event.invitations.map((i) => (
                  <TableRow key={i.invitation_uuid}>
                    <TableCell>{i.name || 'নাম নেই'}</TableCell>
                    <TableCell>{i.phone}</TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{i.invitation_code}</TableCell>
                    <TableCell align="right">{money(i.due_at_invite)}</TableCell>
                    <TableCell align="right">{money(i.current_due)}</TableCell>
                    <TableCell>
                      {INVITATION_STATUS[i.status] || i.status}
                      {i.sent_at ? <Chip size="small" sx={{ ml: 0.5 }} label="এসএমএস গেছে" /> : null}
                      {i.treat_received ? <Typography variant="caption" display="block">{i.treat_received}</Typography> : null}
                    </TableCell>
                    <TableCell align="right">{i.status === 'attended' ? money(i.amount_paid) : '—'}</TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                      {attendable && i.status === 'pending' && (
                        <Button size="small" aria-label={`উপস্থিত: ${i.name}`} onClick={() => setAttending(i)}>উপস্থিত</Button>
                      )}
                      {open && i.status === 'pending' && i.sent_at && event.sms_configured && (
                        <Button size="small" aria-label={`আবার পাঠান: ${i.name}`} disabled={busy}
                          onClick={() => sendSms({ customer_uuids: [i.user_uuid] })}>আবার পাঠান</Button>
                      )}
                      {open && i.status === 'pending' && smsLink(i.phone, i.message) && (
                        <Link href={smsLink(i.phone, i.message)} aria-label={`ফোনে পাঠান: ${i.name}`} variant="body2" sx={{ ml: 1 }}>ফোনে পাঠান</Link>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      )}

      <EventDialog open={editing} event={event} api={api} onClose={() => setEditing(false)}
        onSaved={() => { setEditing(false); load(); }} />
      <InviteDialog open={inviting} event={event} api={api} onClose={() => setInviting(false)}
        onInvited={(result) => {
          setInviting(false);
          const skipped = (result?.skipped || []).length;
          setNotice({
            severity: 'success',
            text: `${bn(result?.invited)} জনকে আমন্ত্রণ করা হয়েছে${skipped ? `; ${bn(skipped)} জন বাদ পড়েছেন` : ''}`,
          });
          load();
        }} />
      <AttendDialog invitation={attending} api={api} onClose={() => setAttending(null)}
        onSaved={(result) => {
          setAttending(null);
          const paid = Number(result?.amount_paid) || 0;
          setNotice({
            severity: 'success',
            text: paid > 0
              ? `উপস্থিতি লেখা হয়েছে; আদায় ${money(paid)}${result.payment_number ? ` (${result.payment_number})` : ''}`
              : 'উপস্থিতি লেখা হয়েছে',
          });
          load();
        }} />
      <Dialog open={Boolean(asking)} onClose={() => setAsking(null)} maxWidth="xs" fullWidth>
        <DialogTitle>{asking ? `হালখাতা ${EVENT_STATUS[asking].action}?` : ''}</DialogTitle>
        <DialogContent dividers>
          <Typography variant="body2">
            {asking === 'active'
              ? 'হালখাতা চলছে হিসেবে চিহ্নিত হবে।'
              : 'শেষ বা বাতিল করা হালখাতা আর বদলানো যাবে না।'}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAsking(null)}>না</Button>
          <Button variant="contained" color={asking === 'cancelled' ? 'error' : 'primary'} onClick={changeStatus}>হ্যাঁ</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default EventDetail;
