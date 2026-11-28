import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Chip, Dialog, DialogActions, DialogContent,
  DialogTitle, MenuItem, Stack, Tab, Table, TableBody, TableCell, TableHead,
  TableRow, Tabs, TextField, Typography,
} from '@mui/material';
import { appointmentApi, recurringApi } from '../services/ErpApiService';

const fmtMoney = (n) => `৳${Number(n || 0).toLocaleString('bn-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const AppointmentsRecurringPage = ({ aApi = appointmentApi, rApi = recurringApi }) => {
  const [tab, setTab] = useState(0);
  const [bookings, setBookings] = useState([]);
  const [plans, setPlans] = useState([]);
  const [subs, setSubs] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [dlg, setDlg] = useState('');
  const [bkForm, setBkForm] = useState({ customer_name: '', customer_phone: '', service_name: '', staff_name: '', time_slot: '', fee: '0' });
  const [planForm, setPlanForm] = useState({ name: '', billing_interval: 'monthly', amount: '' });
  const [subForm, setSubForm] = useState({ plan_uuid: '', customer_name: '', customer_phone: '' });

  const loadAll = useCallback(async () => {
    setError('');
    try {
      const [b, p, s, i] = await Promise.all([
        aApi.listBookings().catch(() => []),
        rApi.listPlans().catch(() => []),
        rApi.listSubscriptions().catch(() => []),
        rApi.listInvoices().catch(() => []),
      ]);
      setBookings(Array.isArray(b) ? b : []);
      setPlans(Array.isArray(p) ? p : []);
      setSubs(Array.isArray(s) ? s : []);
      setInvoices(Array.isArray(i) ? i : []);
    } catch (e) { setError(e?.response?.data?.message || e?.message || 'তথ্য লোড ব্যর্থ'); }
  }, [aApi, rApi]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const act = async (fn, msg) => {
    setError('');
    try { await fn(); setDlg(''); setNotice(msg); await loadAll(); }
    catch (e) { setError(e?.response?.data?.message || e?.message || 'অপারেশন ব্যর্থ'); }
  };

  return (
    <Box sx={{ p: { xs: 1, md: 3 } }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} sx={{ mb: 2 }}>
        <Typography variant="h5" fontWeight={700}>অ্যাপয়েন্টমেন্ট ও রিকারিং বিলিং</Typography>
        <Stack direction="row" spacing={1}>
          <Button variant="contained" onClick={() => setDlg('booking')}>নতুন বুকিং</Button>
          <Button variant="outlined" onClick={() => setDlg('plan')}>নতুন প্ল্যান</Button>
          <Button variant="outlined" onClick={() => setDlg('sub')}>নতুন সাবস্ক্রিপশন</Button>
        </Stack>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}

      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }}>
        <Tab label={`অ্যাপয়েন্টমেন্ট ও সিরিয়াল (${bookings.length})`} />
        <Tab label={`সাবস্ক্রিপশন (${subs.length})`} />
        <Tab label={`রিকারিং বিল (${invoices.length})`} />
      </Tabs>

      {tab === 0 && (
        <Card variant="outlined"><CardContent>
          <Table size="small">
            <TableHead><TableRow><TableCell>টোকেন</TableCell><TableCell>গ্রাহক</TableCell><TableCell>সেবা</TableCell><TableCell>তারিখ ও সময়</TableCell><TableCell align="right">ফি</TableCell><TableCell>স্ট্যাটাস</TableCell><TableCell align="right">অ্যাকশন</TableCell></TableRow></TableHead>
            <TableBody>
              {bookings.length === 0 ? <TableRow><TableCell colSpan={7} align="center">কোনো বুকিং নেই</TableCell></TableRow> : bookings.map((b) => (
                <TableRow key={b.booking_uuid}>
                  <TableCell><strong>{b.token_number}</strong></TableCell><TableCell>{b.customer_name}</TableCell>
                  <TableCell>{b.service_name}</TableCell><TableCell>{b.booking_date} {b.time_slot || ''}</TableCell>
                  <TableCell align="right">{fmtMoney(b.fee)}</TableCell>
                  <TableCell><Chip size="small" label={b.status} color={b.status === 'completed' ? 'success' : 'warning'} /></TableCell>
                  <TableCell align="right">
                    {b.status === 'waiting' && <Button size="small" onClick={() => act(() => aApi.updateStatus(b.booking_uuid, { status: 'in_service' }), 'সেবা শুরু হয়েছে')}>শুরু</Button>}
                    {(b.status === 'waiting' || b.status === 'in_service') && <Button size="small" color="success" onClick={() => act(() => aApi.updateStatus(b.booking_uuid, { status: 'completed' }), 'সম্পন্ন হয়েছে')}>সম্পন্ন</Button>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent></Card>
      )}

      {tab === 1 && (
        <Card variant="outlined"><CardContent>
          <Table size="small">
            <TableHead><TableRow><TableCell>গ্রাহক</TableCell><TableCell>প্ল্যান</TableCell><TableCell align="right">টাকা</TableCell><TableCell>পরবর্তী বিল</TableCell><TableCell align="right">অ্যাকশন</TableCell></TableRow></TableHead>
            <TableBody>
              {subs.length === 0 ? <TableRow><TableCell colSpan={5} align="center">কোনো সাবস্ক্রিপশন নেই</TableCell></TableRow> : subs.map((s) => (
                <TableRow key={s.subscription_uuid}>
                  <TableCell>{s.customer_name}</TableCell><TableCell>{s.plan_name} ({s.billing_interval})</TableCell>
                  <TableCell align="right">{fmtMoney(s.amount)}</TableCell><TableCell>{s.next_billing_date}</TableCell>
                  <TableCell align="right"><Button size="small" variant="outlined" onClick={() => act(() => rApi.generateInvoice(s.subscription_uuid), 'রিকারিং ইনভয়েস তৈরি হয়েছে')}>বিল তৈরি করুন</Button></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent></Card>
      )}

      {tab === 2 && (
        <Card variant="outlined"><CardContent>
          <Table size="small">
            <TableHead><TableRow><TableCell>ইনভয়েস নং</TableCell><TableCell>গ্রাহক</TableCell><TableCell>প্ল্যান</TableCell><TableCell>তারিখ</TableCell><TableCell align="right">পরিমাণ</TableCell><TableCell>স্ট্যাটাস</TableCell><TableCell align="right">অ্যাকশন</TableCell></TableRow></TableHead>
            <TableBody>
              {invoices.length === 0 ? <TableRow><TableCell colSpan={7} align="center">কোনো ইনভয়েস নেই</TableCell></TableRow> : invoices.map((i) => (
                <TableRow key={i.invoice_uuid}>
                  <TableCell>{i.invoice_number}</TableCell><TableCell>{i.customer_name}</TableCell><TableCell>{i.plan_name}</TableCell>
                  <TableCell>{i.billing_date}</TableCell><TableCell align="right">{fmtMoney(i.amount)}</TableCell>
                  <TableCell><Chip size="small" label={i.status === 'paid' ? 'পরিশোধিত' : 'বাকি'} color={i.status === 'paid' ? 'success' : 'warning'} /></TableCell>
                  <TableCell align="right">{i.status === 'unpaid' && <Button size="small" color="success" onClick={() => act(() => rApi.markInvoicePaid(i.invoice_uuid), 'পরিশোধিত চিহ্নিত হয়েছে')}>পরিশোধ</Button>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent></Card>
      )}

      <Dialog open={dlg === 'booking'} onClose={() => setDlg('')} maxWidth="xs" fullWidth>
        <DialogTitle>নতুন অ্যাপয়েন্টমেন্ট / টোকেন</DialogTitle>
        <DialogContent><Stack spacing={2} sx={{ mt: 1 }}>
          <TextField label="গ্রাহকের নাম" value={bkForm.customer_name} onChange={(e) => setBkForm({ ...bkForm, customer_name: e.target.value })} />
          <TextField label="ফোন" value={bkForm.customer_phone} onChange={(e) => setBkForm({ ...bkForm, customer_phone: e.target.value })} />
          <TextField label="সেবার নাম" value={bkForm.service_name} onChange={(e) => setBkForm({ ...bkForm, service_name: e.target.value })} />
          <TextField type="number" label="ফি (৳)" value={bkForm.fee} onChange={(e) => setBkForm({ ...bkForm, fee: e.target.value })} />
        </Stack></DialogContent>
        <DialogActions><Button onClick={() => setDlg('')}>বাতিল</Button><Button variant="contained" onClick={() => act(() => aApi.createBooking({ ...bkForm, fee: Number(bkForm.fee) }), 'টোকেন তৈরি হয়েছে')}>সংরক্ষণ</Button></DialogActions>
      </Dialog>

      <Dialog open={dlg === 'plan'} onClose={() => setDlg('')} maxWidth="xs" fullWidth>
        <DialogTitle>নতুন রিকারিং প্ল্যান</DialogTitle>
        <DialogContent><Stack spacing={2} sx={{ mt: 1 }}>
          <TextField label="প্ল্যানের নাম" value={planForm.name} onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} />
          <TextField select label="সময়কাল" value={planForm.billing_interval} onChange={(e) => setPlanForm({ ...planForm, billing_interval: e.target.value })}>
            <MenuItem value="weekly">সাপ্তাহিক</MenuItem><MenuItem value="monthly">মাসিক</MenuItem>
            <MenuItem value="quarterly">ত্রৈমাসিক</MenuItem><MenuItem value="yearly">বার্ষিক</MenuItem>
          </TextField>
          <TextField type="number" label="মূল্য (৳)" value={planForm.amount} onChange={(e) => setPlanForm({ ...planForm, amount: e.target.value })} />
        </Stack></DialogContent>
        <DialogActions><Button onClick={() => setDlg('')}>বাতিল</Button><Button variant="contained" onClick={() => act(() => rApi.createPlan({ ...planForm, amount: Number(planForm.amount) }), 'প্ল্যান তৈরি হয়েছে')}>সংরক্ষণ</Button></DialogActions>
      </Dialog>

      <Dialog open={dlg === 'sub'} onClose={() => setDlg('')} maxWidth="xs" fullWidth>
        <DialogTitle>নতুন সাবস্ক্রিপশন</DialogTitle>
        <DialogContent><Stack spacing={2} sx={{ mt: 1 }}>
          <TextField select label="প্ল্যান" value={subForm.plan_uuid} onChange={(e) => setSubForm({ ...subForm, plan_uuid: e.target.value })}>
            {plans.map((p) => <MenuItem key={p.plan_uuid} value={p.plan_uuid}>{p.name} ({fmtMoney(p.amount)})</MenuItem>)}
          </TextField>
          <TextField label="গ্রাহকের নাম" value={subForm.customer_name} onChange={(e) => setSubForm({ ...subForm, customer_name: e.target.value })} />
          <TextField label="ফোন" value={subForm.customer_phone} onChange={(e) => setSubForm({ ...subForm, customer_phone: e.target.value })} />
        </Stack></DialogContent>
        <DialogActions><Button onClick={() => setDlg('')}>বাতিল</Button><Button variant="contained" onClick={() => act(() => rApi.createSubscription(subForm), 'সাবস্ক্রিপশন চালু হয়েছে')}>সংরক্ষণ</Button></DialogActions>
      </Dialog>
    </Box>
  );
};

export default AppointmentsRecurringPage;
