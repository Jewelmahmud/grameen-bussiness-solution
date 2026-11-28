import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle,
  IconButton, Paper, Stack, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { Add as AddIcon, Delete as DeleteIcon, SwapHoriz as TransferIcon } from '@mui/icons-material';
import { inventoryApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';

const emptyLine = () => ({ product_uuid: '', quantity: 1 });

/** Inter-warehouse stock transfers (`inventory_warehouse` pack). */
const StockTransfersTab = ({ api = inventoryApi }) => {
  const [warehouses, setWarehouses] = useState([]);
  const [stockRows, setStockRows] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [fromWh, setFromWh] = useState('');
  const [toWh, setToWh] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState([emptyLine()]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [whs, stk, trfs] = await Promise.all([
        api.listWarehouses(),
        api.listStock({ limit: 500 }),
        api.listTransfers({ limit: 50 }),
      ]);
      setWarehouses(Array.isArray(whs) ? whs : []);
      setStockRows(Array.isArray(stk) ? stk : []);
      setTransfers(Array.isArray(trfs) ? trfs : []);
    } catch (e) {
      setError(apiMessage(e, 'স্টক ট্রান্সফার তথ্য লোড করা যায়নি'));
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => { load(); }, [load]);

  const activeWarehouses = warehouses.filter((w) => w.is_active !== false);
  const availableProducts = (() => {
    const map = new Map();
    const source = fromWh ? stockRows.filter((s) => s.warehouse_uuid === fromWh) : stockRows;
    for (const row of source) {
      if (!row.product_uuid) continue;
      if (!map.has(row.product_uuid)) {
        map.set(row.product_uuid, {
          product_uuid: row.product_uuid,
          name: row.product_name || row.name || '',
          sku: row.sku || '',
          available: Number(row.available_quantity ?? row.quantity ?? 0),
        });
      }
    }
    return Array.from(map.values());
  })();

  const openDialog = () => {
    setFromWh('');
    setToWh('');
    setNotes('');
    setLines([emptyLine()]);
    setFormError('');
    setOpen(true);
  };

  const setLine = (idx, key, val) => {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, [key]: val } : l)));
  };

  const submit = async () => {
    if (!fromWh || !toWh || fromWh === toWh) {
      setFormError('উৎস ও গন্তব্য গুদাম আলাদা হতে হবে');
      return;
    }
    const validItems = lines
      .filter((l) => l.product_uuid && Number(l.quantity) > 0)
      .map((l) => ({ product_uuid: l.product_uuid, quantity: Number(l.quantity) }));
    if (!validItems.length) {
      setFormError('কমপক্ষে একটি পণ্য এবং সঠিক পরিমাণ দিন');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      await api.createTransfer({
        from_warehouse_uuid: fromWh,
        to_warehouse_uuid: toWh,
        items: validItems,
        notes: notes.trim() || undefined,
      });
      setOpen(false);
      await load();
    } catch (e) {
      setFormError(apiMessage(e, 'স্টক ট্রান্সফার করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1} sx={{ mb: 2 }}>
        <Typography variant="body2" color="text.secondary">
          এক গুদাম বা শাখা থেকে অন্য গুদামে পণ্যের স্টক নিরাপদে স্থানান্তর করুন।
        </Typography>
        <Button variant="contained" startIcon={<TransferIcon />} onClick={openDialog}>
          নতুন ট্রান্সফার
        </Button>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>নম্বর</TableCell>
              <TableCell>তারিখ</TableCell>
              <TableCell>উৎস গুদাম</TableCell>
              <TableCell>গন্তব্য গুদাম</TableCell>
              <TableCell align="right">আইটেম</TableCell>
              <TableCell align="right">মোট পরিমাণ</TableCell>
              <TableCell>নোট</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {!loading && transfers.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} align="center" sx={{ py: 3 }}>কোনো ট্রান্সফার রেকর্ড নেই</TableCell>
              </TableRow>
            )}
            {transfers.map((trf) => (
              <TableRow key={trf.transfer_uuid} hover>
                <TableCell sx={{ fontWeight: 600 }}>{trf.transfer_number}</TableCell>
                <TableCell>{trf.transfer_date}</TableCell>
                <TableCell>{trf.from_warehouse_name || '—'}</TableCell>
                <TableCell>{trf.to_warehouse_name || '—'}</TableCell>
                <TableCell align="right">{trf.item_count}</TableCell>
                <TableCell align="right">{trf.total_quantity}</TableCell>
                <TableCell>{trf.notes || '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      <Dialog open={open} onClose={() => setOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>নতুন স্টক ট্রান্সফার</DialogTitle>
        <DialogContent dividers>
          {formError && <Alert severity="error" sx={{ mb: 2 }}>{formError}</Alert>}
          <Stack spacing={2}>
            <TextField
              select
              label="উৎস গুদাম"
              value={fromWh}
              SelectProps={{ native: true }}
              InputLabelProps={{ shrink: true }}
              onChange={(e) => setFromWh(e.target.value)}
            >
              <option value="">গুদাম বেছে নিন</option>
              {activeWarehouses.map((w) => (
                <option key={w.warehouse_uuid} value={w.warehouse_uuid}>{w.name}</option>
              ))}
            </TextField>

            <TextField
              select
              label="গন্তব্য গুদাম"
              value={toWh}
              SelectProps={{ native: true }}
              InputLabelProps={{ shrink: true }}
              onChange={(e) => setToWh(e.target.value)}
            >
              <option value="">গুদাম বেছে নিন</option>
              {activeWarehouses.map((w) => (
                <option key={w.warehouse_uuid} value={w.warehouse_uuid}>{w.name}</option>
              ))}
            </TextField>

            {lines.map((line, idx) => (
              <Stack key={idx} direction="row" spacing={1} alignItems="center">
                <TextField
                  select
                  label="পণ্য"
                  value={line.product_uuid}
                  SelectProps={{ native: true }}
                  InputLabelProps={{ shrink: true }}
                  onChange={(e) => setLine(idx, 'product_uuid', e.target.value)}
                  sx={{ flex: 2 }}
                >
                  <option value="">পণ্য বেছে নিন</option>
                  {availableProducts.map((p) => (
                    <option key={p.product_uuid} value={p.product_uuid}>
                      {`${p.name}${p.sku ? ` (${p.sku})` : ''} — ${p.available}`}
                    </option>
                  ))}
                </TextField>
                <TextField
                  type="number"
                  label="পরিমাণ"
                  value={line.quantity}
                  onChange={(e) => setLine(idx, 'quantity', e.target.value)}
                  inputProps={{ min: 0.01, step: 'any' }}
                  sx={{ width: 110 }}
                />
                {lines.length > 1 && (
                  <IconButton size="small" onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}>
                    <DeleteIcon fontSize="small" />
                  </IconButton>
                )}
              </Stack>
            ))}

            <Button
              size="small"
              startIcon={<AddIcon />}
              onClick={() => setLines((prev) => [...prev, emptyLine()])}
              sx={{ alignSelf: 'flex-start' }}
            >
              আরো পণ্য যোগ করুন
            </Button>

            <TextField
              label="নোট"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="ঐচ্ছিক মন্তব্য"
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>বাতিল</Button>
          <Button variant="contained" onClick={submit} disabled={saving}>
            ট্রান্সফার সম্পন্ন করুন
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default StockTransfersTab;
