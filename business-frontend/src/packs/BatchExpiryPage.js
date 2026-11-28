import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Chip, Dialog, DialogActions,
  DialogContent, DialogTitle, Grid, InputAdornment, MenuItem, Paper, Stack,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField,
  Typography,
} from '@mui/material';
import {
  Add as AddIcon,
  DeleteSweep as WriteOffIcon,
  Download as DownloadIcon,
  Search as SearchIcon,
} from '@mui/icons-material';
import { batchApi, catalogApi, inventoryApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { downloadCsv } from '../utils/csvExport';
import { listAllProducts } from '../utils/allProducts';

const money = (n) => `৳${Number(n || 0).toLocaleString('bn-BD')}`;
const bnNum = (n) => Number(Math.abs(n || 0)).toLocaleString('bn-BD');

function statusLabel(row) {
  if (row.status === 'expired') {
    return row.days_remaining != null
      ? `মেয়াদোত্তীর্ণ · ${bnNum(row.days_remaining)} দিন আগে`
      : 'মেয়াদোত্তীর্ণ';
  }
  if (row.status === 'expiring_soon') {
    return row.days_remaining != null
      ? `${bnNum(row.days_remaining)} দিন বাকি`
      : 'শীঘ্রই শেষ';
  }
  if (row.status === 'ok') return 'সঠিক';
  return 'নির্ধারিত নয়';
}

function statusColor(status) {
  if (status === 'expired') return 'error';
  if (status === 'expiring_soon') return 'warning';
  if (status === 'ok') return 'success';
  return 'default';
}

const STATUS_FILTERS = [
  { key: 'all', label: 'সব' },
  { key: 'expired', label: 'মেয়াদোত্তীর্ণ' },
  { key: 'expiring_soon', label: 'শীঘ্রই শেষ' },
  { key: 'ok', label: 'সঠিক' },
];

/** Batch & Expiry tracking (FEFO) for `batch_serial_expiry` pack. */
const BatchExpiryPage = ({ api = batchApi, catalog = catalogApi, inventory = inventoryApi }) => {
  const [status, setStatus] = useState('all');
  const [days, setDays] = useState(30);
  const [search, setSearch] = useState('');
  const [data, setData] = useState(null);
  const [products, setProducts] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({
    product_uuid: '',
    warehouse_uuid: '',
    batch_number: '',
    manufacture_date: '',
    expiry_date: '',
    quantity: '',
    notes: '',
  });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [writeOffTarget, setWriteOffTarget] = useState(null);
  const [woQty, setWoQty] = useState('');
  const [woReason, setWoReason] = useState('');
  const [woError, setWoError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.listBatches({ status, days, search: search.trim() || undefined });
      setData(res);
    } catch (e) {
      setError(apiMessage(e, 'ব্যাচ ও মেয়াদের তথ্য লোড করা যায়নি'));
    } finally {
      setLoading(false);
    }
  }, [api, status, days, search]);

  useEffect(() => { load(); }, [load]);

  const openAddDialog = async () => {
    setForm({
      product_uuid: '',
      warehouse_uuid: '',
      batch_number: '',
      manufacture_date: '',
      expiry_date: '',
      quantity: '',
      notes: '',
    });
    setFormError('');
    setAddOpen(true);
    try {
      const [prods, whs] = await Promise.all([
        products.length ? Promise.resolve(products) : listAllProducts(catalog),
        warehouses.length ? Promise.resolve(warehouses) : inventory.listWarehouses(),
      ]);
      setProducts(Array.isArray(prods) ? prods : []);
      setWarehouses(Array.isArray(whs) ? whs : []);
    } catch {
      /* errors surface on submit if needed */
    }
  };

  const handleAddSubmit = async () => {
    if (!form.product_uuid || !form.batch_number.trim() || !form.expiry_date) {
      setFormError('পণ্য, ব্যাচ নম্বর এবং মেয়াদ শেষের তারিখ দিন');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      await api.addBatch({
        product_uuid: form.product_uuid,
        warehouse_uuid: form.warehouse_uuid || undefined,
        batch_number: form.batch_number.trim(),
        manufacture_date: form.manufacture_date || undefined,
        expiry_date: form.expiry_date,
        quantity: form.quantity !== '' ? Number(form.quantity) : 0,
        notes: form.notes.trim() || undefined,
      });
      setAddOpen(false);
      await load();
    } catch (e) {
      setFormError(apiMessage(e, 'ব্যাচ যোগ করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  const openWriteOff = (row) => {
    setWriteOffTarget(row);
    setWoQty(String(row.quantity || 0));
    setWoReason(`মেয়াদোত্তীর্ণ ব্যাচ বাতিল: ${row.batch_number}`);
    setWoError('');
  };

  const handleWriteOffSubmit = async () => {
    if (!writeOffTarget) return;
    setSaving(true);
    setWoError('');
    try {
      await api.writeOffBatch(writeOffTarget.product_uuid, writeOffTarget.batch_id, {
        quantity: Number(woQty),
        reason: woReason.trim() || undefined,
      });
      setWriteOffTarget(null);
      await load();
    } catch (e) {
      setWoError(apiMessage(e, 'ব্যাচ বাতিল করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  const summary = data?.summary || {};
  const items = data?.items || [];
  const atRiskValue = Number(summary.expired_value || 0) + Number(summary.expiring_soon_value || 0);

  return (
    <Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2} sx={{ mb: 3 }}>
        <Box>
          <Typography variant="h5" fontWeight={700}>ব্যাচ ও মেয়াদ ট্র্যাকিং (FEFO)</Typography>
          <Typography variant="body2" color="text.secondary">
            আগে মেয়াদ শেষ হবে এমন ব্যাচগুলো সবার উপরে দেখানো হয়েছে।
          </Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button
            variant="outlined"
            startIcon={<DownloadIcon />}
            onClick={() => downloadCsv(
              'batches-expiry.csv',
              ['পণ্য', 'ব্যাচ নম্বর', 'উৎপাদন', 'মেয়াদ শেষ', 'পরিমাণ', 'গুদাম', 'মূল্য', 'অবস্থা'],
              items.map((r) => [r.product_name, r.batch_number, r.manufacture_date || '', r.expiry_date || '', r.quantity, r.warehouse_name || '', r.stock_value, statusLabel(r)]),
            )}
          >
            এক্সপোর্ট
          </Button>
          <Button variant="contained" startIcon={<AddIcon />} onClick={openAddDialog}>
            নতুন ব্যাচ যোগ করুন
          </Button>
        </Stack>
      </Stack>

      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid item xs={12} sm={6} md={3}>
          <Card variant="outlined"><CardContent>
            <Typography variant="caption" color="text.secondary">মোট ব্যাচ</Typography>
            <Typography variant="h5" fontWeight={700}>{bnNum(summary.total_batches)}</Typography>
          </CardContent></Card>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Card variant="outlined" sx={{ borderColor: 'error.light' }}><CardContent>
            <Typography variant="caption" color="text.secondary">মেয়াদোত্তীর্ণ</Typography>
            <Typography variant="h5" fontWeight={700} color="error.main">{bnNum(summary.expired_count)}</Typography>
          </CardContent></Card>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Card variant="outlined" sx={{ borderColor: 'warning.light' }}><CardContent>
            <Typography variant="caption" color="text.secondary">শীঘ্রই মেয়াদ শেষ</Typography>
            <Typography variant="h5" fontWeight={700} color="warning.main">{bnNum(summary.expiring_soon_count)}</Typography>
          </CardContent></Card>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Card variant="outlined"><CardContent>
            <Typography variant="caption" color="text.secondary">ঝুঁকিপূর্ণ স্টক মূল্য</Typography>
            <Typography variant="h5" fontWeight={700}>{money(atRiskValue)}</Typography>
          </CardContent></Card>
        </Grid>
      </Grid>

      <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }} justifyContent="space-between">
          <Stack direction="row" spacing={1} flexWrap="wrap">
            {STATUS_FILTERS.map((f) => (
              <Chip
                key={f.key}
                label={f.label}
                color={status === f.key ? 'primary' : 'default'}
                variant={status === f.key ? 'filled' : 'outlined'}
                onClick={() => setStatus(f.key)}
              />
            ))}
          </Stack>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <TextField select size="small" label="মেয়াদ সীমা" value={days} onChange={(e) => setDays(Number(e.target.value))} sx={{ width: 130 }}>
              <MenuItem value={15}>১৫ দিন</MenuItem>
              <MenuItem value={30}>৩০ দিন</MenuItem>
              <MenuItem value={60}>৬০ দিন</MenuItem>
              <MenuItem value={90}>৯০ দিন</MenuItem>
            </TextField>
            <TextField
              size="small"
              placeholder="পণ্য বা ব্যাচ খুঁজুন..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment>
                ),
              }}
            />
          </Stack>
        </Stack>
      </Paper>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>পণ্য</TableCell>
              <TableCell>ব্যাচ নম্বর</TableCell>
              <TableCell>উৎপাদন</TableCell>
              <TableCell>মেয়াদ শেষ</TableCell>
              <TableCell>অবস্থা</TableCell>
              <TableCell align="right">পরিমাণ</TableCell>
              <TableCell>গুদাম</TableCell>
              <TableCell align="right">মূল্য</TableCell>
              <TableCell align="right">কার্যক্রম</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {!loading && items.length === 0 && (
              <TableRow><TableCell colSpan={9} align="center" sx={{ py: 3 }}>কোনো ব্যাচ পাওয়া যায়নি</TableCell></TableRow>
            )}
            {items.map((row) => (
              <TableRow key={`${row.product_uuid}-${row.batch_id}`} hover>
                <TableCell sx={{ fontWeight: 600 }}>
                  {row.product_name}
                  {row.sku && <Typography variant="caption" color="text.secondary" display="block">{row.sku}</Typography>}
                </TableCell>
                <TableCell>{row.batch_number}</TableCell>
                <TableCell>{row.manufacture_date || '—'}</TableCell>
                <TableCell>{row.expiry_date || '—'}</TableCell>
                <TableCell>
                  <Chip size="small" color={statusColor(row.status)} label={statusLabel(row)} />
                </TableCell>
                <TableCell align="right">{row.quantity}</TableCell>
                <TableCell>{row.warehouse_name || '—'}</TableCell>
                <TableCell align="right">{money(row.stock_value)}</TableCell>
                <TableCell align="right">
                  {Number(row.quantity) > 0 && (
                    <Button
                      size="small"
                      color="error"
                      startIcon={<WriteOffIcon />}
                      aria-label={`বাতিল করুন: ${row.batch_number}`}
                      onClick={() => openWriteOff(row)}
                    >
                      বাতিল
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      <Dialog open={addOpen} onClose={() => setAddOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>নতুন ব্যাচ যোগ করুন</DialogTitle>
        <DialogContent dividers>
          {formError && <Alert severity="error" sx={{ mb: 2 }}>{formError}</Alert>}
          <Stack spacing={2}>
            <TextField
              select
              label="পণ্য"
              value={form.product_uuid}
              SelectProps={{ native: true }}
              InputLabelProps={{ shrink: true }}
              onChange={(e) => setForm((f) => ({ ...f, product_uuid: e.target.value }))}
            >
              <option value="">পণ্য বেছে নিন</option>
              {products.map((p) => (
                <option key={p.product_uuid} value={p.product_uuid}>{p.name}</option>
              ))}
            </TextField>

            <TextField
              select
              label="গুদাম"
              value={form.warehouse_uuid}
              SelectProps={{ native: true }}
              InputLabelProps={{ shrink: true }}
              onChange={(e) => setForm((f) => ({ ...f, warehouse_uuid: e.target.value }))}
            >
              <option value="">প্রধান গুদাম (স্বয়ংক্রিয়)</option>
              {warehouses.map((w) => (
                <option key={w.warehouse_uuid} value={w.warehouse_uuid}>{w.name}</option>
              ))}
            </TextField>

            <TextField
              label="ব্যাচ নম্বর"
              value={form.batch_number}
              onChange={(e) => setForm((f) => ({ ...f, batch_number: e.target.value }))}
            />

            <TextField
              type="date"
              label="উৎপাদনের তারিখ"
              value={form.manufacture_date}
              InputLabelProps={{ shrink: true }}
              onChange={(e) => setForm((f) => ({ ...f, manufacture_date: e.target.value }))}
            />

            <TextField
              type="date"
              label="মেয়াদ শেষের তারিখ"
              value={form.expiry_date}
              InputLabelProps={{ shrink: true }}
              onChange={(e) => setForm((f) => ({ ...f, expiry_date: e.target.value }))}
            />

            <TextField
              type="number"
              label="পরিমাণ"
              value={form.quantity}
              inputProps={{ min: 0, step: 'any' }}
              onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))}
            />

            <TextField
              label="নোট"
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAddOpen(false)}>বাতিল</Button>
          <Button variant="contained" onClick={handleAddSubmit} disabled={saving}>
            ব্যাচ সংরক্ষণ করুন
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(writeOffTarget)} onClose={() => setWriteOffTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle>মেয়াদোত্তীর্ণ ব্যাচ বাতিল</DialogTitle>
        <DialogContent dividers>
          {woError && <Alert severity="error" sx={{ mb: 2 }}>{woError}</Alert>}
          {writeOffTarget && (
            <Stack spacing={2}>
              <Typography variant="body2">
                {`${writeOffTarget.product_name} (${writeOffTarget.batch_number}) — মোট আছে: ${writeOffTarget.quantity}`}
              </Typography>
              <TextField
                type="number"
                label="বাতিলের পরিমাণ"
                value={woQty}
                inputProps={{ min: 0.01, max: writeOffTarget.quantity, step: 'any' }}
                onChange={(e) => setWoQty(e.target.value)}
              />
              <TextField
                label="কারণ"
                value={woReason}
                onChange={(e) => setWoReason(e.target.value)}
              />
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setWriteOffTarget(null)}>বন্ধ করুন</Button>
          <Button variant="contained" color="error" onClick={handleWriteOffSubmit} disabled={saving}>
            নিশ্চিত বাতিল করুন
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default BatchExpiryPage;
