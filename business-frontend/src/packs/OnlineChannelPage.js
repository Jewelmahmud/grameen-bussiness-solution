import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Chip, Dialog, DialogActions, DialogContent,
  DialogTitle, MenuItem, Stack, Table, TableBody, TableCell, TableHead,
  TableRow, TextField, Typography,
} from '@mui/material';
import { onlineChannelApi } from '../services/ErpApiService';

const fmtMoney = (n) => `৳${Number(n || 0).toLocaleString('bn-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const OnlineChannelPage = ({ api = onlineChannelApi }) => {
  const [orders, setOrders] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [courierTarget, setCourierTarget] = useState(null);
  const [courierForm, setCourierForm] = useState({ courier_name: 'steadfast', tracking_code: '' });
  const [form, setForm] = useState({
    channel: 'facebook', customer_name: '', customer_phone: '', delivery_address: '',
    district: 'Dhaka', item_name: '', quantity: '1', unit_price: '', delivery_charge: '60', advance_paid: '0',
  });

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await api.listOrders();
      setOrders(Array.isArray(res) ? res : []);
    } catch (e) { setError(e?.response?.data?.message || e?.message || 'অনলাইন অর্ডার লোড ব্যর্থ'); }
  }, [api]);

  useEffect(() => { load(); }, [load]);

  const handleCreate = async () => {
    setError('');
    try {
      await api.createOrder({
        channel: form.channel,
        customer_name: form.customer_name,
        customer_phone: form.customer_phone,
        delivery_address: form.delivery_address,
        district: form.district,
        delivery_charge: Number(form.delivery_charge || 0),
        advance_paid: Number(form.advance_paid || 0),
        items: [{ name: form.item_name, quantity: Number(form.quantity), unit_price: Number(form.unit_price) }],
      });
      setAddOpen(false);
      setNotice('অনলাইন অর্ডার তৈরি হয়েছে');
      await load();
    } catch (e) { setError(e?.response?.data?.message || e?.message || 'অর্ডার তৈরি ব্যর্থ'); }
  };

  const handleCourier = async () => {
    if (!courierTarget) return;
    setError('');
    try {
      await api.assignCourier(courierTarget.order_uuid, courierForm);
      setCourierTarget(null);
      setNotice('কুরিয়ার অ্যাসাইন ও শিপড করা হয়েছে');
      await load();
    } catch (e) { setError(e?.response?.data?.message || e?.message || 'কুরিয়ার অ্যাসাইন ব্যর্থ'); }
  };

  const handleStatus = async (orderUuid, status) => {
    setError('');
    try {
      await api.updateStatus(orderUuid, { status });
      setNotice('স্ট্যাটাস আপডেট হয়েছে');
      await load();
    } catch (e) { setError(e?.response?.data?.message || e?.message || 'স্ট্যাটাস আপডেট ব্যর্থ'); }
  };

  return (
    <Box sx={{ p: { xs: 1, md: 3 } }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
        <Typography variant="h5" fontWeight={700}>অনলাইন ও এফ-কমার্স অর্ডার (Online Channel)</Typography>
        <Button variant="contained" onClick={() => setAddOpen(true)}>নতুন অনলাইন অর্ডার</Button>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}

      <Card variant="outlined"><CardContent>
        <Table size="small">
          <TableHead><TableRow>
            <TableCell>অর্ডার নং</TableCell><TableCell>চ্যানেল</TableCell><TableCell>গ্রাহক ও ঠিকানা</TableCell>
            <TableCell align="right">মোট</TableCell><TableCell align="right">COD বাকি</TableCell>
            <TableCell>কুরিয়ার</TableCell><TableCell>স্ট্যাটাস</TableCell><TableCell align="right">অ্যাকশন</TableCell>
          </TableRow></TableHead>
          <TableBody>
            {orders.length === 0 ? <TableRow><TableCell colSpan={8} align="center">কোনো অনলাইন অর্ডার নেই</TableCell></TableRow> : orders.map((o) => (
              <TableRow key={o.order_uuid}>
                <TableCell>{o.order_number}</TableCell>
                <TableCell><Chip size="small" label={o.channel} /></TableCell>
                <TableCell>{o.customer_name} ({o.customer_phone}) — {o.delivery_address}</TableCell>
                <TableCell align="right">{fmtMoney(Number(o.subtotal) + Number(o.delivery_charge))}</TableCell>
                <TableCell align="right"><strong>{fmtMoney(o.cod_amount)}</strong></TableCell>
                <TableCell>{o.courier_name ? `${o.courier_name} (${o.tracking_code || '—'})` : '—'}</TableCell>
                <TableCell><Chip size="small" label={o.status} color={o.status === 'delivered' ? 'success' : 'info'} /></TableCell>
                <TableCell align="right">
                  <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                    {['new', 'confirmed', 'packed'].includes(o.status) && (
                      <Button size="small" variant="outlined" onClick={() => setCourierTarget(o)}>কুরিয়ার</Button>
                    )}
                    {o.status === 'shipped' && (
                      <Button size="small" color="success" onClick={() => handleStatus(o.order_uuid, 'delivered')}>ডেলিভার্ড</Button>
                    )}
                  </Stack>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent></Card>

      <Dialog open={addOpen} onClose={() => setAddOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>নতুন এফ-কমার্স / অনলাইন অর্ডার</DialogTitle>
        <DialogContent><Stack spacing={2} sx={{ mt: 1 }}>
          <TextField select label="চ্যানেল" value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })}>
            <MenuItem value="facebook">Facebook</MenuItem><MenuItem value="whatsapp">WhatsApp</MenuItem>
            <MenuItem value="instagram">Instagram</MenuItem><MenuItem value="website">Website</MenuItem>
          </TextField>
          <TextField label="গ্রাহকের নাম" value={form.customer_name} onChange={(e) => setForm({ ...form, customer_name: e.target.value })} />
          <TextField label="ফোন" value={form.customer_phone} onChange={(e) => setForm({ ...form, customer_phone: e.target.value })} />
          <TextField label="ডেলিভারি ঠিকানা" value={form.delivery_address} onChange={(e) => setForm({ ...form, delivery_address: e.target.value })} />
          <TextField label="পণ্যের নাম" value={form.item_name} onChange={(e) => setForm({ ...form, item_name: e.target.value })} />
          <TextField type="number" label="দাম (৳)" value={form.unit_price} onChange={(e) => setForm({ ...form, unit_price: e.target.value })} />
          <TextField type="number" label="ডেলিভারি চার্জ (৳)" value={form.delivery_charge} onChange={(e) => setForm({ ...form, delivery_charge: e.target.value })} />
          <TextField type="number" label="অগ্রিম (৳)" value={form.advance_paid} onChange={(e) => setForm({ ...form, advance_paid: e.target.value })} />
        </Stack></DialogContent>
        <DialogActions><Button onClick={() => setAddOpen(false)}>বাতিল</Button><Button variant="contained" onClick={handleCreate}>সংরক্ষণ</Button></DialogActions>
      </Dialog>

      <Dialog open={Boolean(courierTarget)} onClose={() => setCourierTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle>কুরিয়ার অ্যাসাইন করুন</DialogTitle>
        <DialogContent><Stack spacing={2} sx={{ mt: 1 }}>
          <TextField select label="কুরিয়ার" value={courierForm.courier_name} onChange={(e) => setCourierForm({ ...courierForm, courier_name: e.target.value })}>
            <MenuItem value="steadfast">Steadfast</MenuItem><MenuItem value="pathao">Pathao</MenuItem>
            <MenuItem value="redx">RedX</MenuItem><MenuItem value="sundarban">Sundarban</MenuItem>
          </TextField>
          <TextField label="ট্র্যাকিং কোড" value={courierForm.tracking_code} onChange={(e) => setCourierForm({ ...courierForm, tracking_code: e.target.value })} />
        </Stack></DialogContent>
        <DialogActions><Button onClick={() => setCourierTarget(null)}>বাতিল</Button><Button variant="contained" onClick={handleCourier}>শিপ করুন</Button></DialogActions>
      </Dialog>
    </Box>
  );
};

export default OnlineChannelPage;
