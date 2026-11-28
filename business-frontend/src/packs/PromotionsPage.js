import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle,
  FormControlLabel, Grid, MenuItem, Paper, Stack, Switch, Tab, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, Tabs, TextField, Typography,
} from '@mui/material';
import { Add as AddIcon, LocalOffer as PromoIcon, Loyalty as LoyaltyIcon } from '@mui/icons-material';
import { customerApi, promotionsApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';

const money = (n) => `৳${Number(n || 0).toLocaleString('bn-BD')}`;
const TYPE_LABELS = { percentage: 'শতাংশ (%)', fixed: 'নির্দিষ্ট (৳)', coupon: 'কুপন', voucher: 'ভাউচার' };

const PromotionsPage = ({ api = promotionsApi, customers = customerApi }) => {
  const [tab, setTab] = useState(0);
  const [promos, setPromos] = useState([]);
  const [settings, setSettings] = useState({
    is_enabled: false, points_per_amount: 100, point_value_bdt: 1, min_redeem_points: 50, max_redeem_pct: 50,
  });
  const [custList, setCustList] = useState([]);
  const [selectedCust, setSelectedCust] = useState('');
  const [custLoyalty, setCustLoyalty] = useState(null);
  const [ptInput, setPtInput] = useState('');
  const [ptNote, setPtNote] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [openDlg, setOpenDlg] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    code: '', name: '', promo_type: 'percentage', discount_value: '', min_order_amount: '0',
    max_discount_amount: '', usage_limit: '', valid_from: '', valid_until: '',
  });

  const loadPromos = useCallback(async () => {
    try {
      const rows = await api.list();
      setPromos(Array.isArray(rows) ? rows : []);
    } catch (e) { setError(apiMessage(e, 'প্রোমোশন তালিকা লোড করা যায়নি')); }
  }, [api]);

  const loadSettings = useCallback(async () => {
    try {
      const s = await api.getLoyaltySettings();
      if (s) setSettings((prev) => ({ ...prev, ...s }));
    } catch (e) { setError(apiMessage(e, 'লয়ালটি সেটিংস লোড করা যায়নি')); }
  }, [api]);

  const loadCustomers = useCallback(async () => {
    try {
      const rows = await customers.listCustomers();
      const list = Array.isArray(rows) ? rows : (rows?.items || []);
      setCustList(list);
      if (list[0]?.user_uuid && !selectedCust) setSelectedCust(list[0].user_uuid);
    } catch { /* optional */ }
  }, [customers, selectedCust]);

  const loadCustomerPoints = useCallback(async (uuid) => {
    if (!uuid) { setCustLoyalty(null); return; }
    try {
      const res = await api.getCustomerLoyalty(uuid);
      setCustLoyalty(res);
    } catch (e) { setError(apiMessage(e, 'গ্রাহকের পয়েন্ট লোড করা যায়নি')); }
  }, [api]);

  useEffect(() => {
    loadPromos();
    loadSettings();
    loadCustomers();
  }, [loadPromos, loadSettings, loadCustomers]);

  useEffect(() => {
    if (tab === 2 && selectedCust) loadCustomerPoints(selectedCust);
  }, [tab, selectedCust, loadCustomerPoints]);

  const handleCreate = async () => {
    setError('');
    setSaving(true);
    try {
      await api.create({
        ...form,
        discount_value: Number(form.discount_value),
        min_order_amount: Number(form.min_order_amount || 0),
        max_discount_amount: form.max_discount_amount ? Number(form.max_discount_amount) : null,
        usage_limit: form.usage_limit ? Number(form.usage_limit) : null,
      });
      setOpenDlg(false);
      setForm({ code: '', name: '', promo_type: 'percentage', discount_value: '', min_order_amount: '0', max_discount_amount: '', usage_limit: '', valid_from: '', valid_until: '' });
      setNotice('প্রোমোশন সংরক্ষিত হয়েছে');
      await loadPromos();
    } catch (e) {
      setError(apiMessage(e, 'প্রোমোশন তৈরি করা যায়নি'));
    } finally { setSaving(false); }
  };

  const handleToggleActive = async (p) => {
    try {
      await api.update(p.promotion_uuid, { is_active: !p.is_active });
      await loadPromos();
    } catch (e) { setError(apiMessage(e, 'প্রোমোশন পরিবর্তন করা যায়নি')); }
  };

  const handleSaveSettings = async () => {
    setError('');
    setSaving(true);
    try {
      const saved = await api.saveLoyaltySettings({
        ...settings,
        points_per_amount: Number(settings.points_per_amount),
        point_value_bdt: Number(settings.point_value_bdt),
        min_redeem_points: Number(settings.min_redeem_points),
        max_redeem_pct: Number(settings.max_redeem_pct),
      });
      if (saved) setSettings((prev) => ({ ...prev, ...saved }));
      setNotice('লয়ালটি সেটিংস সংরক্ষিত হয়েছে');
    } catch (e) {
      setError(apiMessage(e, 'লয়ালটি সেটিংস সংরক্ষণ করা যায়নি'));
    } finally { setSaving(false); }
  };

  const handlePointAction = async (mode) => {
    if (!selectedCust || !Number(ptInput)) return;
    setError('');
    setSaving(true);
    try {
      const fn = mode === 'earn' ? api.earnPoints : api.redeemPoints;
      await fn(selectedCust, { points: Number(ptInput), notes: ptNote || undefined });
      setPtInput('');
      setPtNote('');
      setNotice(mode === 'earn' ? 'পয়েন্ট যোগ হয়েছে' : 'পয়েন্ট রিডিম হয়েছে');
      await loadCustomerPoints(selectedCust);
    } catch (e) {
      setError(apiMessage(e, 'পয়েন্ট আপডেট করা যায়নি'));
    } finally { setSaving(false); }
  };

  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }} flexWrap="wrap" gap={1}>
        <Stack direction="row" spacing={1} alignItems="center">
          <PromoIcon color="primary" />
          <Typography variant="h4" fontWeight={700}>প্রোমোশন, কুপন ও লয়ালটি</Typography>
        </Stack>
        {tab === 0 && (
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setOpenDlg(true)}>
            নতুন প্রোমোশন
          </Button>
        )}
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}

      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2, borderBottom: 1, borderColor: 'divider' }}>
        <Tab label="ক্যাম্পেইন ও কুপন" />
        <Tab label="লয়ালটি সেটিংস" />
        <Tab label="গ্রাহক পয়েন্ট ও রিডিম" />
      </Tabs>

      {tab === 0 && (
        <Paper variant="outlined">
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>কোড</TableCell>
                  <TableCell>নাম</TableCell>
                  <TableCell>ধরন</TableCell>
                  <TableCell align="right">ছাড়</TableCell>
                  <TableCell align="right">ন্যূনতম অর্ডার</TableCell>
                  <TableCell>মেয়াদ</TableCell>
                  <TableCell>অবস্থা</TableCell>
                  <TableCell align="right">কার্যক্রম</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {promos.length === 0 ? (
                  <TableRow><TableCell colSpan={8} align="center">কোনো প্রোমোশন নেই</TableCell></TableRow>
                ) : promos.map((p) => (
                  <TableRow key={p.promotion_uuid} hover>
                    <TableCell><Chip size="small" label={p.code} color="primary" variant="outlined" /></TableCell>
                    <TableCell>{p.name}</TableCell>
                    <TableCell>{TYPE_LABELS[p.promo_type] || p.promo_type}</TableCell>
                    <TableCell align="right">
                      {p.promo_type === 'percentage' ? `${p.discount_value}%` : money(p.discount_value)}
                    </TableCell>
                    <TableCell align="right">{money(p.min_order_amount)}</TableCell>
                    <TableCell>{p.valid_until || 'চলমান'}</TableCell>
                    <TableCell>
                      <Chip size="small" color={p.is_active ? 'success' : 'default'} label={p.is_active ? 'সক্রিয়' : 'বন্ধ'} />
                    </TableCell>
                    <TableCell align="right">
                      <Button size="small" onClick={() => handleToggleActive(p)}>
                        {p.is_active ? 'বন্ধ করুন' : 'চালু করুন'}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      )}

      {tab === 1 && (
        <Paper variant="outlined" sx={{ p: 3, maxWidth: 640 }}>
          <Stack spacing={2}>
            <Stack direction="row" alignItems="center" spacing={1}>
              <LoyaltyIcon color="primary" />
              <Typography variant="h6">লয়ালটি পয়েন্ট নিয়ম</Typography>
            </Stack>
            <FormControlLabel
              control={<Switch checked={Boolean(settings.is_enabled)} onChange={(e) => setSettings((s) => ({ ...s, is_enabled: e.target.checked }))} />}
              label="লয়ালটি পয়েন্ট প্রোগ্রাম চালু রাখুন"
            />
            <TextField
              type="number"
              label="কত টাকা ব্যয়ে ১ পয়েন্ট"
              value={settings.points_per_amount}
              onChange={(e) => setSettings((s) => ({ ...s, points_per_amount: e.target.value }))}
            />
            <TextField
              type="number"
              label="প্রতি পয়েন্টের মূল্য (৳)"
              value={settings.point_value_bdt}
              onChange={(e) => setSettings((s) => ({ ...s, point_value_bdt: e.target.value }))}
            />
            <Grid container spacing={2}>
              <Grid item xs={6}>
                <TextField
                  fullWidth
                  type="number"
                  label="সর্বনিম্ন রিডিম পয়েন্ট"
                  value={settings.min_redeem_points}
                  onChange={(e) => setSettings((s) => ({ ...s, min_redeem_points: e.target.value }))}
                />
              </Grid>
              <Grid item xs={6}>
                <TextField
                  fullWidth
                  type="number"
                  label="বিলে সর্বোচ্চ রিডিম (%)"
                  value={settings.max_redeem_pct}
                  onChange={(e) => setSettings((s) => ({ ...s, max_redeem_pct: e.target.value }))}
                />
              </Grid>
            </Grid>
            <Button variant="contained" onClick={handleSaveSettings} disabled={saving} sx={{ alignSelf: 'flex-start' }}>
              সেটিংস সংরক্ষণ করুন
            </Button>
          </Stack>
        </Paper>
      )}

      {tab === 2 && (
        <Stack spacing={2}>
          <Paper variant="outlined" sx={{ p: 2 }}>
            <Grid container spacing={2} alignItems="center">
              <Grid item xs={12} md={4}>
                <TextField
                  select
                  fullWidth
                  size="small"
                  label="গ্রাহক নির্বাচন করুন"
                  value={selectedCust}
                  onChange={(e) => setSelectedCust(e.target.value)}
                >
                  {custList.map((c) => (
                    <MenuItem key={c.user_uuid} value={c.user_uuid}>{`${c.name || 'গ্রাহক'} (${c.phone || '—'})`}</MenuItem>
                  ))}
                </TextField>
              </Grid>
              <Grid item xs={12} md={2}>
                <Chip color="primary" label={`পয়েন্ট: ${Number(custLoyalty?.loyalty_points || 0).toLocaleString('bn-BD')}`} />
              </Grid>
              <Grid item xs={6} md={2}>
                <TextField fullWidth size="small" type="number" label="পয়েন্ট" value={ptInput} onChange={(e) => setPtInput(e.target.value)} />
              </Grid>
              <Grid item xs={6} md={2}>
                <TextField fullWidth size="small" label="নোট" value={ptNote} onChange={(e) => setPtNote(e.target.value)} />
              </Grid>
              <Grid item xs={12} md={2}>
                <Stack direction="row" spacing={1}>
                  <Button size="small" variant="contained" onClick={() => handlePointAction('earn')} disabled={saving}>যোগ</Button>
                  <Button size="small" variant="outlined" onClick={() => handlePointAction('redeem')} disabled={saving}>রিডিম</Button>
                </Stack>
              </Grid>
            </Grid>
          </Paper>

          <Paper variant="outlined">
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>তারিখ</TableCell>
                    <TableCell>ধরন</TableCell>
                    <TableCell align="right">পয়েন্ট</TableCell>
                    <TableCell align="right">পরবর্তী ব্যালেন্স</TableCell>
                    <TableCell>বিবরণ</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {!(custLoyalty?.transactions?.length) ? (
                    <TableRow><TableCell colSpan={5} align="center">কোনো পয়েন্ট লেনদেন নেই</TableCell></TableRow>
                  ) : custLoyalty.transactions.map((tx) => (
                    <TableRow key={tx.tx_uuid}>
                      <TableCell>{tx.tx_date}</TableCell>
                      <TableCell>{tx.tx_type}</TableCell>
                      <TableCell align="right">{tx.points}</TableCell>
                      <TableCell align="right">{tx.balance_after}</TableCell>
                      <TableCell>{tx.notes || '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        </Stack>
      )}

      <Dialog open={openDlg} onClose={() => setOpenDlg(false)} maxWidth="sm" fullWidth>
        <DialogTitle>নতুন প্রোমোশন / কুপন</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2} sx={{ mt: 0.5 }}>
            <TextField label="প্রোমো কোড" value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))} required />
            <TextField label="প্রোমোশনের নাম" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} required />
            <Grid container spacing={2}>
              <Grid item xs={6}>
                <TextField select fullWidth label="ধরন" value={form.promo_type} onChange={(e) => setForm((f) => ({ ...f, promo_type: e.target.value }))}>
                  {Object.entries(TYPE_LABELS).map(([k, lbl]) => <MenuItem key={k} value={k}>{lbl}</MenuItem>)}
                </TextField>
              </Grid>
              <Grid item xs={6}>
                <TextField fullWidth type="number" label="ছাড়ের পরিমাণ" value={form.discount_value} onChange={(e) => setForm((f) => ({ ...f, discount_value: e.target.value }))} required />
              </Grid>
              <Grid item xs={6}>
                <TextField fullWidth type="number" label="ন্যূনতম অর্ডার (৳)" value={form.min_order_amount} onChange={(e) => setForm((f) => ({ ...f, min_order_amount: e.target.value }))} />
              </Grid>
              <Grid item xs={6}>
                <TextField fullWidth type="number" label="সর্বোচ্চ ছাড় (৳)" value={form.max_discount_amount} onChange={(e) => setForm((f) => ({ ...f, max_discount_amount: e.target.value }))} />
              </Grid>
              <Grid item xs={6}>
                <TextField fullWidth type="date" label="শুরুর তারিখ" InputLabelProps={{ shrink: true }} value={form.valid_from} onChange={(e) => setForm((f) => ({ ...f, valid_from: e.target.value }))} />
              </Grid>
              <Grid item xs={6}>
                <TextField fullWidth type="date" label="শেষ তারিখ" InputLabelProps={{ shrink: true }} value={form.valid_until} onChange={(e) => setForm((f) => ({ ...f, valid_until: e.target.value }))} />
              </Grid>
            </Grid>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpenDlg(false)}>বাতিল</Button>
          <Button variant="contained" onClick={handleCreate} disabled={saving}>সংরক্ষণ করুন</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default PromotionsPage;
