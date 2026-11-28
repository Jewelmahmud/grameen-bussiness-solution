import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Paper, Stack, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { Add as AddIcon } from '@mui/icons-material';
import { purchasingApi } from '../services/ErpApiService';
import { apiMessage } from './purchaseData';
import { todayInDhaka } from '../finance/financeData';
import { formatDate, formatMoney } from '../utils/format';
import AttachmentsDialog from '../attachments/AttachmentsDialog';
import ListExportButtons from '../components/ListExportButtons';

const money = (n) => formatMoney(n);
const asList = (v) => (Array.isArray(v) ? v : v?.items || []);
export const differenceText = (difference) => `গ্রহণের চেয়ে ${money(Math.abs(difference))} ${difference > 0 ? 'বেশি' : 'কম'}`;
const emptyForm = () => ({ order: '', number: '', billDate: todayInDhaka(), dueDate: '', amount: '', notes: '' });
const native = { native: true };

const COLUMNS = [
  { label: 'বিল নম্বর', value: (r) => r.bill_number },
  { label: 'সরবরাহকারী', value: (r) => r.supplier_name || '' },
  { label: 'ক্রয় আদেশ', value: (r) => r.po_number || '' },
  { label: 'বিলের তারিখ', value: (r) => r.bill_date || '', text: (r) => formatDate(r.bill_date) },
  { label: 'পরিশোধের তারিখ', value: (r) => r.due_date || '', text: (r) => formatDate(r.due_date) },
  { label: 'পরিমাণ', value: (r) => Number(r.amount || 0), text: (r) => formatMoney(r.amount) },
  {
    label: 'যাচাই',
    value: (r) => {
      if (r.status === 'cancelled') return 'বাতিল';
      return r.matches ? 'মিলেছে' : differenceText(r.difference);
    },
  },
];

