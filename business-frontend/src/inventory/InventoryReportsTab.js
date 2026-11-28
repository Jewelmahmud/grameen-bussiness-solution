import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, ButtonGroup, Chip, Grid, MenuItem, Paper, Stack,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { Download as DownloadIcon } from '@mui/icons-material';
import { inventoryApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { downloadCsv } from '../utils/csvExport';
import { formatMoney } from '../utils/format';

const money = (n) => formatMoney(n);

/** Reorder Alerts, Dead-Stock Report, and Warehouse Stock Valuation. */
const InventoryReportsTab = ({ api = inventoryApi }) => {
  const [view, setView] = useState('alerts');
  const [days, setDays] = useState(60);
  const [alerts, setAlerts] = useState([]);
  const [deadStock, setDeadStock] = useState([]);
  const [valuation, setValuation] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (view === 'alerts') {
        const res = await api.listLowStockAlerts();
        setAlerts(Array.isArray(res) ? res : []);
      } else if (view === 'dead') {
        const res = await api.getDeadStockReport({ days });
        setDeadStock(Array.isArray(res) ? res : []);
      } else {
        const res = await api.getValuation();
        setValuation(res || null);
      }
    } catch (e) {
      setError(apiMessage(e, 'ইনভেন্টরি রিপোর্ট লোড করা যায়নি'));
    } finally {
      setLoading(false);
    }
  }, [api, view, days]);

  useEffect(() => { load(); }, [load]);

  const handleExport = () => {
    if (view === 'alerts') {
      downloadCsv(
        'low-stock-alerts.csv',
        ['পণ্য', 'গুদাম', 'বর্তমান', 'সীমা', 'ঘাটতি', 'আনুমানিক খরচ'],
        alerts.map((a) => [a.product_name, a.warehouse_name, a.available_quantity, a.alert_quantity, a.shortfall, a.estimated_restock_cost]),
      );
    } else if (view === 'dead') {
      downloadCsv(
        `dead-stock-${days}d.csv`,
        ['পণ্য', 'গুদাম', 'পরিমাণ', 'শেষ বিক্রয়', 'আটকে থাকা মূল্য'],
        deadStock.map((d) => [d.product_name, d.warehouse_name, d.quantity, d.last_sold_at || 'কখনো নয়', d.stuck_value]),
      );
    } else if (valuation?.items) {
      downloadCsv(
        'stock-valuation.csv',
        ['পণ্য', 'গুদাম', 'পরিমাণ', 'ক্রয়মূল্য', 'মোট ক্রয়মূল্য', 'বিক্রয়মূল্য'],
        valuation.items.map((i) => [i.product_name, i.warehouse_name, i.quantity, i.unit_cost, i.cost_value, i.retail_value]),
      );
    }
  };

  return (
    <Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1} sx={{ mb: 2 }}>
        <ButtonGroup size="small">
          <Button variant={view === 'alerts' ? 'contained' : 'outlined'} onClick={() => setView('alerts')}>
            রিঅর্ডার সতর্কতা
          </Button>
          <Button variant={view === 'dead' ? 'contained' : 'outlined'} onClick={() => setView('dead')}>
            অচল স্টক
          </Button>
          <Button variant={view === 'valuation' ? 'contained' : 'outlined'} onClick={() => setView('valuation')}>
            স্টক মূল্যায়ন
          </Button>
        </ButtonGroup>

        <Stack direction="row" spacing={1} alignItems="center">
          {view === 'dead' && (
            <TextField select size="small" label="সময়কাল" value={days} onChange={(e) => setDays(Number(e.target.value))} sx={{ width: 130 }}>
              <MenuItem value={30}>৩০ দিন</MenuItem>
              <MenuItem value={60}>৬০ দিন</MenuItem>
              <MenuItem value={90}>৯০ দিন</MenuItem>
              <MenuItem value={180}>১৮০ দিন</MenuItem>
            </TextField>
          )}
          <Button size="small" variant="outlined" startIcon={<DownloadIcon />} onClick={handleExport}>
            এক্সপোর্ট
          </Button>
        </Stack>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {view === 'alerts' && (
        <TableContainer component={Paper}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>পণ্য</TableCell>
                <TableCell>গুদাম</TableCell>
                <TableCell align="right">বর্তমান স্টক</TableCell>
                <TableCell align="right">রিওর্ডার সীমা</TableCell>
                <TableCell align="right">ঘাটতি</TableCell>
                <TableCell>অবস্থা</TableCell>
                <TableCell align="right">রিস্টক খরচ</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {!loading && alerts.length === 0 && (
                <TableRow><TableCell colSpan={7} align="center">কম স্টকের কোনো পণ্য নেই</TableCell></TableRow>
              )}
              {alerts.map((a) => (
                <TableRow key={`${a.warehouse_uuid}-${a.product_uuid}`}>
                  <TableCell sx={{ fontWeight: 600 }}>{a.product_name}</TableCell>
                  <TableCell>{a.warehouse_name || '—'}</TableCell>
                  <TableCell align="right">{a.available_quantity}</TableCell>
                  <TableCell align="right">{a.alert_quantity}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 600 }}>{a.shortfall}</TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      color={a.severity === 'out_of_stock' ? 'error' : 'warning'}
                      label={a.severity === 'out_of_stock' ? 'স্টক নেই' : 'কম স্টক'}
                    />
                  </TableCell>
                  <TableCell align="right">{money(a.estimated_restock_cost)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {view === 'dead' && (
        <TableContainer component={Paper}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>পণ্য</TableCell>
                <TableCell>গুদাম</TableCell>
                <TableCell align="right">মজুত</TableCell>
                <TableCell>শেষ বিক্রয়</TableCell>
                <TableCell align="right">নিষ্ক্রিয় দিন</TableCell>
                <TableCell align="right">আটকে থাকা মূল্য</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {!loading && deadStock.length === 0 && (
                <TableRow><TableCell colSpan={6} align="center">অচল স্টক পাওয়া যায়নি</TableCell></TableRow>
              )}
              {deadStock.map((d) => (
                <TableRow key={`${d.warehouse_uuid}-${d.product_uuid}`}>
                  <TableCell sx={{ fontWeight: 600 }}>{d.product_name}</TableCell>
                  <TableCell>{d.warehouse_name || '—'}</TableCell>
                  <TableCell align="right">{d.quantity}</TableCell>
                  <TableCell>{d.last_sold_at || 'বিক্রয় হয়নি'}</TableCell>
                  <TableCell align="right">{d.days_idle != null ? `${d.days_idle} দিন` : '—'}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 600 }}>{money(d.stuck_value)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {view === 'valuation' && valuation && (
        <>
          <Grid container spacing={2} sx={{ mb: 2 }}>
            <Grid item xs={12} sm={4}>
              <Paper variant="outlined" sx={{ p: 2 }}>
                <Typography variant="caption" color="text.secondary">মোট ক্রয়মূল্য (Cost Value)</Typography>
                <Typography variant="h6">{money(valuation.total_cost_value)}</Typography>
              </Paper>
            </Grid>
            <Grid item xs={12} sm={4}>
              <Paper variant="outlined" sx={{ p: 2 }}>
                <Typography variant="caption" color="text.secondary">সম্ভাব্য বিক্রয়মূল্য (Retail Value)</Typography>
                <Typography variant="h6">{money(valuation.total_retail_value)}</Typography>
              </Paper>
            </Grid>
            <Grid item xs={12} sm={4}>
              <Paper variant="outlined" sx={{ p: 2 }}>
                <Typography variant="caption" color="text.secondary">সম্ভাব্য লাভ</Typography>
                <Typography variant="h6" color="success.main">{money(valuation.potential_margin)}</Typography>
              </Paper>
            </Grid>
          </Grid>

          <TableContainer component={Paper}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>পণ্য</TableCell>
                  <TableCell>গুদাম</TableCell>
                  <TableCell align="right">মজুত</TableCell>
                  <TableCell align="right">ক্রয়মূল্য</TableCell>
                  <TableCell align="right">মোট ক্রয়মূল্য</TableCell>
                  <TableCell align="right">মোট বিক্রয়মূল্য</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(valuation.items || []).map((item) => (
                  <TableRow key={`${item.warehouse_uuid}-${item.product_uuid}`}>
                    <TableCell sx={{ fontWeight: 600 }}>{item.product_name}</TableCell>
                    <TableCell>{item.warehouse_name || '—'}</TableCell>
                    <TableCell align="right">{item.quantity}</TableCell>
                    <TableCell align="right">{money(item.unit_cost)}</TableCell>
                    <TableCell align="right">{money(item.cost_value)}</TableCell>
                    <TableCell align="right">{money(item.retail_value)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      )}
    </Box>
  );
};

export default InventoryReportsTab;
