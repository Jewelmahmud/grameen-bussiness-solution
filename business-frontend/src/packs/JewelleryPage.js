import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Dialog, DialogActions, DialogContent,
  DialogTitle, Grid, MenuItem, Stack, Tab, Table, TableBody, TableCell, TableHead,
  TableRow, Tabs, TextField, Typography,
} from '@mui/material';
import { jewelleryApi } from '../services/ErpApiService';

const fmtMoney = (n) => `৳${Number(n || 0).toLocaleString('bn-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const JewelleryPage = ({ api = jewelleryApi }) => {
  const [tab, setTab] = useState(0);
  const [rates, setRates] = useState([]);
  const [txs, setTxs] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [rateDlg, setRateDlg] = useState(false);
  const [rateForm, setRateForm] = useState({ metal_type: 'gold', karat: '22K', rate_per_gram: '' });

  const [calcForm, setCalcForm] = useState({
    customer_name: '', customer_phone: '', metal_type: 'gold', karat: '22K',
    gross_weight_gram: '11.664', stone_weight_gram: '0', rate_per_gram: '12000',
    making_charge: '5000', stone_charge: '0', vat_rate_pct: '5', old_gold_credit: '0',
  });
  const [quote, setQuote] = useState(null);

  const loadAll = useCallback(async () => {
    setError('');
    try {
      const [r, t] = await Promise.all([api.listRates(), api.listTransactions()]);
      setRates(Array.isArray(r) ? r : []);
      setTxs(Array.isArray(t) ? t : []);
    } catch (e) { setError(e?.response?.data?.message || e?.message || 'স্বর্ণের তথ্য লোড ব্যর্থ'); }
  }, [api]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const handleSaveRate = async () => {
    setError('');
    try {
      await api.upsertRate({ ...rateForm, rate_per_gram: Number(rateForm.rate_per_gram) });
      setRateDlg(false);
      setNotice('আজকের দর সংরক্ষিত হয়েছে');
      await loadAll();
    } catch (e) { setError(e?.response?.data?.message || e?.message || 'দর সংরক্ষণ ব্যর্থ'); }
  };

  const handleCalculate = async () => {
    setError('');
    try {
      const res = await api.calculate({
        gross_weight_gram: Number(calcForm.gross_weight_gram),
        stone_weight_gram: Number(calcForm.stone_weight_gram),
        rate_per_gram: Number(calcForm.rate_per_gram),
        making_charge: Number(calcForm.making_charge),
        stone_charge: Number(calcForm.stone_charge),
        vat_rate_pct: Number(calcForm.vat_rate_pct),
        old_gold_credit: Number(calcForm.old_gold_credit),
      });
      setQuote(res);
    } catch (e) { setError(e?.response?.data?.message || e?.message || 'হিসাব করতে ব্যর্থ'); }
  };

  const handleSaveTx = async () => {
    setError('');
    try {
      await api.createTransaction({
        ...calcForm,
        gross_weight_gram: Number(calcForm.gross_weight_gram),
        stone_weight_gram: Number(calcForm.stone_weight_gram),
        rate_per_gram: Number(calcForm.rate_per_gram),
        making_charge: Number(calcForm.making_charge),
        stone_charge: Number(calcForm.stone_charge),
        vat_rate_pct: Number(calcForm.vat_rate_pct),
        old_gold_credit: Number(calcForm.old_gold_credit),
      });
      setNotice('অলংকার বিল সংরক্ষিত হয়েছে');
      await loadAll();
      setTab(2);
    } catch (e) { setError(e?.response?.data?.message || e?.message || 'লেনদেন সংরক্ষণ ব্যর্থ'); }
  };

  return (
    <Box sx={{ p: { xs: 1, md: 3 } }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
        <Typography variant="h5" fontWeight={700}>স্বর্ণ ও অলংকার (Precious Metals & Jewellery)</Typography>
        <Button variant="contained" onClick={() => setRateDlg(true)}>আজকের দর সেট করুন</Button>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}

      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }}>
        <Tab label="দর ও ক্যালকুলেটর" />
        <Tab label={`আজকের বাজার দর (${rates.length})`} />
        <Tab label={`লেনদেন (${txs.length})`} />
      </Tabs>

      {tab === 0 && (
        <Card variant="outlined"><CardContent>
          <Typography variant="h6" sx={{ mb: 2 }}>ওজন, ক্যারেট, মেকিং চার্জ ও পুরাতন স্বর্ণ এক্সচেঞ্জ ক্যালকুলেটর</Typography>
          <Grid container spacing={2}>
            <Grid item xs={12} sm={4}><TextField fullWidth size="small" label="গ্রাহকের নাম" value={calcForm.customer_name} onChange={(e) => setCalcForm({ ...calcForm, customer_name: e.target.value })} /></Grid>
            <Grid item xs={12} sm={4}><TextField fullWidth size="small" label="ফোন" value={calcForm.customer_phone} onChange={(e) => setCalcForm({ ...calcForm, customer_phone: e.target.value })} /></Grid>
            <Grid item xs={12} sm={4}><TextField fullWidth size="small" select label="ক্যারেট" value={calcForm.karat} onChange={(e) => setCalcForm({ ...calcForm, karat: e.target.value })}>
              {['22K', '21K', '18K', 'traditional', '999', '925'].map((k) => <MenuItem key={k} value={k}>{k}</MenuItem>)}
            </TextField></Grid>
            <Grid item xs={6} sm={3}><TextField fullWidth size="small" type="number" label="মোট ওজন (গ্রাম)" value={calcForm.gross_weight_gram} onChange={(e) => setCalcForm({ ...calcForm, gross_weight_gram: e.target.value })} /></Grid>
            <Grid item xs={6} sm={3}><TextField fullWidth size="small" type="number" label="পাথর (গ্রাম)" value={calcForm.stone_weight_gram} onChange={(e) => setCalcForm({ ...calcForm, stone_weight_gram: e.target.value })} /></Grid>
            <Grid item xs={6} sm={3}><TextField fullWidth size="small" type="number" label="দর (৳/গ্রাম)" value={calcForm.rate_per_gram} onChange={(e) => setCalcForm({ ...calcForm, rate_per_gram: e.target.value })} /></Grid>
            <Grid item xs={6} sm={3}><TextField fullWidth size="small" type="number" label="মেকিং চার্জ (৳)" value={calcForm.making_charge} onChange={(e) => setCalcForm({ ...calcForm, making_charge: e.target.value })} /></Grid>
            <Grid item xs={6} sm={3}><TextField fullWidth size="small" type="number" label="ভ্যাট (%)" value={calcForm.vat_rate_pct} onChange={(e) => setCalcForm({ ...calcForm, vat_rate_pct: e.target.value })} /></Grid>
            <Grid item xs={6} sm={3}><TextField fullWidth size="small" type="number" label="পুরাতন স্বর্ণ বাদ (৳)" value={calcForm.old_gold_credit} onChange={(e) => setCalcForm({ ...calcForm, old_gold_credit: e.target.value })} /></Grid>
            <Grid item xs={12} sm={6}>
              <Stack direction="row" spacing={1}>
                <Button variant="outlined" onClick={handleCalculate}>হিসাব দেখুন</Button>
                <Button variant="contained" color="success" onClick={handleSaveTx}>বিল সংরক্ষণ করুন</Button>
              </Stack>
            </Grid>
          </Grid>
          {quote && (
            <Alert severity="info" sx={{ mt: 2 }}>
              নিট ওজন: <strong>{quote.netWeightGram}g ({quote.netWeightBhori} ভরি)</strong> | স্বর্ণের দাম: <strong>{fmtMoney(quote.metalValue)}</strong> | ভ্যাট: <strong>{fmtMoney(quote.vatAmount)}</strong> | সর্বমোট প্রদেয়: <strong>{fmtMoney(quote.netPayable)}</strong>
            </Alert>
          )}
        </CardContent></Card>
      )}

      {tab === 1 && (
        <Card variant="outlined"><CardContent>
          <Table size="small">
            <TableHead><TableRow><TableCell>তারিখ</TableCell><TableCell>ধাতু</TableCell><TableCell>ক্যারেট</TableCell><TableCell align="right">দর (প্রতি গ্রাম)</TableCell><TableCell align="right">দর (প্রতি ভরি)</TableCell></TableRow></TableHead>
            <TableBody>
              {rates.length === 0 ? <TableRow><TableCell colSpan={5} align="center">কোনো দর সেট করা হয়নি</TableCell></TableRow> : rates.map((r) => (
                <TableRow key={r.rate_uuid}>
                  <TableCell>{r.rate_date}</TableCell><TableCell>{r.metal_type}</TableCell><TableCell>{r.karat}</TableCell>
                  <TableCell align="right">{fmtMoney(r.rate_per_gram)}</TableCell><TableCell align="right"><strong>{fmtMoney(r.rate_per_bhori)}</strong></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent></Card>
      )}

      {tab === 2 && (
        <Card variant="outlined"><CardContent>
          <Table size="small">
            <TableHead><TableRow><TableCell>বিল নং</TableCell><TableCell>তারিখ</TableCell><TableCell>গ্রাহক</TableCell><TableCell>ক্যারেট</TableCell><TableCell align="right">নিট ওজন</TableCell><TableCell align="right">নিট প্রদেয়</TableCell></TableRow></TableHead>
            <TableBody>
              {txs.length === 0 ? <TableRow><TableCell colSpan={6} align="center">কোনো লেনদেন নেই</TableCell></TableRow> : txs.map((tx) => (
                <TableRow key={tx.tx_uuid}>
                  <TableCell>{tx.tx_number}</TableCell><TableCell>{tx.tx_date}</TableCell><TableCell>{tx.customer_name}</TableCell>
                  <TableCell>{tx.karat}</TableCell><TableCell align="right">{tx.net_weight_gram}g</TableCell><TableCell align="right"><strong>{fmtMoney(tx.net_payable)}</strong></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent></Card>
      )}

      <Dialog open={rateDlg} onClose={() => setRateDlg(false)} maxWidth="xs" fullWidth>
        <DialogTitle>আজকের স্বর্ণ/রৌপ্যের দর</DialogTitle>
        <DialogContent><Stack spacing={2} sx={{ mt: 1 }}>
          <TextField select label="ধাতু" value={rateForm.metal_type} onChange={(e) => setRateForm({ ...rateForm, metal_type: e.target.value })}>
            <MenuItem value="gold">স্বর্ণ (Gold)</MenuItem><MenuItem value="silver">রৌপ্য (Silver)</MenuItem>
          </TextField>
          <TextField select label="ক্যারেট" value={rateForm.karat} onChange={(e) => setRateForm({ ...rateForm, karat: e.target.value })}>
            {['22K', '21K', '18K', 'traditional', '999', '925'].map((k) => <MenuItem key={k} value={k}>{k}</MenuItem>)}
          </TextField>
          <TextField type="number" label="প্রতি গ্রাম দর (৳)" value={rateForm.rate_per_gram} onChange={(e) => setRateForm({ ...rateForm, rate_per_gram: e.target.value })} />
        </Stack></DialogContent>
        <DialogActions><Button onClick={() => setRateDlg(false)}>বাতিল</Button><Button variant="contained" onClick={handleSaveRate}>সংরক্ষণ</Button></DialogActions>
      </Dialog>
    </Box>
  );
};

export default JewelleryPage;
