import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  FormControlLabel,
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
import { Download as DownloadIcon } from '@mui/icons-material';
import { financeApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { downloadCsv } from '../utils/csvExport';
import { money, monthRange } from './halkhataData';

const defaultAsOf = () => monthRange().end;

const AGEING_CSV_COLUMNS = [
  { key: 'name', label: 'গ্রাহক' },
  { key: 'phone', label: 'ফোন' },
  { key: 'customer_code', label: 'কোড' },
  { key: 'total', label: 'মোট বাকি', value: (r) => Number(r.total || 0) },
  { key: 'current', label: '০-৩০ দিন', value: (r) => Number(r.current || 0) },
  { key: 'days_31_60', label: '৩১-৬০ দিন', value: (r) => Number(r.days_31_60 || 0) },
  { key: 'days_61_90', label: '৬১-৯০ দিন', value: (r) => Number(r.days_61_90 || 0) },
  { key: 'over_90', label: '৯০+ দিন', value: (r) => Number(r.over_90 || 0) },
  { key: 'oldest_unpaid_date', label: 'পুরোনো বকেয়া তারিখ' },
  { key: 'overdue', label: 'মেয়াদোত্তীর্ণ', value: (r) => Number(r.overdue || 0) },
  { key: 'oldest_due_date', label: 'মেয়াদ পেরোনো তারিখ' },
];

/**
 * Customer receivable ageing report (0-30, 31-60, 61-90, 90+ days).
 */
const ReceivableAgeingTab = ({
  api = financeApi,
  refreshKey = 0,
  onCollect,
  onViewStatement,
}) => {
  const [asOfDate, setAsOfDate] = useState(defaultAsOf);
  const [report, setReport] = useState({
    as_of_date: defaultAsOf(),
    items: [],
    totals: { count: 0, total: 0, current: 0, days_31_60: 0, days_61_90: 0, over_90: 0 },
  });
  const [loaded, setLoaded] = useState(false);
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const data = await api.getReceivableAgeing({ as_of_date: asOfDate });
      setReport(data || { items: [], totals: { count: 0, total: 0, current: 0, days_31_60: 0, days_61_90: 0, over_90: 0 } });
    } catch (e) {
      setError(apiMessage(e, 'বকেয়া বিশ্লেষণ লোড করা যায়নি'));
    } finally {
      setLoaded(true);
    }
  }, [api, asOfDate, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    load();
  }, [load]);

  const all = Array.isArray(report.items) ? report.items : [];
  const items = onlyOverdue ? all.filter((r) => Number(r.overdue) > 0) : all;
  const totals = report.totals || { total: 0, current: 0, days_31_60: 0, days_61_90: 0, over_90: 0 };

  const toCustomerActionRow = (r) => ({
    id: r.customer_uuid,
    name: r.name,
    phone: r.phone || '',
    code: r.customer_code || '',
    due: Number(r.total || 0),
  });

  return (
    <Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2} sx={{ mb: 2 }}>
        <TextField
          type="date"
          size="small"
          label="তারিখ অনুযায়ী"
          InputLabelProps={{ shrink: true }}
          value={asOfDate}
          onChange={(e) => setAsOfDate(e.target.value)}
        />
        <FormControlLabel
          sx={{ mr: 'auto' }}
          control={<Checkbox size="small" checked={onlyOverdue} onChange={(e) => setOnlyOverdue(e.target.checked)} />}
          label="শুধু মেয়াদোত্তীর্ণ"
        />
        <Button
          size="small"
          variant="outlined"
          startIcon={<DownloadIcon />}
          disabled={items.length === 0}
          onClick={() => downloadCsv({ filename: 'receivable-ageing.csv', columns: AGEING_CSV_COLUMNS, rows: items })}
        >
          CSV এক্সপোর্ট
        </Button>
      </Stack>

      <Grid container spacing={2} sx={{ mb: 2 }}>
        {[
          { label: 'মোট পাওনা', value: totals.total, testId: 'ageing-total' },
          { label: '০-৩০ দিন', value: totals.current },
          { label: '৩১-৬০ দিন', value: totals.days_31_60 },
          { label: '৬১-৯০ দিন', value: totals.days_61_90 },
          { label: '৯০+ দিন', value: totals.over_90 },
          { label: 'মেয়াদোত্তীর্ণ', value: totals.overdue, testId: 'ageing-overdue' },
        ].map((card) => (
          <Grid item xs={6} sm={4} md={2} key={card.label}>
            <Card variant="outlined">
              <CardContent>
                <Typography variant="caption" color="text.secondary">{card.label}</Typography>
                <Typography variant="h6" data-testid={card.testId}>{money(card.value)}</Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>গ্রাহক</TableCell>
              <TableCell>ফোন</TableCell>
              <TableCell align="right">মোট বাকি</TableCell>
              <TableCell align="right">০-৩০ দিন</TableCell>
              <TableCell align="right">৩১-৬০ দিন</TableCell>
              <TableCell align="right">৬১-৯০ দিন</TableCell>
              <TableCell align="right">৯০+ দিন</TableCell>
              <TableCell align="right">মেয়াদোত্তীর্ণ</TableCell>
              <TableCell />
            </TableRow>
          </TableHead>
          <TableBody>
            {loaded && !error && items.length === 0 && (
              <TableRow>
                <TableCell colSpan={9} align="center">{onlyOverdue ? 'মেয়াদোত্তীর্ণ কোনো পাওনা নেই' : 'কোনো বকেয়া পাওনা নেই'}</TableCell>
              </TableRow>
            )}
            {items.map((r) => (
              <TableRow key={r.customer_uuid}>
                <TableCell>{r.name}</TableCell>
                <TableCell>{r.phone || '—'}</TableCell>
                <TableCell align="right"><strong>{money(r.total)}</strong></TableCell>
                <TableCell align="right">{money(r.current)}</TableCell>
                <TableCell align="right">{money(r.days_31_60)}</TableCell>
                <TableCell align="right">{money(r.days_61_90)}</TableCell>
                <TableCell align="right">{money(r.over_90)}</TableCell>
                <TableCell align="right" sx={Number(r.overdue) > 0 ? { color: 'error.main', fontWeight: 600 } : undefined}>{money(r.overdue)}</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                  {onCollect && (
                    <Button
                      size="small"
                      aria-label={`আদায়: ${r.name}`}
                      onClick={() => onCollect(toCustomerActionRow(r))}
                    >
                      আদায়
                    </Button>
                  )}
                  {onViewStatement && (
                    <Button
                      size="small"
                      aria-label={`হিসাব: ${r.name}`}
                      onClick={() => onViewStatement(toCustomerActionRow(r))}
                    >
                      হিসাব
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

export default ReceivableAgeingTab;
