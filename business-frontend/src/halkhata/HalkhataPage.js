import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Dialog, DialogActions, DialogContent, DialogTitle, Grid, Paper, Stack,
  Tab, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Tabs, TextField, Typography,
} from '@mui/material';
import { Add as AddIcon } from '@mui/icons-material';
import { customerApi, financeApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import CollectDueDialog from './CollectDueDialog';
import WriteOffDialog from './WriteOffDialog';
import ReceivableAgeingTab from './ReceivableAgeingTab';
import AdvanceTab from './AdvanceTab';
import useUrlParams from '../utils/useUrlParams';
import ReminderDialog from './ReminderDialog';
import {
  buildCustomerPayload, customerProblem, eventLabel, money, monthRange, normalizeDueRow, normalizeStatement,
} from './halkhataData';

const defaultApi = { ...financeApi, ...customerApi };

/** A customer's dues for a period: opening, every credit sale / return / collection, closing. */
const StatementDialog = ({ customer, onClose, api }) => {
  const [range, setRange] = useState(monthRange());
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!customer) return undefined;
    let alive = true;
    setError('');
    api.getDueStatement(customer.id, { start_date: range.start, end_date: range.end })
      .then((st) => { if (alive) setData(normalizeStatement(st)); })
      .catch((e) => { if (alive) { setData(null); setError(apiMessage(e, 'হিসাব লোড করা যায়নি')); } });
    return () => { alive = false; };
  }, [customer, range, api]);

  return (
    <Dialog open={Boolean(customer)} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>{customer ? `${customer.name} · বাকির হিসাব` : 'বাকির হিসাব'}</DialogTitle>
      <DialogContent dividers>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }}>
          <TextField type="date" size="small" label="শুরু" InputLabelProps={{ shrink: true }} value={range.start}
            onChange={(e) => setRange({ ...range, start: e.target.value })} />
          <TextField type="date" size="small" label="শেষ" InputLabelProps={{ shrink: true }} value={range.end}
            onChange={(e) => setRange({ ...range, end: e.target.value })} />
        </Stack>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {data && (
          <>
            <Typography variant="body2" sx={{ mb: 1 }}>শুরুর বাকি: <strong>{money(data.opening)}</strong></Typography>
            <TableContainer component={Paper} variant="outlined">
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>তারিখ</TableCell><TableCell>ধরন</TableCell><TableCell>রেফারেন্স</TableCell><TableCell>পরিশোধের তারিখ</TableCell>
                    <TableCell align="right">বাকি বাড়ল</TableCell><TableCell align="right">বাকি কমল</TableCell><TableCell align="right">বাকি</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {data.lines.length === 0 && (
                    <TableRow><TableCell colSpan={7} align="center">এই সময়ে কোনো লেনদেন নেই</TableCell></TableRow>
                  )}
                  {data.lines.map((l, i) => (
                    <TableRow key={`${l.ref}-${i}`}>
                      <TableCell>{l.date}</TableCell>
                      <TableCell>{eventLabel(l.kind)}</TableCell>
                      <TableCell>{l.ref}</TableCell>
                      <TableCell>{l.dueDate}</TableCell>
                      <TableCell align="right">{l.charge ? money(l.charge) : ''}</TableCell>
                      <TableCell align="right">{l.credit ? money(l.credit) : ''}</TableCell>
                      <TableCell align="right">{money(l.due)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
            <Typography variant="subtitle1" sx={{ mt: 2 }}>
              শেষ বাকি: <strong data-testid="statement-closing">{money(data.closing)}</strong>
            </Typography>
          </>
        )}
      </DialogContent>
      <DialogActions><Button onClick={onClose}>বন্ধ করুন</Button></DialogActions>
    </Dialog>
  );
};

/** Add a customer, e.g. someone who already owed the shop before it started keeping dues here. */
const NewCustomerDialog = ({ open, onClose, onSaved, api }) => {
  const [form, setForm] = useState({ name: '', phone: '', openingDue: '', creditLimit: '', termDays: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (open) { setForm({ name: '', phone: '', openingDue: '', creditLimit: '', termDays: '' }); setError(''); } }, [open]);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const problem = customerProblem(form);

  const submit = async () => {
    setSaving(true);
    setError('');
    try {
      await api.createCustomer(buildCustomerPayload(form));
      onSaved();
    } catch (e) {
      setError(apiMessage(e, 'গ্রাহক যোগ করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>নতুন গ্রাহক</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Stack spacing={2}>
          <TextField label="নাম" value={form.name} onChange={set('name')} />
          <TextField label="ফোন" value={form.phone} onChange={set('phone')} inputProps={{ inputMode: 'tel' }} />
          <TextField type="number" label="আগের বাকি (৳)" value={form.openingDue} onChange={set('openingDue')}
            helperText="এই দোকানে হিসাব রাখা শুরুর আগে যা বাকি ছিল" />
          <TextField type="number" label="বাকির সীমা (৳, 0 = সীমা নেই)" value={form.creditLimit} onChange={set('creditLimit')} />
          <TextField type="number" label="বাকির মেয়াদ (দিন)" value={form.termDays} onChange={set('termDays')}
            helperText="বাকিতে বিক্রয়ের কত দিনের মধ্যে পরিশোধ করবেন; ফাঁকা = কোনো মেয়াদ নেই" inputProps={{ min: 0, max: 365 }} />
          {problem && (form.name || form.phone) && <Alert severity="info">{problem}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>বাতিল</Button>
        <Button variant="contained" onClick={submit} disabled={Boolean(problem) || saving}>গ্রাহক যোগ করুন</Button>
      </DialogActions>
    </Dialog>
  );
};

/** Halkhata: who owes the shop how much; collect dues and advances; statements; receivable ageing. */
const HalkhataPage = ({ api = defaultApi }) => {
  const [activeTab, setActiveTab] = useState(0);
  const [ageingVersion, setAgeingVersion] = useState(0);
  useUrlParams((params) => {
    const tab = ['dues', 'ageing', 'advance'].indexOf(params.get('tab'));
    if (tab >= 0) setActiveTab(tab);
  });
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [collecting, setCollecting] = useState(null);
  const [writingOff, setWritingOff] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [adding, setAdding] = useState(false);
  const [reminding, setReminding] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const data = await api.listHalkhata(search.trim() ? { search: search.trim() } : {});
      setRows((Array.isArray(data) ? data : []).map(normalizeDueRow));
    } catch (e) {
      setRows([]);
      setError(apiMessage(e, 'হালখাতা লোড করা যায়নি'));
    } finally {
      setLoaded(true);
    }
  }, [api, search]);

  useEffect(() => { load(); }, [load]);

  const totalDue = useMemo(() => Math.round(rows.reduce((s, r) => s + r.due, 0) * 100) / 100, [rows]);

  return (
    <Box sx={{ p: { xs: 1, md: 3 } }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2} sx={{ mb: 2 }}>
        <Typography variant="h5" fontWeight={700}>হালখাতা (বাকির খাতা)</Typography>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" onClick={() => setReminding(true)}>তাগাদা (SMS)</Button>
          <Button variant="outlined" startIcon={<AddIcon />} onClick={() => setAdding(true)}>নতুন গ্রাহক</Button>
        </Stack>
      </Stack>

      <Tabs
        value={activeTab}
        onChange={(_, v) => setActiveTab(v)}
        sx={{ mb: 2, borderBottom: 1, borderColor: 'divider' }}
      >
        <Tab label="বাকির তালিকা" />
        <Tab label="বকেয়া বিশ্লেষণ" />
        <Tab label="অগ্রিম জমা" />
      </Tabs>

      {activeTab === 2 ? (
        <>
          {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}
          <AdvanceTab api={api} refreshKey={ageingVersion} onTake={setCollecting} onViewStatement={setViewing} />
        </>
      ) : activeTab === 1 ? (
        <ReceivableAgeingTab
          api={api}
          refreshKey={ageingVersion}
          onCollect={setCollecting}
          onViewStatement={setViewing}
        />
      ) : (
        <>
          <Grid container spacing={2} sx={{ mb: 2 }}>
            <Grid item xs={6} md={3}>
              <Card variant="outlined"><CardContent>
                <Typography variant="caption" color="text.secondary">মোট বাকি</Typography>
                <Typography variant="h6" data-testid="total-due">{money(totalDue)}</Typography>
              </CardContent></Card>
            </Grid>
            <Grid item xs={6} md={3}>
              <Card variant="outlined"><CardContent>
                <Typography variant="caption" color="text.secondary">বাকি আছে এমন গ্রাহক</Typography>
                <Typography variant="h6" data-testid="customer-count">{rows.length.toLocaleString('bn-BD')}</Typography>
              </CardContent></Card>
            </Grid>
          </Grid>

          <TextField size="small" label="খুঁজুন (নাম, ফোন, কোড)" value={search} onChange={(e) => setSearch(e.target.value)}
            sx={{ mb: 2, minWidth: { sm: 320 } }} fullWidth />

          {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

          <TableContainer component={Paper}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>গ্রাহক</TableCell><TableCell>ফোন</TableCell><TableCell>কোড</TableCell>
                  <TableCell align="right">বাকি</TableCell><TableCell align="right">সীমা</TableCell><TableCell>শেষ আদায়</TableCell><TableCell />
                </TableRow>
              </TableHead>
              <TableBody>
                {loaded && !error && rows.length === 0 && (
                  <TableRow><TableCell colSpan={7} align="center">কোনো গ্রাহকের বাকি নেই</TableCell></TableRow>
                )}
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>{r.name}</TableCell>
                    <TableCell>{r.phone}</TableCell>
                    <TableCell>{r.code}</TableCell>
                    <TableCell align="right"><strong>{money(r.due)}</strong></TableCell>
                    <TableCell align="right">{r.creditLimit > 0 ? money(r.creditLimit) : '—'}</TableCell>
                    <TableCell>{r.lastPayment || '—'}</TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                      <Button size="small" aria-label={`আদায়: ${r.name}`} onClick={() => setCollecting(r)} disabled={r.due <= 0}>আদায়</Button>
                      <Button size="small" color="warning" aria-label={`মওকুফ: ${r.name}`} onClick={() => setWritingOff(r)} disabled={r.due <= 0}>মওকুফ</Button>
                      <Button size="small" aria-label={`হিসাব: ${r.name}`} onClick={() => setViewing(r)}>হিসাব</Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      )}

      <CollectDueDialog customer={collecting} api={api} onClose={() => setCollecting(null)}
        onSaved={(result) => {
          const left = Number(result && result.new_due) || 0;
          setNotice(`আদায় হয়েছে${result && result.payment_number ? ` (${result.payment_number})` : ''}; ${left < 0 ? 'অগ্রিম জমা' : 'বাকি আছে'} ${money(Math.abs(left))}`);
          setCollecting(null);
          load();
          setAgeingVersion((v) => v + 1);
        }} />
      <WriteOffDialog customer={writingOff} api={api} onClose={() => setWritingOff(null)}
        onSaved={(result) => {
          const left = Number(result && result.new_due) || 0;
          setNotice(`মওকুফ করা হয়েছে${result && result.payment_number ? ` (${result.payment_number})` : ''}; বাকি আছে ${money(left)}`);
          setWritingOff(null);
          load();
          setAgeingVersion((v) => v + 1);
        }} />
      <ReminderDialog open={reminding} api={api} onClose={() => setReminding(false)} />
      <StatementDialog customer={viewing} api={api} onClose={() => setViewing(null)} />
      <NewCustomerDialog open={adding} api={api} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); load(); setAgeingVersion((v) => v + 1); }} />
    </Box>
  );
};

export default HalkhataPage;
