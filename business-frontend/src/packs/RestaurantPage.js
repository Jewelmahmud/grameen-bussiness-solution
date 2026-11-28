import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Chip, Dialog, DialogActions, DialogContent,
  DialogTitle, Grid, MenuItem, Stack, Tab, Table, TableBody, TableCell, TableHead,
  TableRow, Tabs, TextField, Typography,
} from '@mui/material';
import { restaurantApi } from '../services/ErpApiService';

const fmtMoney = (n) => `৳${Number(n || 0).toLocaleString('bn-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const KOT_LABELS = { pending: 'অপেক্ষমাণ', preparing: 'রান্না হচ্ছে', ready: 'প্রস্তুত', served: 'পরিবেশিত', cancelled: 'বাতিল' };
const TABLE_LABELS = { available: 'ফাঁকা', occupied: 'ব্যস্ত', reserved: 'সংরক্ষিত', cleaning: 'পরিষ্কার হচ্ছে' };

const RestaurantPage = ({ api = restaurantApi }) => {
  const [tab, setTab] = useState(0);
  const [tables, setTables] = useState([]);
  const [kots, setKots] = useState([]);
  const [recipes, setRecipes] = useState([]);
  const [wastage, setWastage] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [tableDlg, setTableDlg] = useState(false);
  const [tableForm, setTableForm] = useState({ table_number: '', name: '', capacity: '4', area: 'Main Hall' });

  const [kotDlg, setKotDlg] = useState(false);
  const [kotForm, setKotForm] = useState({ table_uuid: '', order_type: 'dine_in', item_name: '', quantity: '1', unit_price: '' });

  const loadAll = useCallback(async () => {
    setError('');
    try {
      const [tRes, kRes, rRes, wRes] = await Promise.all([
        api.listTables(), api.listKots(), api.listRecipes(), api.listWastage(),
      ]);
      setTables(Array.isArray(tRes) ? tRes : []);
      setKots(Array.isArray(kRes) ? kRes : []);
      setRecipes(Array.isArray(rRes) ? rRes : []);
      setWastage(Array.isArray(wRes) ? wRes : []);
    } catch (e) {
      setError(e?.response?.data?.message || e?.message || 'রেস্তোরাঁ তথ্য লোড করতে ব্যর্থ');
    }
  }, [api]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const handleCreateTable = async () => {
    setError('');
    try {
      await api.createTable({ ...tableForm, capacity: Number(tableForm.capacity) });
      setTableDlg(false);
      setTableForm({ table_number: '', name: '', capacity: '4', area: 'Main Hall' });
      setNotice('নতুন টেবিল যোগ হয়েছে');
      await loadAll();
    } catch (e) { setError(e?.response?.data?.message || e?.message || 'টেবিল যোগ ব্যর্থ'); }
  };

  const handleCreateKot = async () => {
    setError('');
    try {
      await api.createKot({
        table_uuid: kotForm.table_uuid || null,
        order_type: kotForm.order_type,
        items: [{ name: kotForm.item_name, quantity: Number(kotForm.quantity), unit_price: Number(kotForm.unit_price || 0) }],
      });
      setKotDlg(false);
      setKotForm({ table_uuid: '', order_type: 'dine_in', item_name: '', quantity: '1', unit_price: '' });
      setNotice('KOT কিচেনে পাঠানো হয়েছে');
      await loadAll();
    } catch (e) { setError(e?.response?.data?.message || e?.message || 'KOT তৈরি ব্যর্থ'); }
  };

  const handleKotStatus = async (kotUuid, status) => {
    setError('');
    try {
      await api.updateKotStatus(kotUuid, { status });
      setNotice(`KOT স্ট্যাটাস "${KOT_LABELS[status] || status}" করা হয়েছে`);
      await loadAll();
    } catch (e) { setError(e?.response?.data?.message || e?.message || 'স্ট্যাটাস আপডেট ব্যর্থ'); }
  };

  return (
    <Box sx={{ p: { xs: 1, md: 3 } }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
        <Typography variant="h5" fontWeight={700}>রেস্তোরাঁ ও কিচেন (Restaurant & Kitchen)</Typography>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" onClick={() => setTableDlg(true)}>নতুন টেবিল</Button>
          <Button variant="contained" onClick={() => setKotDlg(true)}>নতুন KOT</Button>
        </Stack>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}

      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }}>
        <Tab label={`টেবিল (${tables.length})`} />
        <Tab label={`কিচেন টিকিট / KOT (${kots.length})`} />
        <Tab label={`রেসিপি ও ফুড কস্ট (${recipes.length})`} />
        <Tab label={`অপচয় (${wastage.length})`} />
      </Tabs>

      {tab === 0 && (
        <Grid container spacing={2}>
          {tables.length === 0 ? (
            <Grid item xs={12}><Alert severity="info">কোনো টেবিল যোগ করা হয়নি</Alert></Grid>
          ) : tables.map((t) => (
            <Grid item xs={12} sm={6} md={3} key={t.table_uuid}>
              <Card variant="outlined"><CardContent>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography variant="h6" fontWeight={700}>{t.table_number}</Typography>
                  <Chip size="small" label={TABLE_LABELS[t.status] || t.status} color={t.status === 'available' ? 'success' : 'warning'} />
                </Stack>
                <Typography variant="body2" color="text.secondary">{t.area} • আসন: {t.capacity}</Typography>
              </CardContent></Card>
            </Grid>
          ))}
        </Grid>
      )}

      {tab === 1 && (
        <Card variant="outlined"><CardContent>
          <Table size="small">
            <TableHead><TableRow>
              <TableCell>KOT নং</TableCell><TableCell>টেবিল / ধরন</TableCell><TableCell>আইটেম</TableCell>
              <TableCell align="right">মোট</TableCell><TableCell>স্ট্যাটাস</TableCell><TableCell align="right">অ্যাকশন</TableCell>
            </TableRow></TableHead>
            <TableBody>
              {kots.length === 0 ? (
                <TableRow><TableCell colSpan={6} align="center">কোনো KOT নেই</TableCell></TableRow>
              ) : kots.map((k) => (
                <TableRow key={k.kot_uuid}>
                  <TableCell>{k.kot_number}</TableCell>
                  <TableCell>{k.table_number || k.order_type}</TableCell>
                  <TableCell>{Array.isArray(k.items) ? k.items.map((i) => `${i.name} ×${i.quantity}`).join(', ') : ''}</TableCell>
                  <TableCell align="right">{fmtMoney(k.total_amount)}</TableCell>
                  <TableCell><Chip size="small" label={KOT_LABELS[k.status] || k.status} /></TableCell>
                  <TableCell align="right">
                    {k.status === 'pending' && <Button size="small" onClick={() => handleKotStatus(k.kot_uuid, 'preparing')}>রান্না শুরু</Button>}
                    {k.status === 'preparing' && <Button size="small" onClick={() => handleKotStatus(k.kot_uuid, 'ready')}>প্রস্তুত</Button>}
                    {k.status === 'ready' && <Button size="small" color="success" onClick={() => handleKotStatus(k.kot_uuid, 'served')}>পরিবেশন</Button>}
                  </TableCell>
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
              <TableCell>মেনু আইটেম</TableCell><TableCell align="right">ফুড কস্ট</TableCell>
              <TableCell align="right">বিক্রয়মূল্য</TableCell><TableCell align="right">ফুড কস্ট %</TableCell>
            </TableRow></TableHead>
            <TableBody>
              {recipes.length === 0 ? (
                <TableRow><TableCell colSpan={4} align="center">কোনো রেসিপি সংরক্ষিত নেই</TableCell></TableRow>
              ) : recipes.map((r) => (
                <TableRow key={r.recipe_uuid}>
                  <TableCell>{r.menu_product_name}</TableCell>
                  <TableCell align="right">{fmtMoney(r.total_food_cost)}</TableCell>
                  <TableCell align="right">{fmtMoney(r.selling_price)}</TableCell>
                  <TableCell align="right">{r.food_cost_pct}%</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent></Card>
      )}

      {tab === 3 && (
        <Card variant="outlined"><CardContent>
          <Table size="small">
            <TableHead><TableRow>
              <TableCell>তারিখ</TableCell><TableCell>পণ্য</TableCell><TableCell align="right">পরিমাণ</TableCell>
              <TableCell align="right">ক্ষতি</TableCell><TableCell>কারণ</TableCell>
            </TableRow></TableHead>
            <TableBody>
              {wastage.length === 0 ? (
                <TableRow><TableCell colSpan={5} align="center">কোনো অপচয় রেকর্ড নেই</TableCell></TableRow>
              ) : wastage.map((w) => (
                <TableRow key={w.wastage_uuid}>
                  <TableCell>{w.wastage_date}</TableCell><TableCell>{w.product_name}</TableCell>
                  <TableCell align="right">{w.quantity}</TableCell><TableCell align="right">{fmtMoney(w.total_cost)}</TableCell>
                  <TableCell>{w.reason}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent></Card>
      )}

      <Dialog open={tableDlg} onClose={() => setTableDlg(false)} maxWidth="xs" fullWidth>
        <DialogTitle>নতুন টেবিল যোগ করুন</DialogTitle>
        <DialogContent><Stack spacing={2} sx={{ mt: 1 }}>
          <TextField label="টেবিল নম্বর (যেমন: T-01)" value={tableForm.table_number} onChange={(e) => setTableForm({ ...tableForm, table_number: e.target.value })} />
          <TextField label="এরিয়া (যেমন: AC, Rooftop)" value={tableForm.area} onChange={(e) => setTableForm({ ...tableForm, area: e.target.value })} />
          <TextField type="number" label="আসন সংখ্যা" value={tableForm.capacity} onChange={(e) => setTableForm({ ...tableForm, capacity: e.target.value })} />
        </Stack></DialogContent>
        <DialogActions>
          <Button onClick={() => setTableDlg(false)}>বাতিল</Button>
          <Button variant="contained" onClick={handleCreateTable}>সংরক্ষণ</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={kotDlg} onClose={() => setKotDlg(false)} maxWidth="xs" fullWidth>
        <DialogTitle>নতুন কিচেন টিকিট (KOT)</DialogTitle>
        <DialogContent><Stack spacing={2} sx={{ mt: 1 }}>
          <TextField select label="টেবিল (ঐচ্ছিক)" value={kotForm.table_uuid} onChange={(e) => setKotForm({ ...kotForm, table_uuid: e.target.value })}>
            <MenuItem value="">টেকঅ্যাওয়ে / ডেলিভারি</MenuItem>
            {tables.map((t) => <MenuItem key={t.table_uuid} value={t.table_uuid}>{t.table_number} ({t.area})</MenuItem>)}
          </TextField>
          <TextField label="খাবারের নাম" value={kotForm.item_name} onChange={(e) => setKotForm({ ...kotForm, item_name: e.target.value })} />
          <TextField type="number" label="পরিমাণ" value={kotForm.quantity} onChange={(e) => setKotForm({ ...kotForm, quantity: e.target.value })} />
          <TextField type="number" label="দাম (৳)" value={kotForm.unit_price} onChange={(e) => setKotForm({ ...kotForm, unit_price: e.target.value })} />
        </Stack></DialogContent>
        <DialogActions>
          <Button onClick={() => setKotDlg(false)}>বাতিল</Button>
          <Button variant="contained" onClick={handleCreateKot}>কিচেনে পাঠান</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default RestaurantPage;
