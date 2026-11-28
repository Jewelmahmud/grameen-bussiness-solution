import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Paper, Stack, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { Add as AddIcon } from '@mui/icons-material';
import { purchasingApi } from '../services/ErpApiService';
import { apiMessage } from './purchaseData';
import { formatDate, formatMoney } from '../utils/format';
import ListExportButtons from '../components/ListExportButtons';

const money = (n) => formatMoney(n);
const asList = (v) => (Array.isArray(v) ? v : v?.items || []);
const EMPTY = { supplier: '', order: '', amount: '', reason: '' };
const native = { native: true };

const COLUMNS = [
  { label: 'নম্বর', value: (r) => r.debit_note_number },
  { label: 'তারিখ', value: (r) => r.debit_date || '', text: (r) => formatDate(r.debit_date) },
  { label: 'সরবরাহকারী', value: (r) => r.supplier_name || '' },
  { label: 'ক্রয় আদেশ', value: (r) => r.po_number || '' },
  { label: 'কারণ', value: (r) => r.reason || '' },
  { label: 'পরিমাণ', value: (r) => Number(r.amount || 0), text: (r) => formatMoney(r.amount) },
  { label: 'অবস্থা', value: (r) => (r.status === 'cancelled' ? 'বাতিল' : 'কার্যকর') },
];

