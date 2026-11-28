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
import { purchasingApi } from '../services/ErpApiService';
import { downloadCsv } from '../utils/csvExport';
import { money, monthRange } from '../halkhata/halkhataData';
import { apiMessage } from './purchaseData';
import SupplierStatementDialog from './SupplierStatementDialog';
import SupplierAdvanceDialog from './SupplierAdvanceDialog';
import { approvalNotice } from '../approvals/approvalData';

const defaultAsOf = () => monthRange().end;

const PAYABLES_CSV_COLUMNS = [
  { key: 'name', label: 'সরবরাহকারী' },
  { key: 'phone', label: 'ফোন' },
  { key: 'total', label: 'মোট দেনা', value: (r) => Number(r.total || 0) },
  { key: 'current', label: '০-৩০ দিন', value: (r) => Number(r.current || 0) },
  { key: 'days_31_60', label: '৩১-৬০ দিন', value: (r) => Number(r.days_31_60 || 0) },
  { key: 'days_61_90', label: '৬১-৯০ দিন', value: (r) => Number(r.days_61_90 || 0) },
  { key: 'over_90', label: '৯০+ দিন', value: (r) => Number(r.over_90 || 0) },
  { key: 'oldest_unpaid_date', label: 'পুরোনো বকেয়া তারিখ' },
  { key: 'overdue', label: 'মেয়াদোত্তীর্ণ', value: (r) => Number(r.overdue || 0) },
  { key: 'oldest_due_date', label: 'মেয়াদ পেরোনো তারিখ' },
  { key: 'advance', label: 'অগ্রিম', value: (r) => Number(r.advance || 0) },
];

/**
 * Supplier payables ageing breakdown + drill-down statement dialog.
 */
const SupplierPayablesTab = ({ api = purchasingApi, refreshKey = 0 }) => {
  const [asOfDate, setAsOfDate] = useState(defaultAsOf);
  const [report, setReport] = useState({
    as_of_date: defaultAsOf(),
    items: [],
    totals: { count: 0, total: 0, current: 0, days_31_60: 0, days_61_90: 0, over_90: 0 },
  });
  const [loaded, setLoaded] = useState(false);
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [error, setError] = useState('');
  const [viewingSupplier, setViewingSupplier] = useState(null);
  const [advancing, setAdvancing] = useState(false);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const data = await api.getSupplierBalances({ as_of_date: asOfDate });
      setReport(data || { items: [], totals: { count: 0, total: 0, current: 0, days_31_60: 0, days_61_90: 0, over_90: 0 } });
    } catch (e) {
      setError(apiMessage(e, 'সরবরাহকারী দেনার হিসাব লোড করা যায়নি'));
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
        <Button size="small" variant="contained" onClick={() => setAdvancing(true)}>
          সরবরাহকারীকে অগ্রিম
        </Button>
        <Button
          size="small"
          variant="outlined"
          startIcon={<DownloadIcon />}
          disabled={items.length === 0}
          onClick={() => downloadCsv({ filename: 'supplier-payables-ageing.csv', columns: PAYABLES_CSV_COLUMNS, rows: items })}
        >
          CSV এক্সপোর্ট
        </Button>
      </Stack>

      <Grid container spacing={2} sx={{ mb: 2 }}>
        {[
          { label: 'মোট দেনা', value: totals.total, testId: 'payable-total' },
          { label: '০-৩০ দিন', value: totals.current },
          { label: '৩১-৬০ দিন', value: totals.days_31_60 },
          { label: '৬১-৯০ দিন', value: totals.days_61_90 },
          { label: '৯০+ দিন', value: totals.over_90 },
          { label: 'মেয়াদোত্তীর্ণ', value: totals.overdue, testId: 'payables-overdue' },
          { label: 'অগ্রিম দেওয়া', value: totals.advance, testId: 'payables-advance' },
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

      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>সরবরাহকারী</TableCell>
              <TableCell>ফোন</TableCell>
              <TableCell align="right">মোট দেনা</TableCell>
              <TableCell align="right">০-৩০ দিন</TableCell>
              <TableCell align="right">৩১-৬০ দিন</TableCell>
              <TableCell align="right">৬১-৯০ দিন</TableCell>
              <TableCell align="right">৯০+ দিন</TableCell>
              <TableCell align="right">মেয়াদোত্তীর্ণ</TableCell>
              <TableCell align="right">অগ্রিম</TableCell>
              <TableCell />
            </TableRow>
          </TableHead>
          <TableBody>
            {loaded && !error && items.length === 0 && (
              <TableRow>
                <TableCell colSpan={10} align="center">{onlyOverdue ? 'মেয়াদোত্তীর্ণ কোনো দেনা নেই' : 'কোনো বকেয়া দেনা নেই'}</TableCell>
              </TableRow>
            )}
            {items.map((r) => (
              <TableRow key={r.supplier_uuid}>
                <TableCell>{r.name}</TableCell>
                <TableCell>{r.phone || '—'}</TableCell>
                <TableCell align="right"><strong>{money(r.total)}</strong></TableCell>
                <TableCell align="right">{money(r.current)}</TableCell>
                <TableCell align="right">{money(r.days_31_60)}</TableCell>
                <TableCell align="right">{money(r.days_61_90)}</TableCell>
                <TableCell align="right">{money(r.over_90)}</TableCell>
                <TableCell align="right" sx={Number(r.overdue) > 0 ? { color: 'error.main', fontWeight: 600 } : undefined}>{money(r.overdue)}</TableCell>
                <TableCell align="right">{Number(r.advance) > 0 ? money(r.advance) : '—'}</TableCell>
                <TableCell align="right">
                  <Button
                    size="small"
                    aria-label={`বিবরণী: ${r.name}`}
                    onClick={() => setViewingSupplier(r)}
                  >
                    বিবরণী
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      <SupplierAdvanceDialog
        open={advancing}
        api={api}
        onClose={() => setAdvancing(false)}
        onSaved={(result) => {
          setAdvancing(false);
          setNotice(approvalNotice(result)
            || `অগ্রিম দেওয়া হয়েছে${result && result.payment_number ? ` (${result.payment_number})` : ''}; অগ্রিম বাকি ${money(result ? result.advance_balance : 0)}`);
          load();
        }}
      />

      <SupplierStatementDialog
        supplier={viewingSupplier}
        api={api}
        onClose={() => setViewingSupplier(null)}
      />
    </Box>
  );
};

export default SupplierPayablesTab;
