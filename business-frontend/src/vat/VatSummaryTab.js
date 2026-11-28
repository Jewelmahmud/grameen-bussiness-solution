import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Chip, Grid, Paper, Stack, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { Download as DownloadIcon } from '@mui/icons-material';
import { reportApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { downloadCsv } from '../utils/csvExport';
import { monthRange } from '../finance/financeData';
import { formatMoney } from '../utils/format';

const money = (n) => formatMoney(n);

const VatSummaryTab = ({ api = reportApi }) => {
  const [range, setRange] = useState(monthRange());
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getVatSummary(range.start, range.end);
      setData(res);
    } catch (e) {
      setError(apiMessage(e, 'ভ্যাট সারসংক্ষেপ লোড করা যায়নি'));
    } finally {
      setLoading(false);
    }
  }, [api, range.start, range.end]);

  useEffect(() => { load(); }, [load]);

  const handleExport = () => {
    if (!data) return;
    downloadCsv(
      `vat-summary-${range.start}-to-${range.end}.csv`,
      ['ভ্যাট হার (%)', 'করযোগ্য মূল্য', 'ভ্যাট পরিমাণ', 'আইটেম সংখ্যা'],
      (data.by_rate || []).map((r) => [r.rate, r.taxable_amount, r.vat_amount, r.item_count]),
    );
  };

  return (
    <Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2} sx={{ mb: 2 }}>
        <Stack direction="row" spacing={2} alignItems="center" flexWrap="wrap">
          <TextField type="date" size="small" label="শুরু" InputLabelProps={{ shrink: true }} value={range.start}
            onChange={(e) => setRange((r) => ({ ...r, start: e.target.value }))} />
          <TextField type="date" size="small" label="শেষ" InputLabelProps={{ shrink: true }} value={range.end}
            onChange={(e) => setRange((r) => ({ ...r, end: e.target.value }))} />
          {data?.bin_number && <Chip color="info" label={`BIN / TIN: ${data.bin_number}`} />}
        </Stack>
        <Button size="small" variant="outlined" startIcon={<DownloadIcon />} onClick={handleExport} disabled={!data}>
          এক্সপোর্ট
        </Button>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {data && (
        <>
          <Grid container spacing={2} sx={{ mb: 2 }}>
            <Grid item xs={12} sm={3}>
              <Paper variant="outlined" sx={{ p: 2 }}>
                <Typography variant="caption" color="text.secondary">আউটপুট ভ্যাট (বিক্রয়)</Typography>
                <Typography variant="h6">{money(data.output_vat)}</Typography>
              </Paper>
            </Grid>
            <Grid item xs={12} sm={3}>
              <Paper variant="outlined" sx={{ p: 2 }}>
                <Typography variant="caption" color="text.secondary">ইনপুট ভ্যাট (ক্রয়)</Typography>
                <Typography variant="h6">{money(data.input_vat)}</Typography>
              </Paper>
            </Grid>
            <Grid item xs={12} sm={3}>
              <Paper variant="outlined" sx={{ p: 2 }}>
                <Typography variant="caption" color="text.secondary">প্রদেয় নিট ভ্যাট</Typography>
                <Typography variant="h6" data-testid="vat-net" color={Number(data.net_vat_payable) >= 0 ? 'primary.main' : 'success.main'}>
                  {money(data.net_vat_payable)}
                </Typography>
              </Paper>
            </Grid>
            <Grid item xs={12} sm={3}>
              <Paper variant="outlined" sx={{ p: 2 }}>
                <Typography variant="caption" color="text.secondary">করযোগ্য বিক্রয়</Typography>
                <Typography variant="h6">{money(data.taxable_sales)}</Typography>
              </Paper>
            </Grid>
          </Grid>

          <TableContainer component={Paper}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>ভ্যাট হার (%)</TableCell>
                  <TableCell align="right">করযোগ্য বিক্রয়</TableCell>
                  <TableCell align="right">ভ্যাটের পরিমাণ</TableCell>
                  <TableCell align="right">লাইন সংখ্যা</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {!loading && (!data.by_rate || data.by_rate.length === 0) && (
                  <TableRow><TableCell colSpan={4} align="center">এই সময়ে কোনো ভ্যাট তথ্য নেই</TableCell></TableRow>
                )}
                {(data.by_rate || []).map((row) => (
                  <TableRow key={row.rate}>
                    <TableCell>{`${row.rate}%`}</TableCell>
                    <TableCell align="right">{money(row.taxable_amount)}</TableCell>
                    <TableCell align="right">{money(row.vat_amount)}</TableCell>
                    <TableCell align="right">{row.item_count}</TableCell>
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

export default VatSummaryTab;