/** The supplier's own invoices, kept to check against what was received. What is owed comes from the order. */
const SupplierBillsTab = ({ api = purchasingApi }) => {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null);
  const [form, setForm] = useState(null);
  const [formError, setFormError] = useState('');
  const [orders, setOrders] = useState([]);
  const [cancelling, setCancelling] = useState(null);
  const [files, setFiles] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = await api.listSupplierBills();
      setRows(Array.isArray(list) ? list : []);
    } catch (e) {
      setError(apiMessage(e, 'বিলের তালিকা লোড করা যায়নি'));
    }
  }, [api]);

  useEffect(() => { load(); }, [load]);

  const openForm = async () => {
    setForm(emptyForm()); setFormError(''); setNotice(null);
    try {
      setOrders(asList(await api.listPurchaseOrders({ limit: 200 })).filter((o) => o.status !== 'cancelled'));
    } catch (e) {
      setFormError(apiMessage(e, 'ক্রয় আদেশ লোড করা যায়নি'));
    }
  };

  const save = async () => {
    setSaving(true); setFormError('');
    try {
      const made = await api.createSupplierBill({
        po_uuid: form.order,
        bill_number: form.number.trim(),
        bill_date: form.billDate,
        ...(form.dueDate ? { due_date: form.dueDate } : {}),
        amount: Number(form.amount),
        ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
      });
      setForm(null);
      const check = made?.check;
      setNotice(check && !check.matches
        ? { severity: 'warning', text: `বিল ${made.bill_number} সংরক্ষিত। ${differenceText(check.difference)}। মিলিয়ে দেখুন।` }
        : { severity: 'success', text: `বিল ${made?.bill_number || ''} সংরক্ষিত হয়েছে` });
      await load();
    } catch (e) {
      setFormError(apiMessage(e, 'বিল সংরক্ষণ করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  const cancel = async () => {
    const bill = cancelling;
    setCancelling(null); setError('');
    try {
      await api.cancelSupplierBill(bill.bill_uuid);
      await load();
    } catch (e) {
      setError(apiMessage(e, 'বিল বাতিল করা যায়নি'));
    }
  };

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const ready = form && form.order && form.number.trim() && Number(form.amount) > 0;

  return (
    <Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} sx={{ mb: 2 }}>
        <Typography variant="body2" color="text.secondary">বিল শুধু মিলিয়ে দেখার জন্য; দেনা ক্রয় আদেশ থেকেই হিসাব হয়।</Typography>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <ListExportButtons title="সরবরাহকারীর বিল" filename="supplier-bills" columns={COLUMNS} rows={rows || []} />
          <Button variant="contained" startIcon={<AddIcon />} onClick={openForm}>নতুন বিল</Button>
        </Stack>
      </Stack>
      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity={notice.severity} sx={{ mb: 2 }} onClose={() => setNotice(null)}>{notice.text}</Alert>}
      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>বিল নম্বর</TableCell>
              <TableCell>সরবরাহকারী</TableCell>
              <TableCell>ক্রয় আদেশ</TableCell>
              <TableCell>বিলের তারিখ</TableCell>
              <TableCell>পরিশোধের তারিখ</TableCell>
              <TableCell align="right">পরিমাণ</TableCell>
              <TableCell>যাচাই</TableCell>
              <TableCell align="right">কার্যক্রম</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows && rows.length === 0 && <TableRow><TableCell colSpan={8} align="center" sx={{ py: 3 }}>কোনো বিল নেই</TableCell></TableRow>}
            {(rows || []).map((b) => (
              <TableRow key={b.bill_uuid}>
                <TableCell sx={{ fontWeight: 600 }}>{b.bill_number}</TableCell>
                <TableCell>{b.supplier_name}</TableCell>
                <TableCell>{b.po_number}</TableCell>
                <TableCell>{formatDate(b.bill_date)}</TableCell>
                <TableCell>{formatDate(b.due_date) || '—'}</TableCell>
                <TableCell align="right">{money(b.amount)}</TableCell>
                <TableCell>
                  {b.status === 'cancelled' && <Chip size="small" label="বাতিল" />}
                  {b.status !== 'cancelled' && (b.matches
                    ? <Chip size="small" color="success" label="মিলেছে" />
                    : <Chip size="small" color="warning" label={differenceText(b.difference)} />)}
                </TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                  <Button size="small" aria-label={`ফাইল: ${b.bill_number}`}
                    onClick={() => setFiles({ type: 'supplier_bill', uuid: b.bill_uuid, title: b.bill_number })}>ফাইল</Button>
                  {b.status !== 'cancelled' && (
                    <Button size="small" color="error" aria-label={`বাতিল: ${b.bill_number}`} onClick={() => setCancelling(b)}>বাতিল</Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <AttachmentsDialog target={files} onClose={() => setFiles(null)} />

      {form && (
        <Dialog open onClose={() => setForm(null)} maxWidth="sm" fullWidth>
          <DialogTitle>সরবরাহকারীর বিল</DialogTitle>
          <DialogContent dividers>
            {formError && <Alert severity="error" sx={{ mb: 2 }}>{formError}</Alert>}
            <Stack spacing={2}>
              <TextField select label="ক্রয় আদেশ" value={form.order} SelectProps={native} InputLabelProps={{ shrink: true }} onChange={set('order')}>
                <option value="">নির্বাচন করুন</option>
                {orders.map((o) => <option key={o.po_uuid} value={o.po_uuid}>{`${o.po_number} · ${o.supplier_name} · ${money(o.total_amount)}`}</option>)}
              </TextField>
              <TextField label="সরবরাহকারীর বিল নম্বর" value={form.number} onChange={set('number')} />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField fullWidth type="date" label="বিলের তারিখ" InputLabelProps={{ shrink: true }} value={form.billDate} onChange={set('billDate')} />
                <TextField fullWidth type="date" label="পরিশোধের তারিখ (ঐচ্ছিক)" InputLabelProps={{ shrink: true }} value={form.dueDate} onChange={set('dueDate')} />
              </Stack>
              <TextField type="number" label="বিলের পরিমাণ (৳)" value={form.amount} inputProps={{ min: 0, step: 'any' }} onChange={set('amount')} />
              <TextField label="নোট" value={form.notes} onChange={set('notes')} />
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setForm(null)}>ফিরে যান</Button>
            <Button variant="contained" onClick={save} disabled={!ready || saving}>বিল সংরক্ষণ করুন</Button>
          </DialogActions>
        </Dialog>
      )}
      {cancelling && (
        <Dialog open onClose={() => setCancelling(null)} maxWidth="xs" fullWidth>
          <DialogTitle>বিল {cancelling.bill_number} বাতিল</DialogTitle>
          <DialogContent><Typography variant="body2">রেকর্ডটি বাতিল হবে। দেনা বা স্টকে কোনো পরিবর্তন হবে না।</Typography></DialogContent>
          <DialogActions>
            <Button onClick={() => setCancelling(null)}>ফিরে যান</Button>
            <Button variant="contained" color="error" onClick={cancel}>বিল বাতিল করুন</Button>
          </DialogActions>
        </Dialog>
      )}
    </Box>
  );
};

export default SupplierBillsTab;
