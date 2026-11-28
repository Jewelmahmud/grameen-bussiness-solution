import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { purchasingApi } from '../services/ErpApiService';
import { PAYMENT_METHODS, apiMessage } from './purchaseData';
import { formatMoney } from '../utils/format';

const money = (n) => formatMoney(n);
export const COST_TYPES = [
  ['freight', 'পরিবহন'], ['customs', 'শুল্ক'], ['insurance', 'বীমা'], ['handling', 'ওঠানামা'], ['other', 'অন্যান্য'],
];
const SPREAD = [['by_value', 'দাম অনুযায়ী'], ['by_quantity', 'পরিমাণ অনুযায়ী'], ['equal', 'সমান ভাগে']];
const EMPTY = { type: 'freight', amount: '', spread: 'by_value', method: 'cash' };
const native = { native: true };
const typeLabel = (key) => (COST_TYPES.find(([k]) => k === key) || [key, key])[1];

/** Money paid to bring an order's goods in. It raises the cost price of those products. */
const LandedCostPanel = ({ order, api = purchasingApi, onSaved }) => {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const received = (order.items || []).some((i) => i.received > 0);

  const load = useCallback(async () => {
    try {
      setData(await api.listLandedCosts(order.id));
    } catch (e) {
      setError(apiMessage(e, 'ল্যান্ডেড কস্ট লোড করা যায়নি'));
    }
  }, [api, order.id]);

  useEffect(() => { load(); }, [load]);

  const save = async () => {
    setSaving(true); setError(''); setNotice('');
    try {
      await api.addLandedCost(order.id, {
        cost_type: form.type, amount: Number(form.amount), allocation_method: form.spread, method: form.method,
      });
      setForm(EMPTY);
      setNotice('খরচ যোগ হয়েছে; পণ্যের ক্রয়মূল্য বেড়েছে');
      await load();
      if (onSaved) onSaved();
    } catch (e) {
      setError(apiMessage(e, 'খরচ যোগ করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const costs = data?.costs || [];

  return (
    <Box>
      <Typography variant="subtitle2" gutterBottom>ল্যান্ডেড কস্ট (পরিবহন, শুল্ক ইত্যাদি){data?.total_landed_cost ? `: ${money(data.total_landed_cost)}` : ''}</Typography>
      {error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 1 }}>{notice}</Alert>}
      {costs.length > 0 && (
        <>
          <Table size="small">
            <TableBody>
              {costs.map((c) => (
                <TableRow key={c.landed_cost_uuid}>
                  <TableCell>{typeLabel(c.cost_type)}</TableCell>
                  <TableCell>{String(c.created_at || '').slice(0, 10)}</TableCell>
                  <TableCell>{PAYMENT_METHODS.find((m) => m.value === c.method)?.label || '—'}</TableCell>
                  <TableCell align="right">{money(c.amount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Table size="small" sx={{ mt: 1 }}>
            <TableHead>
              <TableRow>
                <TableCell>পণ্য</TableCell>
                <TableCell align="right">ভাগের খরচ</TableCell>
                <TableCell align="right">নতুন ক্রয়মূল্য</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {(data.allocation || []).map((a) => (
                <TableRow key={a.product_uuid}>
                  <TableCell>{a.product_name}</TableCell>
                  <TableCell align="right">{money(a.allocated_cost ?? a.allocated)}</TableCell>
                  <TableCell align="right">{a.new_cost !== undefined ? money(a.new_cost) : '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </>
      )}
      {!received && <Typography variant="body2" color="text.secondary">পণ্য গ্রহণের পর এখানে খরচ যোগ করা যাবে।</Typography>}
      {received && order.status !== 'cancelled' && (
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ mt: 2 }} alignItems={{ md: 'center' }}>
          <TextField select size="small" label="খরচের ধরন" value={form.type} SelectProps={native} onChange={set('type')}>
            {COST_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </TextField>
          <TextField type="number" size="small" label="খরচ (৳)" value={form.amount} inputProps={{ min: 0, step: 'any' }} onChange={set('amount')} />
          <TextField select size="small" label="ভাগ" value={form.spread} SelectProps={native} onChange={set('spread')}>
            {SPREAD.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </TextField>
          <TextField select size="small" label="কোন মাধ্যমে দেওয়া হলো" value={form.method} SelectProps={native} onChange={set('method')}>
            {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </TextField>
          <Button variant="outlined" onClick={save} disabled={saving || !(Number(form.amount) > 0)} sx={{ flexShrink: 0 }}>খরচ যোগ করুন</Button>
        </Stack>
      )}
    </Box>
  );
};

export default LandedCostPanel;
