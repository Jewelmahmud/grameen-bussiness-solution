import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  FormControl,
  Grid,
  InputAdornment,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import {
  AssignmentReturn as ReturnIcon,
  AttachMoney as MoneyIcon,
  Download as DownloadIcon,
  Refresh as RefreshIcon,
  Search as SearchIcon,
} from '@mui/icons-material';
import { purchasingApi } from '../services/ErpApiService';
import { downloadCsv } from '../utils/csvExport';
import {
  apiMessage,
  filterPurchaseReturns,
  normalizePurchaseReturn,
  returnStatusColor,
  returnStatusLabel,
} from './purchaseData';
import { formatMoney } from '../utils/format';

const RETURN_EXPORT_COLUMNS = [
  { label: 'ফেরত নম্বর', key: 'number' },
  { label: 'তারিখ', key: 'date' },
  { label: 'সরবরাহকারী', key: 'supplierName' },
  { label: 'গুদাম', key: 'warehouseName' },
  { label: 'মোট মূল্য', value: (r) => r.total.toFixed(2) },
  { label: 'অবস্থা', value: (r) => returnStatusLabel(r.status) },
];

const PurchaseReturnsTab = ({ api = purchasingApi, refreshKey = 0, onExport = downloadCsv }) => {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('all');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.listPurchaseReturns({ limit: 200 });
      const list = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : []);
      setRows(list.map(normalizePurchaseReturn));
    } catch (err) {
      setError(apiMessage(err, 'ক্রয় ফেরতের তালিকা লোড করা যায়নি'));
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const suppliers = useMemo(
    () => [...new Set(rows.map((r) => r.supplierName).filter(Boolean))],
    [rows],
  );

  const filtered = useMemo(
    () => filterPurchaseReturns(rows, { search, supplier: supplierFilter }),
    [rows, search, supplierFilter],
  );

  const totalAmount = useMemo(
    () => filtered.reduce((sum, r) => sum + r.total, 0),
    [filtered],
  );

  return (
    <Box>
      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid item xs={12} sm={6} md={4}>
          <Card>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Box>
                  <Typography variant="body2" color="text.secondary">
                    মোট ফেরত
                  </Typography>
                  <Typography variant="h5" sx={{ fontWeight: 600 }} data-testid="returns-count">
                    {filtered.length}
                  </Typography>
                </Box>
                <ReturnIcon sx={{ fontSize: 36, color: 'warning.main', opacity: 0.8 }} />
              </Box>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={4}>
          <Card>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Box>
                  <Typography variant="body2" color="text.secondary">
                    মোট ফেরতের মূল্য
                  </Typography>
                  <Typography variant="h5" sx={{ fontWeight: 600 }} data-testid="returns-total">
                    {formatMoney(totalAmount)}
                  </Typography>
                </Box>
                <MoneyIcon sx={{ fontSize: 36, color: 'error.main', opacity: 0.8 }} />
              </Box>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Paper sx={{ p: 2, mb: 3 }}>
        <Grid container spacing={2} alignItems="center">
          <Grid item xs={12} md={5}>
            <TextField
              fullWidth
              size="small"
              placeholder="ফেরত নম্বর বা সরবরাহকারী খুঁজুন..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon />
                  </InputAdornment>
                ),
              }}
            />
          </Grid>

          <Grid item xs={12} sm={6} md={4}>
            <FormControl fullWidth size="small">
              <InputLabel>সরবরাহকারী</InputLabel>
              <Select
                value={supplierFilter}
                label="সরবরাহকারী"
                onChange={(e) => setSupplierFilter(e.target.value)}
              >
                <MenuItem value="all">সকল সরবরাহকারী</MenuItem>
                {suppliers.map((name) => (
                  <MenuItem key={name} value={name}>{name}</MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>

          <Grid item xs={12} sm={6} md={3} sx={{ display: 'flex', gap: 1, justifyContent: { md: 'flex-end' } }}>
            <Button
              variant="outlined"
              startIcon={<DownloadIcon />}
              disabled={loading || filtered.length === 0}
              onClick={() => onExport({
                filename: 'purchase-returns',
                columns: RETURN_EXPORT_COLUMNS,
                rows: filtered,
              })}
            >
              এক্সপোর্ট
            </Button>
            <Button
              variant="outlined"
              startIcon={<RefreshIcon />}
              onClick={load}
              disabled={loading}
            >
              রিফ্রেশ
            </Button>
          </Grid>
        </Grid>
      </Paper>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <TableContainer component={Paper}>
        <Table>
          <TableHead>
            <TableRow>
              <TableCell>ফেরত নম্বর</TableCell>
              <TableCell>তারিখ</TableCell>
              <TableCell>সরবরাহকারী</TableCell>
              <TableCell>গুদাম</TableCell>
              <TableCell align="right">মোট মূল্য</TableCell>
              <TableCell align="center">অবস্থা</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={6} align="center" sx={{ py: 4 }}>
                  <CircularProgress size={28} />
                </TableCell>
              </TableRow>
            ) : filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                  কোনো ক্রয় ফেরত পাওয়া যায়নি
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((row) => (
                <TableRow key={row.id || row.number} hover>
                  <TableCell sx={{ fontWeight: 600 }}>{row.number}</TableCell>
                  <TableCell>{row.date || '-'}</TableCell>
                  <TableCell>{row.supplierName || '-'}</TableCell>
                  <TableCell>{row.warehouseName || '-'}</TableCell>
                  <TableCell align="right">{formatMoney(row.total)}</TableCell>
                  <TableCell align="center">
                    <Chip
                      label={returnStatusLabel(row.status)}
                      color={returnStatusColor(row.status)}
                      size="small"
                    />
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
};

export default PurchaseReturnsTab;
