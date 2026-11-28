import React, { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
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

const KIND_LABELS = Object.freeze({
  purchase_order: 'ক্রয় আদেশ',
  purchase_return: 'ক্রয় ফেরত',
  debit_note: 'ডেবিট নোট',
  supplier_payment: 'পেমেন্ট',
  supplier_advance: 'অগ্রিম',
});

const STATEMENT_CSV_COLUMNS = [
  { key: 'date', label: 'তারিখ' },
  { key: 'kind', label: 'ধরন', value: (r) => KIND_LABELS[r.kind] || r.kind || '' },
  { key: 'ref', label: 'রেফারেন্স' },
  { key: 'due_date', label: 'পরিশোধের তারিখ', value: (r) => r.due_date || '' },
  { key: 'charge', label: 'দেনা বাড়ল', value: (r) => Number(r.charge || 0) },
  { key: 'credit', label: 'দেনা কমল', value: (r) => Number(r.credit || 0) },
  { key: 'balance', label: 'জের', value: (r) => Number(r.balance || 0) },
];

/**
 * Displays one supplier's chronological payable statement (POs, returns, and payments).
 */
const SupplierStatementDialog = ({ supplier, onClose, api = purchasingApi }) => {
  const [range, setRange] = useState(monthRange());
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const supplierId = supplier?.supplier_uuid || supplier?.id || null;

  useEffect(() => {
    if (!supplierId) return undefined;
    let alive = true;
    setError('');
    api.getSupplierStatement(supplierId, { start_date: range.start, end_date: range.end })
      .then((res) => { if (alive) setData(res); })
      .catch((e) => { if (alive) { setData(null); setError(apiMessage(e, 'সরবরাহকারী বিবরণী লোড করা যায়নি')); } });
    return () => { alive = false; };
  }, [supplierId, range, api]);

  const lines = Array.isArray(data?.lines) ? data.lines : [];

  return (
    <Dialog open={Boolean(supplier)} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>{supplier ? `${supplier.name} · সরবরাহকারী বিবরণী` : 'সরবরাহকারী বিবরণী'}</DialogTitle>
      <DialogContent dividers>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={2} sx={{ mb: 2 }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              type="date"
              size="small"
              label="শুরু"
              InputLabelProps={{ shrink: true }}
              value={range.start}
              onChange={(e) => setRange({ ...range, start: e.target.value })}
            />
            <TextField
              type="date"
              size="small"
              label="শেষ"
              InputLabelProps={{ shrink: true }}
              value={range.end}
              onChange={(e) => setRange({ ...range, end: e.target.value })}
            />
          </Stack>
          <Button
            size="small"
            variant="outlined"
            startIcon={<DownloadIcon />}
            disabled={lines.length === 0}
            onClick={() => downloadCsv({ filename: 'supplier-statement.csv', columns: STATEMENT_CSV_COLUMNS, rows: lines })}
          >
            CSV এক্সপোর্ট
          </Button>
        </Stack>

        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

        {data && (
          <>
            <Typography variant="body2" sx={{ mb: 1 }}>
              শুরুর দেনা: <strong>{money(data.opening)}</strong>
            </Typography>
            <TableContainer component={Paper} variant="outlined">
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>তারিখ</TableCell>
                    <TableCell>ধরন</TableCell>
                    <TableCell>রেফারেন্স</TableCell>
                    <TableCell>পরিশোধের তারিখ</TableCell>
                    <TableCell align="right">দেনা বাড়ল</TableCell>
                    <TableCell align="right">দেনা কমল</TableCell>
                    <TableCell align="right">জের</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {lines.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={7} align="center">এই সময়ে কোনো লেনদেন নেই</TableCell>
                    </TableRow>
                  )}
                  {lines.map((l, idx) => (
                    <TableRow key={`${l.ref}-${idx}`}>
                      <TableCell>{l.date}</TableCell>
                      <TableCell>{KIND_LABELS[l.kind] || l.kind}</TableCell>
                      <TableCell>{l.ref}</TableCell>
                      <TableCell>{l.due_date || ''}</TableCell>
                      <TableCell align="right">{l.charge ? money(l.charge) : ''}</TableCell>
                      <TableCell align="right">{l.credit ? money(l.credit) : ''}</TableCell>
                      <TableCell align="right">{money(l.balance)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
            <Typography variant="subtitle1" sx={{ mt: 2 }}>
              শেষ দেনা: <strong data-testid="supplier-statement-closing">{money(data.closing)}</strong>
            </Typography>
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>বন্ধ করুন</Button>
      </DialogActions>
    </Dialog>
  );
};

export default SupplierStatementDialog;
