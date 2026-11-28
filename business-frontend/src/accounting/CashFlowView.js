import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Chip, Grid, Paper, Stack, Table, TableBody, TableCell,
  TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { Download as DownloadIcon, Refresh as RefreshIcon } from '@mui/icons-material';
import { financeApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { downloadCsv } from '../utils/csvExport';
import { money, monthRange } from './accountingData';

const ActivityTable = ({ title, section }) => {
  const items = (section && section.items) || [];
  const total = Number(section?.total || 0);
  return (
    <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
        <Typography variant="subtitle1" fontWeight={600}>{title}</Typography>
        <Typography variant="subtitle1" fontWeight={700} color={total < 0 ? 'error.main' : 'success.main'}>
          {money(total)}
        </Typography>
      </Stack>
      {items.length === 0 ? (
        <Typography variant="body2" color="text.secondary">এই খাতে কোনো লেনদেন নেই</Typography>
      ) : (
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>বিবরণ</TableCell>
              <TableCell align="right">সংখ্যা</TableCell>
              <TableCell align="right">জমা (Inflow)</TableCell>
              <TableCell align="right">খরচ (Outflow)</TableCell>
              <TableCell align="right">নিট পরিবর্তন</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {items.map((item) => (
              <TableRow key={item.key || item.label}>
                <TableCell>{item.label}</TableCell>
                <TableCell align="right">{item.count || 0}</TableCell>
                <TableCell align="right">{money(item.inflow || 0)}</TableCell>
                <TableCell align="right">{money(item.outflow || 0)}</TableCell>
                <TableCell align="right" sx={{ fontWeight: 600, color: Number(item.net) < 0 ? 'error.main' : undefined }}>
                  {money(item.net || 0)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Paper>
  );
};

/** Direct-method Cash Flow Statement derived from posted ledger rows on Cash/Bank accounts. */
const CashFlowView = ({ api = financeApi }) => {
  const [range, setRange] = useState(monthRange());
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getCashFlow({ start_date: range.start, end_date: range.end });
      setData(res);
    } catch (e) {
      setData(null);
      setError(apiMessage(e, 'নগদ প্রবাহ বিবরণী লোড করা যায়নি'));
    } finally {
      setLoading(false);
    }
  }, [api, range.start, range.end]);

  useEffect(() => { load(); }, [load]);

  const handleExport = () => {
    if (!data) return;
    const rows = [
      ['পরিচালন', 'মোট পরিচালন নগদ প্রবাহ', data.operating?.total || 0],
      ['বিনিয়োগ', 'মোট বিনিয়োগ নগদ প্রবাহ', data.investing?.total || 0],
      ['অর্থায়ন', 'মোট অর্থায়ন নগদ প্রবাহ', data.financing?.total || 0],
      ['সারাংশ', 'শুরুর নগদ', data.opening_cash || 0],
      ['সারাংশ', 'নিট নগদ পরিবর্তন', data.net_change || 0],
      ['সারাংশ', 'শেষ নগদ', data.closing_cash || 0],
    ];
    downloadCsv(`cash-flow-${range.start}-to-${range.end}.csv`, ['খাত', 'বিবরণ', 'টাকা'], rows);
  };

  const accounts = (data && data.accounts) || [];
  const transfers = (data && data.internal_transfers && data.internal_transfers.items) || [];

  return (
    <Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }} alignItems={{ sm: 'center' }} justifyContent="space-between">
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
          <TextField
            type="date"
            size="small"
            label="শুরু"
            InputLabelProps={{ shrink: true }}
            value={range.start}
            onChange={(e) => setRange((r) => ({ ...r, start: e.target.value }))}
          />
          <TextField
            type="date"
            size="small"
            label="শেষ"
            InputLabelProps={{ shrink: true }}
            value={range.end}
            onChange={(e) => setRange((r) => ({ ...r, end: e.target.value }))}
          />
          {data && (
            <Chip
              color={data.reconciled ? 'success' : 'warning'}
              label={data.reconciled ? 'সমন্বিত' : 'অমিল'}
            />
          )}
        </Stack>
        <Stack direction="row" spacing={1}>
          <Button size="small" variant="outlined" startIcon={<RefreshIcon />} onClick={load} disabled={loading}>
            রিফ্রেশ
          </Button>
          <Button size="small" variant="outlined" startIcon={<DownloadIcon />} onClick={handleExport} disabled={!data}>
            এক্সপোর্ট
          </Button>
        </Stack>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {data && (
        <>
          <Grid container spacing={2} sx={{ mb: 2 }}>
            <Grid item xs={12} sm={4}>
              <Paper variant="outlined" sx={{ p: 2 }}>
                <Typography variant="caption" color="text.secondary">শুরুর নগদ ও ব্যাংক</Typography>
                <Typography variant="h6" data-testid="cf-opening">{money(data.opening_cash)}</Typography>
              </Paper>
            </Grid>
            <Grid item xs={12} sm={4}>
              <Paper variant="outlined" sx={{ p: 2 }}>
                <Typography variant="caption" color="text.secondary">নিট নগদ পরিবর্তন</Typography>
                <Typography variant="h6" data-testid="cf-net" color={Number(data.net_change) < 0 ? 'error.main' : 'success.main'}>
                  {money(data.net_change)}
                </Typography>
              </Paper>
            </Grid>
            <Grid item xs={12} sm={4}>
              <Paper variant="outlined" sx={{ p: 2 }}>
                <Typography variant="caption" color="text.secondary">শেষ নগদ ও ব্যাংক</Typography>
                <Typography variant="h6" data-testid="cf-closing">{money(data.closing_cash)}</Typography>
              </Paper>
            </Grid>
          </Grid>

          <ActivityTable title="পরিচালন কার্যক্রম (Operating)" section={data.operating} />
          <ActivityTable title="বিনিয়োগ কার্যক্রম (Investing)" section={data.investing} />
          <ActivityTable title="অর্থায়ন কার্যক্রম (Financing)" section={data.financing} />

          {accounts.length > 0 && (
            <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
              <Typography variant="subtitle1" fontWeight={600} sx={{ mb: 1 }}>
                নগদ ও ব্যাংক অ্যাকাউন্টভিত্তিক সারাংশ
              </Typography>
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>কোড</TableCell>
                      <TableCell>অ্যাকাউন্ট</TableCell>
                      <TableCell align="right">শুরু</TableCell>
                      <TableCell align="right">জমা</TableCell>
                      <TableCell align="right">উত্তোলন</TableCell>
                      <TableCell align="right">শেষ জের</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {accounts.map((a) => (
                      <TableRow key={a.account_uuid}>
                        <TableCell>{a.account_code}</TableCell>
                        <TableCell>{a.account_name_bn || a.account_name}</TableCell>
                        <TableCell align="right">{money(a.opening)}</TableCell>
                        <TableCell align="right">{money(a.inflow)}</TableCell>
                        <TableCell align="right">{money(a.outflow)}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 600 }}>{money(a.closing)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </Paper>
          )}

          {transfers.length > 0 && (
            <Paper variant="outlined" sx={{ p: 2 }}>
              <Typography variant="subtitle1" fontWeight={600} sx={{ mb: 1 }}>
                অভ্যন্তরীণ ট্রান্সফার (মোট নগদে পরিবর্তন: {money(data.internal_transfers?.total || 0)})
              </Typography>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>তারিখ</TableCell>
                    <TableCell>নম্বর</TableCell>
                    <TableCell>অ্যাকাউন্ট</TableCell>
                    <TableCell>বিবরণ</TableCell>
                    <TableCell align="right">পরিমাণ</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {transfers.map((t, idx) => (
                    <TableRow key={`${t.entry_number}-${idx}`}>
                      <TableCell>{t.date}</TableCell>
                      <TableCell>{t.entry_number}</TableCell>
                      <TableCell>{t.account_name}</TableCell>
                      <TableCell>{t.description}</TableCell>
                      <TableCell align="right" sx={{ color: Number(t.amount) < 0 ? 'error.main' : 'success.main' }}>
                        {money(t.amount)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Paper>
          )}
        </>
      )}
    </Box>
  );
};

export default CashFlowView;
