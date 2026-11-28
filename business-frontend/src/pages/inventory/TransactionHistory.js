import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Chip, CircularProgress, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead,
  TableRow, TextField, Typography,
} from '@mui/material';
import { Refresh as RefreshIcon } from '@mui/icons-material';
import { salesApi } from '../../services/ErpApiService';
import { apiMessage } from '../../purchasing/purchaseData';
import { formatMoney } from '../../utils/format';

const LIMIT = 200; // the most the server sends at once
const METHODS = {
  cash: 'নগদ', card: 'কার্ড', mobile_banking: 'মোবাইল ব্যাংকিং', halkhata: 'বাকি (হালখাতা)', split: 'ভাগ করে',
};
const NOT_SALES = ['quotation', 'proforma'];
const money = (v) => formatMoney(v);

/** The POS's sales as the server has them: what was sold, to whom and how it was paid. */
const TransactionHistory = ({ api = salesApi }) => {
  const [rows, setRows] = useState([]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.listSales({
        limit: LIMIT,
        ...(from ? { start_date: from } : {}),
        ...(to ? { end_date: to } : {}),
      });
      setRows(Array.isArray(data) ? data : []);
    } catch (e) {
      setRows([]);
      setError(apiMessage(e, 'লেনদেন লোড করা যায়নি'));
    } finally {
      setLoading(false);
    }
  }, [api, from, to]);

  useEffect(() => { load(); }, [load]);

  const q = search.trim().toLowerCase();
  const shown = rows
    .filter((r) => !NOT_SALES.includes(r.sale_type))
    .filter((r) => !q || [r.order_number, r.customer_name, r.customer_phone]
      .some((v) => String(v || '').toLowerCase().includes(q)));
  const total = shown.filter((r) => r.status !== 'cancelled').reduce((sum, r) => sum + Number(r.total_amount || 0), 0);

  return (
    <Box sx={{ p: { xs: 1, md: 3 } }}>
      <Typography variant="h5" fontWeight={700} sx={{ mb: 2 }}>লেনদেনের ইতিহাস</Typography>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mb: 2 }}>
        <TextField size="small" label="রসিদ, গ্রাহক বা ফোন দিয়ে খুঁজুন" value={search}
          onChange={(e) => setSearch(e.target.value)} sx={{ minWidth: 280 }} />
        <TextField size="small" type="date" label="শুরুর তারিখ" value={from} InputLabelProps={{ shrink: true }}
          onChange={(e) => setFrom(e.target.value)} />
        <TextField size="small" type="date" label="শেষ তারিখ" value={to} InputLabelProps={{ shrink: true }}
          onChange={(e) => setTo(e.target.value)} />
        <Button variant="outlined" startIcon={<RefreshIcon />} onClick={load}>রিফ্রেশ করুন</Button>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {rows.length >= LIMIT && (
        <Alert severity="info" sx={{ mb: 2 }}>সর্বশেষ ২০০টি লেনদেন দেখানো হচ্ছে। পুরোনোগুলোর জন্য তারিখ বেছে নিন।</Alert>
      )}
      <Typography sx={{ mb: 1 }}>
        মোট বিক্রয় (তালিকার): <strong data-testid="sales-total">{money(total)}</strong>
      </Typography>

      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>রসিদ</TableCell><TableCell>তারিখ</TableCell><TableCell>গ্রাহক</TableCell>
              <TableCell>পেমেন্ট</TableCell><TableCell align="right">মোট</TableCell><TableCell align="right">বাকি</TableCell>
              <TableCell>অবস্থা</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {loading && <TableRow><TableCell colSpan={7} align="center"><CircularProgress size={24} /></TableCell></TableRow>}
            {!loading && !error && shown.length === 0 && (
              <TableRow><TableCell colSpan={7} align="center">কোনো লেনদেন নেই</TableCell></TableRow>
            )}
            {!loading && shown.map((r) => (
              <TableRow key={r.order_uuid} hover>
                <TableCell>{r.order_number}</TableCell>
                <TableCell>{String(r.order_date || r.created_at || '').slice(0, 10)}</TableCell>
                <TableCell>{r.customer_name || r.customer_phone || 'ওয়াক-ইন'}</TableCell>
                <TableCell>{METHODS[r.payment_method] || r.payment_method || '—'}</TableCell>
                <TableCell align="right">{money(r.total_amount)}</TableCell>
                <TableCell align="right">{money(r.due_amount)}</TableCell>
                <TableCell>
                  <Chip size="small" color={r.status === 'cancelled' ? 'default' : 'success'}
                    label={r.status === 'cancelled' ? 'বাতিল' : 'সম্পন্ন'} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
};

export default TransactionHistory;
