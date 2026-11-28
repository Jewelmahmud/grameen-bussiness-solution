import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Dialog, DialogActions, DialogContent,
  DialogTitle, MenuItem, Stack, Tab, Table, TableBody, TableCell, TableHead,
  TableRow, Tabs, TextField, Typography,
} from '@mui/material';
import { distributionApi } from '../services/ErpApiService';

const fmtMoney = (n) => `৳${Number(n || 0).toLocaleString('bn-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const DistributionPage = ({ api = distributionApi }) => {
  const [tab, setTab] = useState(0);
  const [territories, setTerritories] = useState([]);
  const [reps, setReps] = useState([]);
  const [dealers, setDealers] = useState([]);
  const [orders, setOrders] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [dlg, setDlg] = useState('');
  const [terrForm, setTerrForm] = useState({ code: '', name: '', region: '' });
  const [repForm, setRepForm] = useState({ name: '', phone: '', territory_uuid: '', monthly_target: '0', commission_rate: '0' });
  const [dealerForm, setDealerForm] = useState({ dealer_code: '', name: '', phone: '', territory_uuid: '', rep_uuid: '', credit_limit: '0', commission_rate: '0' });
  const [orderForm, setOrderForm] = useState({ dealer_uuid: '', subtotal: '', paid_amount: '0', notes: '' });
  const [colForm, setColForm] = useState({ dealer_uuid: '', amount: '', method: 'cash', reference: '' });

  const loadAll = useCallback(async () => {
    setError('');
    try {
      const [t, r, d, o] = await Promise.all([api.listTerritories(), api.listReps(), api.listDealers(), api.listOrders()]);
      setTerritories(Array.isArray(t) ? t : []);
      setReps(Array.isArray(r) ? r : []);
      setDealers(Array.isArray(d) ? d : []);
      setOrders(Array.isArray(o) ? o : []);
    } catch (e) { setError(e?.response?.data?.message || e?.message || 'ডিস্ট্রিবিউশন তথ্য লোড ব্যর্থ'); }
  }, [api]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const submit = async (fn, msg) => {
    setError('');
    try {
      await fn();
      setDlg('');
      setNotice(msg);
      await loadAll();
    } catch (e) { setError(e?.response?.data?.message || e?.message || 'সংরক্ষণ ব্যর্থ'); }
  };

  return (
    <Box sx={{ p: { xs: 1, md: 3 } }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} sx={{ mb: 2 }}>
        <Typography variant="h5" fontWeight={700}>ডিস্ট্রিবিউশন ও ডিলার (Distribution & Dealer)</Typography>
        <Stack direction="row" spacing={1} flexWrap="wrap">
          <Button variant="outlined" onClick={() => setDlg('territory')}>নতুন টেরিটরি</Button>
          <Button variant="outlined" onClick={() => setDlg('rep')}>নতুন প্রতিনিধি</Button>
          <Button variant="outlined" onClick={() => setDlg('dealer')}>নতুন ডিলার</Button>
          <Button variant="contained" onClick={() => setDlg('order')}>ডিলার অর্ডার</Button>
          <Button variant="contained" color="success" onClick={() => setDlg('collection')}>আদায়</Button>
        </Stack>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}

      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }}>
        <Tab label={`ডিলার (${dealers.length})`} />
        <Tab label={`ডিলার অর্ডার (${orders.length})`} />
        <Tab label={`বিক্রয় প্রতিনিধি (${reps.length})`} />
        <Tab label={`টেরিটরি (${territories.length})`} />
      </Tabs>

      {tab === 0 && (
        <Card variant="outlined"><CardContent>
          <Table size="small">
            <TableHead><TableRow>
              <TableCell>কোড</TableCell><TableCell>নাম ও ফোন</TableCell><TableCell>টেরিটরি</TableCell>
              <TableCell align="right">ক্রেডিট লিমিট</TableCell><TableCell align="right">বর্তমান বাকি</TableCell><TableCell align="right">কমিশন %</TableCell>
            </TableRow></TableHead>
            <TableBody>
              {dealers.length === 0 ? <TableRow><TableCell colSpan={6} align="center">কোনো ডিলার নেই</TableCell></TableRow> : dealers.map((d) => (
                <TableRow key={d.dealer_uuid}>
                  <TableCell>{d.dealer_code}</TableCell>
                  <TableCell>{d.name} ({d.phone})</TableCell>
                  <TableCell>{d.territory_name || '—'}</TableCell>
                  <TableCell align="right">{fmtMoney(d.credit_limit)}</TableCell>
                  <TableCell align="right"><strong>{fmtMoney(d.current_due)}</strong></TableCell>
                  <TableCell align="right">{d.commission_rate}%</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent></Card>
      )}

      {tab === 1 && (
        <Card variant="outlined"><CardContent>
          <Table size="small">
            <TableHead><TableRow>
              <TableCell>অর্ডার নং</TableCell><TableCell>তারিখ</TableCell><TableCell>ডিলার</TableCell>
              <TableCell align="right">মোট</TableCell><TableCell align="right">কমিশন</TableCell><TableCell align="right">নিট বিল</TableCell><TableCell align="right">পরিশোধিত</TableCell>
            </TableRow></TableHead>
            <TableBody>
              {orders.length === 0 ? <TableRow><TableCell colSpan={7} align="center">কোনো অর্ডার নেই</TableCell></TableRow> : orders.map((o) => (
                <TableRow key={o.order_uuid}>
                  <TableCell>{o.order_number}</TableCell><TableCell>{o.order_date}</TableCell><TableCell>{o.dealer_name}</TableCell>
                  <TableCell align="right">{fmtMoney(o.subtotal)}</TableCell><TableCell align="right">{fmtMoney(o.commission_amount)}</TableCell>
                  <TableCell align="right"><strong>{fmtMoney(o.net_amount)}</strong></TableCell><TableCell align="right">{fmtMoney(o.paid_amount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent></Card>
      )}

      {tab === 2 && (
        <Card variant="outlined"><CardContent>
          <Table size="small">
            <TableHead><TableRow>
              <TableCell>নাম</TableCell><TableCell>ফোন</TableCell><TableCell>টেরিটরি</TableCell>
              <TableCell align="right">মাসিক টার্গেট</TableCell><TableCell align="right">কমিশন %</TableCell>
            </TableRow></TableHead>
            <TableBody>
              {reps.length === 0 ? <TableRow><TableCell colSpan={5} align="center">কোনো প্রতিনিধি নেই</TableCell></TableRow> : reps.map((r) => (
                <TableRow key={r.rep_uuid}>
                  <TableCell>{r.name}</TableCell><TableCell>{r.phone}</TableCell><TableCell>{r.territory_name || '—'}</TableCell>
                  <TableCell align="right">{fmtMoney(r.monthly_target)}</TableCell><TableCell align="right">{r.commission_rate}%</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent></Card>
      )}

      {tab === 3 && (
        <Card variant="outlined"><CardContent>
          <Table size="small">
            <TableHead><TableRow><TableCell>কোড</TableCell><TableCell>নাম</TableCell><TableCell>অঞ্চল</TableCell></TableRow></TableHead>
            <TableBody>
              {territories.length === 0 ? <TableRow><TableCell colSpan={3} align="center">কোনো টেরিটরি নেই</TableCell></TableRow> : territories.map((t) => (
                <TableRow key={t.territory_uuid}><TableCell>{t.code}</TableCell><TableCell>{t.name}</TableCell><TableCell>{t.region || '—'}</TableCell></TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent></Card>
      )}

      <Dialog open={dlg === 'territory'} onClose={() => setDlg('')} maxWidth="xs" fullWidth>
        <DialogTitle>নতুন টেরিটরি</DialogTitle>
        <DialogContent><Stack spacing={2} sx={{ mt: 1 }}>
          <TextField label="কোড (যেমন: DHK-N)" value={terrForm.code} onChange={(e) => setTerrForm({ ...terrForm, code: e.target.value })} />
          <TextField label="নাম" value={terrForm.name} onChange={(e) => setTerrForm({ ...terrForm, name: e.target.value })} />
          <TextField label="অঞ্চল (ঐচ্ছিক)" value={terrForm.region} onChange={(e) => setTerrForm({ ...terrForm, region: e.target.value })} />
        </Stack></DialogContent>
        <DialogActions><Button onClick={() => setDlg('')}>বাতিল</Button><Button variant="contained" onClick={() => submit(() => api.createTerritory(terrForm), 'টেরিটরি যোগ হয়েছে')}>সংরক্ষণ</Button></DialogActions>
      </Dialog>

      <Dialog open={dlg === 'rep'} onClose={() => setDlg('')} maxWidth="xs" fullWidth>
        <DialogTitle>নতুন বিক্রয় প্রতিনিধি</DialogTitle>
        <DialogContent><Stack spacing={2} sx={{ mt: 1 }}>
          <TextField label="নাম" value={repForm.name} onChange={(e) => setRepForm({ ...repForm, name: e.target.value })} />
          <TextField label="ফোন" value={repForm.phone} onChange={(e) => setRepForm({ ...repForm, phone: e.target.value })} />
          <TextField select label="টেরিটরি" value={repForm.territory_uuid} onChange={(e) => setRepForm({ ...repForm, territory_uuid: e.target.value })}>
            <MenuItem value="">নির্বাচন করুন</MenuItem>
            {territories.map((t) => <MenuItem key={t.territory_uuid} value={t.territory_uuid}>{t.name}</MenuItem>)}
          </TextField>
          <TextField type="number" label="মাসিক টার্গেট (৳)" value={repForm.monthly_target} onChange={(e) => setRepForm({ ...repForm, monthly_target: e.target.value })} />
          <TextField type="number" label="কমিশন (%)" value={repForm.commission_rate} onChange={(e) => setRepForm({ ...repForm, commission_rate: e.target.value })} />
        </Stack></DialogContent>
        <DialogActions><Button onClick={() => setDlg('')}>বাতিল</Button><Button variant="contained" onClick={() => submit(() => api.createRep({ ...repForm, monthly_target: Number(repForm.monthly_target), commission_rate: Number(repForm.commission_rate) }), 'প্রতিনিধি যোগ হয়েছে')}>সংরক্ষণ</Button></DialogActions>
      </Dialog>

      <Dialog open={dlg === 'dealer'} onClose={() => setDlg('')} maxWidth="xs" fullWidth>
        <DialogTitle>নতুন ডিলার</DialogTitle>
        <DialogContent><Stack spacing={2} sx={{ mt: 1 }}>
          <TextField label="ডিলার কোড (যেমন: D-01)" value={dealerForm.dealer_code} onChange={(e) => setDealerForm({ ...dealerForm, dealer_code: e.target.value })} />
          <TextField label="নাম" value={dealerForm.name} onChange={(e) => setDealerForm({ ...dealerForm, name: e.target.value })} />
          <TextField label="ফোন" value={dealerForm.phone} onChange={(e) => setDealerForm({ ...dealerForm, phone: e.target.value })} />
          <TextField type="number" label="ক্রেডিট লিমিট (৳)" value={dealerForm.credit_limit} onChange={(e) => setDealerForm({ ...dealerForm, credit_limit: e.target.value })} />
          <TextField type="number" label="কমিশন (%)" value={dealerForm.commission_rate} onChange={(e) => setDealerForm({ ...dealerForm, commission_rate: e.target.value })} />
        </Stack></DialogContent>
        <DialogActions><Button onClick={() => setDlg('')}>বাতিল</Button><Button variant="contained" onClick={() => submit(() => api.createDealer({ ...dealerForm, credit_limit: Number(dealerForm.credit_limit), commission_rate: Number(dealerForm.commission_rate) }), 'ডিলার যোগ হয়েছে')}>সংরক্ষণ</Button></DialogActions>
      </Dialog>

      <Dialog open={dlg === 'order'} onClose={() => setDlg('')} maxWidth="xs" fullWidth>
        <DialogTitle>নতুন ডিলার অর্ডার</DialogTitle>
        <DialogContent><Stack spacing={2} sx={{ mt: 1 }}>
          <TextField select label="ডিলার" value={orderForm.dealer_uuid} onChange={(e) => setOrderForm({ ...orderForm, dealer_uuid: e.target.value })}>
            {dealers.map((d) => <MenuItem key={d.dealer_uuid} value={d.dealer_uuid}>{d.name} ({d.dealer_code})</MenuItem>)}
          </TextField>
          <TextField type="number" label="মোট পরিমাণ (৳)" value={orderForm.subtotal} onChange={(e) => setOrderForm({ ...orderForm, subtotal: e.target.value })} />
          <TextField type="number" label="তাৎক্ষণিক পরিশোধ (৳)" value={orderForm.paid_amount} onChange={(e) => setOrderForm({ ...orderForm, paid_amount: e.target.value })} />
        </Stack></DialogContent>
        <DialogActions><Button onClick={() => setDlg('')}>বাতিল</Button><Button variant="contained" onClick={() => submit(() => api.createOrder({ ...orderForm, subtotal: Number(orderForm.subtotal), paid_amount: Number(orderForm.paid_amount) }), 'ডিলার অর্ডার তৈরি হয়েছে')}>সংরক্ষণ</Button></DialogActions>
      </Dialog>

      <Dialog open={dlg === 'collection'} onClose={() => setDlg('')} maxWidth="xs" fullWidth>
        <DialogTitle>ডিলার বাকি আদায়</DialogTitle>
        <DialogContent><Stack spacing={2} sx={{ mt: 1 }}>
          <TextField select label="ডিলার" value={colForm.dealer_uuid} onChange={(e) => setColForm({ ...colForm, dealer_uuid: e.target.value })}>
            {dealers.map((d) => <MenuItem key={d.dealer_uuid} value={d.dealer_uuid}>{d.name} (বাকি: {fmtMoney(d.current_due)})</MenuItem>)}
          </TextField>
          <TextField type="number" label="আদায়ের পরিমাণ (৳)" value={colForm.amount} onChange={(e) => setColForm({ ...colForm, amount: e.target.value })} />
          <TextField label="রেফারেন্স (ঐচ্ছিক)" value={colForm.reference} onChange={(e) => setColForm({ ...colForm, reference: e.target.value })} />
        </Stack></DialogContent>
        <DialogActions><Button onClick={() => setDlg('')}>বাতিল</Button><Button variant="contained" color="success" onClick={() => submit(() => api.createCollection({ ...colForm, amount: Number(colForm.amount) }), 'আদায় সংরক্ষিত হয়েছে')}>সংরক্ষণ</Button></DialogActions>
      </Dialog>
    </Box>
  );
};

export default DistributionPage;
