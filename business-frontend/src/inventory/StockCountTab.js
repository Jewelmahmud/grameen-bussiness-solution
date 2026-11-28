import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Chip, Paper, Stack, Table, TableBody, TableCell,
  TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { inventoryApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { approvalNotice } from '../approvals/approvalData';

/** Physical stock count, variance review, and ledger reconciliation via stock adjustments. */
const StockCountTab = ({ api = inventoryApi }) => {
  const [warehouses, setWarehouses] = useState([]);
  const [selectedWh, setSelectedWh] = useState('');
  const [stockRows, setStockRows] = useState([]);
  const [counts, setCounts] = useState({});
  const [reason, setReason] = useState('');
  const [adjustments, setAdjustments] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const [whs, stk, adjs] = await Promise.all([
        api.listWarehouses(),
        api.listStock({ limit: 500 }),
        api.listAdjustments({ limit: 20 }),
      ]);
      const whList = Array.isArray(whs) ? whs : [];
      setWarehouses(whList);
      const rows = Array.isArray(stk) ? stk : [];
      setStockRows(rows);
      setAdjustments(Array.isArray(adjs) ? adjs : []);
      if (!selectedWh && whList[0]) {
        setSelectedWh(whList[0].warehouse_uuid);
      }
    } catch (e) {
      setError(apiMessage(e, 'স্টক গণনার তথ্য লোড করা যায়নি'));
    }
  }, [api, selectedWh]);

  useEffect(() => { load(); }, [load]);

  const whStock = selectedWh
    ? stockRows.filter((s) => s.warehouse_uuid === selectedWh)
    : stockRows;

  const setCount = (productUuid, val) => {
    setCounts((prev) => ({ ...prev, [productUuid]: val }));
  };

  const submitCount = async () => {
    if (!selectedWh) {
      setError('আগে একটি গুদাম নির্বাচন করুন');
      return;
    }
    const items = whStock
      .filter((s) => counts[s.product_uuid] !== undefined && String(counts[s.product_uuid]).trim() !== '')
      .map((s) => ({
        product_uuid: s.product_uuid,
        variant_uuid: s.variant_uuid || null,
        current_quantity: Number(s.quantity ?? s.available_quantity ?? 0),
        adjusted_quantity: Number(counts[s.product_uuid]),
      }))
      .filter((i) => Number.isFinite(i.adjusted_quantity) && i.adjusted_quantity >= 0);

    if (!items.length) {
      setError('কমপক্ষে একটি পণ্যের গণনাকৃত স্টক লিখুন');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await api.createAdjustment({
        warehouse_uuid: selectedWh,
        adjustment_type: 'stock_count',
        reason: reason.trim() || 'বাস্তব স্টক গণনা',
        items,
      });
      setCounts({});
      setReason('');
      await load();
    } catch (e) {
      setError(apiMessage(e, 'স্টক গণনা সংরক্ষণ করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  const handleApply = async (adjustmentUuid) => {
    setError('');
    setNotice('');
    try {
      setNotice(approvalNotice(await api.applyAdjustment(adjustmentUuid)));
      await load();
    } catch (e) {
      setError(apiMessage(e, 'সমন্বয় প্রয়োগ করা যায়নি'));
    }
  };

  return (
    <Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }} sx={{ mb: 2 }}>
        <TextField
          select
          size="small"
          label="গুদাম নির্বাচন"
          value={selectedWh}
          SelectProps={{ native: true }}
          InputLabelProps={{ shrink: true }}
          onChange={(e) => { setSelectedWh(e.target.value); setCounts({}); }}
          sx={{ minWidth: 220 }}
        >
          <option value="">গুদাম বেছে নিন</option>
          {warehouses.map((w) => (
            <option key={w.warehouse_uuid} value={w.warehouse_uuid}>{w.name}</option>
          ))}
        </TextField>
        <TextField
          size="small"
          label="কারণ / মন্তব্য"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="যেমন: মাসিক স্টক গণনা"
          sx={{ minWidth: 240 }}
        />
        <Button variant="contained" onClick={submitCount} disabled={saving || !whStock.length}>
          গণনা সংরক্ষণ করুন
        </Button>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {notice && <Alert severity="info" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}

      <TableContainer component={Paper} sx={{ mb: 3 }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>পণ্য</TableCell>
              <TableCell>SKU</TableCell>
              <TableCell align="right">বর্তমান স্টক</TableCell>
              <TableCell align="right">গণনাকৃত স্টক</TableCell>
              <TableCell align="right">পার্থক্য</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {whStock.length === 0 ? (
              <TableRow><TableCell colSpan={5} align="center">এই গুদামে কোনো স্টক নেই</TableCell></TableRow>
            ) : whStock.map((item) => {
              const current = Number(item.quantity ?? item.available_quantity ?? 0);
              const rawVal = counts[item.product_uuid] ?? '';
              const diff = rawVal !== '' && Number.isFinite(Number(rawVal)) ? Number(rawVal) - current : 0;
              return (
                <TableRow key={`${item.warehouse_uuid}-${item.product_uuid}`}>
                  <TableCell>{item.product_name || item.name}</TableCell>
                  <TableCell>{item.sku || '—'}</TableCell>
                  <TableCell align="right">{current}</TableCell>
                  <TableCell align="right">
                    <TextField
                      type="number"
                      size="small"
                      inputProps={{ 'aria-label': 'গণনাকৃত স্টক', min: 0, step: 'any' }}
                      value={rawVal}
                      onChange={(e) => setCount(item.product_uuid, e.target.value)}
                      sx={{ width: 110 }}
                    />
                  </TableCell>
                  <TableCell align="right" sx={{ fontWeight: 600, color: diff < 0 ? 'error.main' : diff > 0 ? 'success.main' : undefined }}>
                    {rawVal === '' ? '—' : diff > 0 ? `+${diff}` : diff}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>

      <Typography variant="subtitle1" fontWeight={600} sx={{ mb: 1 }}>
        সাম্প্রতিক স্টক সমন্বয় ও গণনা
      </Typography>
      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>তারিখ</TableCell>
              <TableCell>গুদাম</TableCell>
              <TableCell>কারণ</TableCell>
              <TableCell align="right">আইটেম</TableCell>
              <TableCell>অবস্থা</TableCell>
              <TableCell align="right">কার্যক্রম</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {adjustments.length === 0 ? (
              <TableRow><TableCell colSpan={6} align="center">কোনো সমন্বয় নেই</TableCell></TableRow>
            ) : adjustments.map((adj) => (
              <TableRow key={adj.adjustment_uuid}>
                <TableCell>{String(adj.adjustment_date || '').slice(0, 10)}</TableCell>
                <TableCell>{adj.warehouse_name || '—'}</TableCell>
                <TableCell>{adj.reason || '—'}</TableCell>
                <TableCell align="right">{adj.total_items}</TableCell>
                <TableCell>
                  <Chip
                    size="small"
                    color={adj.status === 'approved' ? 'success' : 'warning'}
                    label={adj.status === 'approved' ? 'প্রয়োগ হয়েছে' : 'অপেক্ষমাণ'}
                  />
                </TableCell>
                <TableCell align="right">
                  {adj.status !== 'approved' && (
                    <Button size="small" variant="outlined" onClick={() => handleApply(adj.adjustment_uuid)}>
                      প্রয়োগ করুন
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
};

export default StockCountTab;
