import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Grid, IconButton, MenuItem, Paper, Stack, Tab, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, Tabs, TextField, Typography,
} from '@mui/material';
import {
  Add as AddIcon, AttachFile as AttachIcon, Delete as DeleteIcon, Download as DownloadIcon, Edit as EditIcon,
} from '@mui/icons-material';
import AttachmentsDialog from '../attachments/AttachmentsDialog';
import { financeApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { downloadCsv } from '../utils/csvExport';
import ExpenseDialog from './ExpenseDialog';
import { approvalNotice } from '../approvals/approvalData';
import {
  PAYMENT_METHODS, kindLabel, methodLabel, money, monthRange, normalizeCashBook, normalizeExpense,
} from './financeData';

const EXPENSE_COLUMNS = [
  { label: 'নম্বর', key: 'number' },
  { label: 'তারিখ', key: 'date' },
  { label: 'ক্যাটাগরি', key: 'categoryName' },
  { label: 'বিবরণ', key: 'description' },
  { label: 'পদ্ধতি', key: 'methodName' },
  { label: 'পরিমাণ', value: (r) => r.amount.toFixed(2) },
];

const CASHBOOK_COLUMNS = [
  { label: 'তারিখ', key: 'date' },
  { label: 'ধরন', value: (r) => kindLabel(r.kind) },
  { label: 'রেফারেন্স', key: 'ref' },
  { label: 'পদ্ধতি', value: (r) => methodLabel(r.method) },
  { label: 'আয়', value: (r) => (r.in ? r.in.toFixed(2) : '') },
  { label: 'ব্যয়', value: (r) => (r.out ? r.out.toFixed(2) : '') },
  { label: 'জের', value: (r) => r.balance.toFixed(2) },
];

/** Expenses (list, add, edit, delete) and the cash book (money in and out per payment method). */
const ExpensesPage = ({ api = financeApi, onExport = downloadCsv }) => {
  const [tab, setTab] = useState(0);
  const [range, setRange] = useState(monthRange());
  const [method, setMethod] = useState('');
  const [expenses, setExpenses] = useState([]);
  const [categories, setCategories] = useState([]);
  const [book, setBook] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState('');
  const [files, setFiles] = useState(null);

  const loadExpenses = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await api.listExpenses({ start_date: range.start, end_date: range.end, limit: 200 });
      setExpenses((Array.isArray(rows) ? rows : []).map(normalizeExpense));
    } catch (e) {
      setError(apiMessage(e, 'খরচ লোড করা যায়নি'));
    } finally {
      setLoading(false);
    }
  }, [api, range]);

  const loadBook = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getCashBook({ start_date: range.start, end_date: range.end, ...(method ? { method } : {}) });
      setBook(normalizeCashBook(data));
    } catch (e) {
      setBook(null);
      setError(apiMessage(e, 'ক্যাশ বুক লোড করা যায়নি'));
    } finally {
      setLoading(false);
    }
  }, [api, range, method]);

  useEffect(() => {
    api.listExpenseCategories().then((c) => setCategories(Array.isArray(c) ? c : [])).catch(() => setCategories([]));
  }, [api]);

  useEffect(() => { if (tab === 0) loadExpenses(); else loadBook(); }, [tab, loadExpenses, loadBook]);

  const total = useMemo(() => expenses.reduce((s, e) => s + e.amount, 0), [expenses]);

  const remove = async (expense) => {
    if (!window.confirm(`${expense.number} খরচটি মুছে ফেলবেন?`)) return;
    try {
      await api.deleteExpense(expense.id);
      await loadExpenses();
    } catch (e) {
      setError(apiMessage(e, 'খরচ মুছা যায়নি'));
    }
  };

  return (
    <Box sx={{ p: { xs: 1, md: 3 } }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2} sx={{ mb: 2 }}>
        <Typography variant="h5" fontWeight={700}>খরচ ও ক্যাশ বুক</Typography>
        <Stack direction="row" spacing={1}>
          <Button
            variant="outlined"
            startIcon={<DownloadIcon />}
            disabled={tab === 0 ? expenses.length === 0 : !(book && book.rows.length > 0)}
            onClick={() => (tab === 0
              ? onExport({ filename: 'expenses', columns: EXPENSE_COLUMNS, rows: expenses })
              : onExport({ filename: 'cash-book', columns: CASHBOOK_COLUMNS, rows: book?.rows || [] }))}
          >
            এক্সপোর্ট
          </Button>
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => { setEditing(null); setAdding(true); }}>নতুন খরচ</Button>
        </Stack>
      </Stack>

      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }}>
        <Tab label="খরচ" />
        <Tab label="ক্যাশ বুক" />
      </Tabs>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }}>
        <TextField type="date" size="small" label="শুরু" InputLabelProps={{ shrink: true }} value={range.start}
          onChange={(e) => setRange({ ...range, start: e.target.value })} />
        <TextField type="date" size="small" label="শেষ" InputLabelProps={{ shrink: true }} value={range.end}
          onChange={(e) => setRange({ ...range, end: e.target.value })} />
        {tab === 1 && (
          <TextField select size="small" label="পদ্ধতি" value={method} onChange={(e) => setMethod(e.target.value)} sx={{ minWidth: 180 }}>
            <MenuItem value="">সব পদ্ধতি</MenuItem>
            {PAYMENT_METHODS.map((m) => <MenuItem key={m.value} value={m.value}>{m.label}</MenuItem>)}
          </TextField>
        )}
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {notice && <Alert severity="info" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}

      {tab === 0 && (
        <>
          <Typography data-testid="expense-total" variant="subtitle1" sx={{ mb: 1 }}>
            মোট খরচ: {money(total)}
          </Typography>
          <TableContainer component={Paper}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>নম্বর</TableCell><TableCell>তারিখ</TableCell><TableCell>ক্যাটাগরি</TableCell>
                  <TableCell>বিবরণ</TableCell><TableCell>পদ্ধতি</TableCell><TableCell align="right">পরিমাণ</TableCell><TableCell />
                </TableRow>
              </TableHead>
              <TableBody>
                {!loading && expenses.length === 0 && (
                  <TableRow><TableCell colSpan={7} align="center">এই সময়ে কোনো খরচ নেই</TableCell></TableRow>
                )}
                {expenses.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell>{e.number}</TableCell>
                    <TableCell>{e.date}</TableCell>
                    <TableCell>{e.categoryName}</TableCell>
                    <TableCell>{e.description}</TableCell>
                    <TableCell>{e.methodName}</TableCell>
                    <TableCell align="right">{money(e.amount)}</TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                      <IconButton size="small" aria-label={`ফাইল: ${e.number}`}
                        onClick={() => setFiles({ type: 'expense', uuid: e.id, title: e.number })}><AttachIcon fontSize="small" /></IconButton>
                      <IconButton size="small" aria-label="সম্পাদনা" onClick={() => { setEditing(e); setAdding(true); }}><EditIcon fontSize="small" /></IconButton>
                      <IconButton size="small" aria-label="মুছুন" onClick={() => remove(e)}><DeleteIcon fontSize="small" /></IconButton>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      )}

      {tab === 1 && book && (
        <>
          <Grid container spacing={2} sx={{ mb: 2 }} data-testid="cashbook-totals">
            {[['শুরুর জের', book.totals.opening], ['মোট আয়', book.totals.in], ['মোট ব্যয়', book.totals.out], ['শেষ জের', book.totals.closing]].map(([label, value]) => (
              <Grid item xs={6} md={3} key={label}>
                <Card variant="outlined"><CardContent>
                  <Typography variant="caption" color="text.secondary">{label}</Typography>
                  <Typography variant="h6">{money(value)}</Typography>
                </CardContent></Card>
              </Grid>
            ))}
          </Grid>
          <Stack direction="row" spacing={1} sx={{ mb: 2, flexWrap: 'wrap' }}>
            {book.methods.map((m) => (
              <Typography key={m.method} variant="body2" sx={{ mr: 2 }}>{m.label}: {money(m.closing)}</Typography>
            ))}
          </Stack>
          <TableContainer component={Paper}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>তারিখ</TableCell><TableCell>ধরন</TableCell><TableCell>রেফারেন্স</TableCell><TableCell>পদ্ধতি</TableCell>
                  <TableCell align="right">আয়</TableCell><TableCell align="right">ব্যয়</TableCell><TableCell align="right">জের</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {!loading && book.rows.length === 0 && (
                  <TableRow><TableCell colSpan={7} align="center">এই সময়ে কোনো লেনদেন নেই</TableCell></TableRow>
                )}
                {book.rows.map((r) => (
                  <TableRow key={`${r.kind}-${r.ref}-${r.date}`}>
                    <TableCell>{r.date}</TableCell>
                    <TableCell>{kindLabel(r.kind)}</TableCell>
                    <TableCell>{r.ref}</TableCell>
                    <TableCell>{methodLabel(r.method)}</TableCell>
                    <TableCell align="right">{r.in ? money(r.in) : ''}</TableCell>
                    <TableCell align="right">{r.out ? money(r.out) : ''}</TableCell>
                    <TableCell align="right">{money(r.balance)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      )}

      <AttachmentsDialog target={files} onClose={() => setFiles(null)} />
      <ExpenseDialog
        open={adding}
        expense={editing}
        categories={categories}
        api={api}
        onClose={() => { setAdding(false); setEditing(null); }}
        onCategoryCreated={(c) => setCategories((prev) => [...prev, c])}
        onSaved={(result) => {
          setAdding(false); setEditing(null); setNotice(approvalNotice(result));
          if (tab === 0) loadExpenses(); else loadBook();
        }}
      />
    </Box>
  );
};

export default ExpensesPage;
