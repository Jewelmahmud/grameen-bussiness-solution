import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { financeApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { money } from './halkhataData';
import { PLACEHOLDERS } from './eventData';

const bn = (n) => Number(n || 0).toLocaleString('bn-BD');

const toForm = (s = {}) => ({
  invitation: s.invitation_message || '',
  reminder: s.reminder_message || '',
  budget: String(s.treat_budget_per_customer ?? 0),
});

const DoubleCountWarning = ({ balance }) => (
  <Alert severity="warning" sx={{ mb: 2 }}>
    “প্রাপ্য” হিসাবে (1100) আগে থেকেই {money(balance)} প্রারম্ভিক জের লেখা আছে। এই বাকিগুলো যদি তার ভেতরেই থাকে, তাহলে
    হিসাবে তুললে একই টাকা দুবার গোনা হবে। আগে প্রারম্ভিক জের ঠিক করে নিন।
  </Alert>
);

/** Customers' earlier dues that are not in the books yet; posted only when the owner asks. */
const OpeningDues = ({ api }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [asking, setAsking] = useState(false);
  const [posting, setPosting] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api.getOpeningDues());
    } catch (e) {
      setData(null);
      setError(apiMessage(e, 'আগের বাকির তালিকা লোড করা যায়নি'));
    }
  }, [api]);

  useEffect(() => { load(); }, [load]);

  const post = async () => {
    setAsking(false);
    setPosting(true);
    setError('');
    setNotice('');
    try {
      const result = await api.postOpeningDues({ customer_uuids: data.customers.map((c) => c.customer_uuid) });
      setNotice(`${bn(result.posted)} জনের আগের বাকি ${money(result.total)} হিসাবে তোলা হয়েছে`);
      await load();
    } catch (e) {
      setError(apiMessage(e, 'আগের বাকি হিসাবে তোলা যায়নি'));
    } finally {
      setPosting(false);
    }
  };

  const customers = data?.customers || [];
  const opening = Number(data?.receivable_opening_balance) || 0;

  return (
    <Card variant="outlined">
      <CardContent>
        <Typography variant="h6" gutterBottom>আগের বাকি হিসাবের খাতায় তোলা</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          হালখাতায় গ্রাহক যোগ করার সময় লেখা আগের বাকি, যা এখনো হিসাবের খাতায় (ডেবিট প্রাপ্য / ক্রেডিট মালিকের মূলধন) ওঠেনি।
        </Typography>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}
        {data && !data.accounting_enabled && <Alert severity="info">আপনার প্ল্যানে হিসাবরক্ষণ নেই, তাই কিছু তোলার দরকার নেই।</Alert>}
        {data && data.accounting_enabled && customers.length === 0 && <Alert severity="success">সব আগের বাকি হিসাবে তোলা আছে।</Alert>}
        {customers.length > 0 && (
          <>
            {opening !== 0 && <DoubleCountWarning balance={opening} />}
            <TableContainer sx={{ maxHeight: 320, mb: 2 }}>
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow><TableCell>গ্রাহক</TableCell><TableCell>ফোন</TableCell><TableCell align="right">আগের বাকি</TableCell></TableRow>
                </TableHead>
                <TableBody>
                  {customers.map((c) => (
                    <TableRow key={c.customer_uuid}>
                      <TableCell>{c.name || 'নাম নেই'}</TableCell>
                      <TableCell>{c.phone}</TableCell>
                      <TableCell align="right">{money(c.opening_due)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
            <Stack direction="row" spacing={2} alignItems="center" justifyContent="space-between">
              <Typography variant="subtitle1">মোট: <strong>{money(data.total_unposted)}</strong></Typography>
              <Button variant="contained" onClick={() => setAsking(true)} disabled={posting}>হিসাবে তুলুন</Button>
            </Stack>
          </>
        )}
      </CardContent>
      <Dialog open={asking} onClose={() => setAsking(false)} maxWidth="xs" fullWidth>
        <DialogTitle>আগের বাকি হিসাবে তুলবেন?</DialogTitle>
        <DialogContent dividers>
          {opening !== 0 && <DoubleCountWarning balance={opening} />}
          <Typography variant="body2">
            {bn(customers.length)} জনের মোট {money(data?.total_unposted)} জার্নালে লেখা হবে। প্রতিজনের বাকি একবারই তোলা যায়।
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAsking(false)}>না</Button>
          <Button variant="contained" onClick={post}>হ্যাঁ, তুলুন</Button>
        </DialogActions>
      </Dialog>
    </Card>
  );
};

/** Halkhata settings: the two messages, the treat budget per customer, and earlier dues. */
const SettingsPage = ({ api = financeApi }) => {
  const [form, setForm] = useState(toForm());
  const [isDefault, setIsDefault] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  const apply = (s) => { setForm(toForm(s)); setIsDefault(Boolean(s.is_default)); setLoaded(true); };

  useEffect(() => {
    let alive = true;
    api.getHalkhataSettings()
      .then((s) => { if (alive) apply(s); })
      .catch((e) => { if (alive) setError(apiMessage(e, 'হালখাতা সেটিংস লোড করা যায়নি')); });
    return () => { alive = false; };
  }, [api]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const badBudget = form.budget.trim() !== '' && !(Number(form.budget) >= 0);

  const save = async () => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      apply(await api.saveHalkhataSettings({
        invitation_message: form.invitation.trim(),
        reminder_message: form.reminder.trim(),
        treat_budget_per_customer: Number(form.budget) || 0,
      }));
      setNotice('সেটিংস সংরক্ষণ হয়েছে');
    } catch (e) {
      setError(apiMessage(e, 'সেটিংস সংরক্ষণ করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box sx={{ p: { xs: 1, md: 3 }, maxWidth: 800 }}>
      <Typography variant="h5" fontWeight={700} sx={{ mb: 2 }}>হালখাতা সেটিংস</Typography>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}
      <Card variant="outlined" sx={{ mb: 3 }}>
        <CardContent>
          {isDefault && <Alert severity="info" sx={{ mb: 2 }}>এখনো কিছু সংরক্ষণ করা হয়নি; নিচে আগে থেকে ঠিক করা বার্তা দেখানো হচ্ছে।</Alert>}
          <Stack spacing={2}>
            <TextField multiline minRows={3} label="নিমন্ত্রণ বার্তা" value={form.invitation} onChange={set('invitation')}
              disabled={!loaded} helperText={PLACEHOLDERS} />
            <TextField multiline minRows={2} label="তাগাদা বার্তা" value={form.reminder} onChange={set('reminder')}
              disabled={!loaded} helperText="{name} = গ্রাহকের নাম, {business} = দোকানের নাম, {due} = বাকি" />
            <TextField type="number" label="প্রতি গ্রাহকে আপ্যায়ন বাজেট (৳)" value={form.budget} onChange={set('budget')}
              disabled={!loaded} error={badBudget} inputProps={{ min: 0 }}
              helperText="নিজের বাজেট না থাকা হালখাতায় আমন্ত্রিতের সংখ্যা ধরে আনুমানিক খরচ দেখানো হয়" />
            <Box>
              <Button variant="contained" onClick={save} disabled={!loaded || badBudget || saving}>সেটিংস সংরক্ষণ করুন</Button>
            </Box>
          </Stack>
        </CardContent>
      </Card>
      <OpeningDues api={api} />
    </Box>
  );
};

export default SettingsPage;