/** Debit notes: what we take off a supplier's bill (damaged or short goods, agreed discounts). */
const DebitNotesTab = ({ api = purchasingApi, onChanged }) => {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState(null);
  const [formError, setFormError] = useState('');
  const [suppliers, setSuppliers] = useState([]);
  const [orders, setOrders] = useState([]);
  const [cancelling, setCancelling] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = await api.listDebitNotes();
      setRows(Array.isArray(list) ? list : []);
    } catch (e) {
      setError(apiMessage(e, 'ডেবিট নোটের তালিকা লোড করা যায়নি'));
    }
  }, [api]);

  useEffect(() => { load(); }, [load]);

  const openForm = async () => {
    setForm(EMPTY); setFormError(''); setNotice(''); setOrders([]);
    try {
      setSuppliers(asList(await api.listSuppliers({ limit: 200 })));
    } catch (e) {
      setFormError(apiMessage(e, 'সরবরাহকারীর তালিকা লোড করা যায়নি'));
    }
  };

  const chooseSupplier = async (supplier) => {
    setForm((f) => ({ ...f, supplier, order: '' }));
    setOrders([]);
    if (!supplier) return;
    try {
      const list = asList(await api.listPurchaseOrders({ supplier_uuid: supplier, limit: 200 }));
      setOrders(list.filter((o) => o.status !== 'cancelled' && Number(o.payable) > 0));
    } catch (e) {
      setFormError(apiMessage(e, 'ক্রয় আদেশ লোড করা যায়নি'));
    }
  };

  const save = async () => {
    setSaving(true); setFormError('');
    try {
      const made = await api.createDebitNote({
        supplier_uuid: form.supplier,
        ...(form.order ? { po_uuid: form.order } : {}),
        amount: Number(form.amount),
        reason: form.reason.trim(),
      });
      setForm(null);
      setNotice(`ডেবিট নোট ${made?.debit_note_number || ''} সংরক্ষিত হয়েছে; সরবরাহকারীর দেনা কমেছে`);
      await load();
      if (onChanged) onChanged();
    } catch (e) {
      setFormError(apiMessage(e, 'ডেবিট নোট সংরক্ষণ করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  const cancel = async () => {
    const note = cancelling;
    setCancelling(null); setError('');
    try {
      await api.cancelDebitNote(note.debit_note_uuid);
      setNotice(`ডেবিট নোট ${note.debit_note_number} বাতিল হয়েছে; দেনা আগের মতো`);
      await load();
      if (onChanged) onChanged();
    } catch (e) {
      setError(apiMessage(e, 'ডেবিট নোট বাতিল করা যায়নি'));
    }
  };

  const ready = form && form.supplier && Number(form.amount) > 0 && form.reason.trim();

  return (
    <Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} sx={{ mb: 2 }}>
        <Typography variant="body2" color="text.secondary">ডেবিট নোট সরবরাহকারীর দেনা কমায় এবং হিসাবে মজুত পণ্যের মূল্য কমায়।</Typography>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <ListExportButtons title="ডেবিট নোট" filename="debit-notes" columns={COLUMNS} rows={rows || []} />
          <Button variant="contained" startIcon={<AddIcon />} onClick={openForm}>নতুন ডেবিট নোট</Button>
        </Stack>
      </Stack>
      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}
      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>নম্বর</TableCell>
              <TableCell>তারিখ</TableCell>
              <TableCell>সরবরাহকারী</TableCell>
              <TableCell>ক্রয় আদেশ</TableCell>
              <TableCell>কারণ</TableCell>
              <TableCell align="right">পরিমাণ</TableCell>
              <TableCell>অবস্থা</TableCell>
              <TableCell align="right">কার্যক্রম</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows && rows.length === 0 && <TableRow><TableCell colSpan={8} align="center" sx={{ py: 3 }}>কোনো ডেবিট নোট নেই</TableCell></TableRow>}
            {(rows || []).map((n) => (
              <TableRow key={n.debit_note_uuid}>
                <TableCell sx={{ fontWeight: 600 }}>{n.debit_note_number}</TableCell>
                <TableCell>{formatDate(n.debit_date)}</TableCell>
                <TableCell>{n.supplier_name}</TableCell>
                <TableCell>{n.po_number || '—'}</TableCell>
                <TableCell>{n.reason}</TableCell>
                <TableCell align="right">{money(n.amount)}</TableCell>
                <TableCell>
                  <Chip size="small" color={n.status === 'cancelled' ? 'default' : 'success'} label={n.status === 'cancelled' ? 'বাতিল' : 'কার্যকর'} />
                </TableCell>
                <TableCell align="right">
                  {n.status !== 'cancelled' && (
                    <Button size="small" color="error" aria-label={`বাতিল: ${n.debit_note_number}`} onClick={() => setCancelling(n)}>বাতিল</Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      {form && (
        <Dialog open onClose={() => setForm(null)} maxWidth="sm" fullWidth>
          <DialogTitle>নতুন ডেবিট নোট</DialogTitle>
          <DialogContent dividers>
            {formError && <Alert severity="error" sx={{ mb: 2 }}>{formError}</Alert>}
            <Stack spacing={2}>
              <TextField select label="সরবরাহকারী" value={form.supplier} SelectProps={native} InputLabelProps={{ shrink: true }}
                onChange={(e) => chooseSupplier(e.target.value)}>
                <option value="">নির্বাচন করুন</option>
                {suppliers.map((s) => <option key={s.supplier_uuid} value={s.supplier_uuid}>{s.name}</option>)}
              </TextField>
              <TextField select label="ক্রয় আদেশ (ঐচ্ছিক)" value={form.order} SelectProps={native} InputLabelProps={{ shrink: true }}
                onChange={(e) => setForm((f) => ({ ...f, order: e.target.value }))}>
                <option value="">কোনো আদেশ নয়</option>
                {orders.map((o) => <option key={o.po_uuid} value={o.po_uuid}>{`${o.po_number} · বাকি ${money(o.payable)}`}</option>)}
              </TextField>
              <TextField type="number" label="পরিমাণ (৳)" value={form.amount} inputProps={{ min: 0, step: 'any' }}
                onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} />
              <TextField label="কারণ" value={form.reason} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))} />
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setForm(null)}>ফিরে যান</Button>
            <Button variant="contained" onClick={save} disabled={!ready || saving}>ডেবিট নোট সংরক্ষণ করুন</Button>
          </DialogActions>
        </Dialog>
      )}
      {cancelling && (
        <Dialog open onClose={() => setCancelling(null)} maxWidth="xs" fullWidth>
          <DialogTitle>{cancelling.debit_note_number} বাতিল</DialogTitle>
          <DialogContent>
            <Typography variant="body2">{money(cancelling.amount)} আবার সরবরাহকারীর দেনায় যোগ হবে এবং হিসাবের লেখা উল্টে যাবে।</Typography>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setCancelling(null)}>ফিরে যান</Button>
            <Button variant="contained" color="error" onClick={cancel}>নোট বাতিল করুন</Button>
          </DialogActions>
        </Dialog>
      )}
    </Box>
  );
};

export default DebitNotesTab;
