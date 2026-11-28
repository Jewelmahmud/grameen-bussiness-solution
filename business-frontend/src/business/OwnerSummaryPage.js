import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Grid,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { Download as DownloadIcon, Refresh as RefreshIcon } from '@mui/icons-material';
import { businessApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { money, monthRange } from '../finance/financeData';
import { downloadCsv } from '../utils/csvExport';
import { useOptionalBusiness } from './BusinessContext';
import { normalizeOwnerSummary } from './branchAndSummaryData';

const SUMMARY_COLUMNS = [
  { label: 'ব্যবসা', key: 'name' },
  { label: 'বিক্রয়', value: (r) => r.salesTotal.toFixed(2) },
  { label: 'নগদ আয়', value: (r) => r.cashIn.toFixed(2) },
  { label: 'নগদ ব্যয়', value: (r) => r.cashOut.toFixed(2) },
  { label: 'মোট বাকি', value: (r) => r.totalDue.toFixed(2) },
  { label: 'নিট লাভ', value: (r) => (r.netProfit === null ? '' : r.netProfit.toFixed(2)) },
];

/** Owner-only read-only combined summary across all active businesses of the tenant. */
const OwnerSummaryPage = ({ api = businessApi, onExport = downloadCsv }) => {
  const navigate = useNavigate();
  const businessCtx = useOptionalBusiness();
  const [range, setRange] = useState(monthRange());
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getOwnerSummary({ start_date: range.start, end_date: range.end });
      setSummary(normalizeOwnerSummary(data));
    } catch (err) {
      setSummary(null);
      setError(apiMessage(err, 'সব ব্যবসার সারসংক্ষেপ লোড করা যায়নি'));
    } finally {
      setLoading(false);
    }
  }, [api, range]);

  useEffect(() => {
    load();
  }, [load]);

  const openBusiness = (businessId) => {
    if (businessCtx && businessCtx.switchBusiness) {
      businessCtx.switchBusiness(businessId);
    }
    navigate('/business/dashboard');
  };

  const rows = summary?.businesses || [];
  const totals = summary?.totals;

  return (
    <Box sx={{ p: { xs: 1, md: 3 } }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2} sx={{ mb: 2 }}>
        <Box>
          <Typography variant="h5" fontWeight={700}>সব ব্যবসা (মালিকের সারসংক্ষেপ)</Typography>
          <Typography variant="body2" color="text.secondary">
            আপনার সকল সক্রিয় ব্যবসার সম্মিলিত বিক্রয়, নগদ প্রবাহ, বাকি ও লাভের হিসাব (শুধু দেখার জন্য)
          </Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button
            variant="outlined"
            startIcon={<DownloadIcon />}
            disabled={loading || rows.length === 0}
            onClick={() => onExport({
              filename: 'all-businesses-summary',
              columns: SUMMARY_COLUMNS,
              rows,
            })}
          >
            এক্সপোর্ট
          </Button>
          <Button variant="outlined" startIcon={<RefreshIcon />} onClick={load} disabled={loading}>
            রিফ্রেশ
          </Button>
        </Stack>
      </Stack>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 3 }}>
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
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
          <CircularProgress size={30} />
        </Box>
      ) : summary && (
        <>
          <Grid container spacing={2} sx={{ mb: 3 }} data-testid="owner-summary-totals">
            {[
              ['মোট বিক্রয়', money(totals.salesTotal)],
              ['নগদ আয়', money(totals.cashIn)],
              ['নগদ ব্যয়', money(totals.cashOut)],
              ['মোট বাকি', money(totals.totalDue)],
              ['নিট লাভ', totals.netProfit === null ? '—' : money(totals.netProfit)],
            ].map(([label, val]) => (
              <Grid item xs={6} sm={4} md={2.4} key={label}>
                <Card variant="outlined">
                  <CardContent>
                    <Typography variant="caption" color="text.secondary">{label}</Typography>
                    <Typography variant="h6" fontWeight={700}>{val}</Typography>
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>

          <TableContainer component={Paper}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>ব্যবসা</TableCell>
                  <TableCell align="right">বিক্রয়</TableCell>
                  <TableCell align="right">নগদ আয়</TableCell>
                  <TableCell align="right">নগদ ব্যয়</TableCell>
                  <TableCell align="right">বাকি</TableCell>
                  <TableCell align="right">নিট লাভ</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                      কোনো সক্রিয় ব্যবসা পাওয়া যায়নি
                    </TableCell>
                  </TableRow>
                ) : (
                  <>
                    {rows.map((b) => (
                      <TableRow key={b.id} hover>
                        <TableCell>
                          <Button size="small" sx={{ textTransform: 'none', fontWeight: 600, p: 0 }} onClick={() => openBusiness(b.id)}>
                            {b.name}
                          </Button>
                        </TableCell>
                        <TableCell align="right">{money(b.salesTotal)}</TableCell>
                        <TableCell align="right">{money(b.cashIn)}</TableCell>
                        <TableCell align="right">{money(b.cashOut)}</TableCell>
                        <TableCell align="right">{money(b.totalDue)}</TableCell>
                        <TableCell align="right">{b.netProfit === null ? '—' : money(b.netProfit)}</TableCell>
                      </TableRow>
                    ))}
                    <TableRow sx={{ bgcolor: 'grey.100' }}>
                      <TableCell sx={{ fontWeight: 700 }}>সর্বমোট</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>{money(totals.salesTotal)}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>{money(totals.cashIn)}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>{money(totals.cashOut)}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>{money(totals.totalDue)}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>
                        {totals.netProfit === null ? '—' : money(totals.netProfit)}
                      </TableCell>
                    </TableRow>
                  </>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      )}
    </Box>
  );
};

export default OwnerSummaryPage;
