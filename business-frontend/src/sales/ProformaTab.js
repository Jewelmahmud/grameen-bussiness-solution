import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography,
} from '@mui/material';
import { Add as AddIcon, Print as PrintIcon } from '@mui/icons-material';
import { catalogApi, customerApi, salesApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { printReportAsPdf } from '../utils/printReport';
import SalesDocumentDialog from './SalesDocumentDialog';
import { documentPrintOptions } from './salesDocData';
import { formatDate, formatMoney } from '../utils/format';
import ListExportButtons from '../components/ListExportButtons';

const money = (n) => formatMoney(n);

const COLUMNS = [
  { label: 'নম্বর', value: (r) => r.order_number },
  { label: 'তারিখ', value: (r) => r.order_date || '', text: (r) => formatDate(r.order_date) },
  { label: 'ক্রেতা', value: (r) => r.customer_name || 'সাধারণ ক্রেতা' },
  { label: 'বিক্রয়কর্মী', value: (r) => r.salesperson_name || '' },
  { label: 'আইটেম', value: (r) => Number(r.item_count || 0) },
  { label: 'মোট', value: (r) => Number(r.total_amount || 0), text: (r) => formatMoney(r.total_amount) },
];

/** Proforma invoices: a priced offer. It moves no stock, money or dues. */
const ProformaTab = ({ api = salesApi, catalog = catalogApi, customers = customerApi, print = printReportAsPdf }) => {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const list = await api.listProformas({ limit: 200 });
      setRows(Array.isArray(list) ? list : []);
    } catch (e) {
      setError(apiMessage(e, 'প্রোফর্মা তালিকা লোড করা যায়নি'));
    }
  }, [api]);

  useEffect(() => { load(); }, [load]);

  const save = async (payload) => {
    const made = await api.createProforma(payload);
    setOpen(false);
    setNotice(`প্রোফর্মা ${made?.order_number || ''} সংরক্ষিত হয়েছে`);
    await load();
  };

  const printOne = async (row) => {
    setError('');
    try {
      const order = await api.getSale(row.order_uuid);
      if (!print(documentPrintOptions('প্রোফর্মা ইনভয়েস', order))) setError('প্রিন্ট উইন্ডো খোলা যায়নি। ব্রাউজারে পপ-আপ চালু করুন।');
    } catch (e) {
      setError(apiMessage(e, 'প্রোফর্মা প্রিন্ট করা যায়নি'));
    }
  };

  return (
    <Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} sx={{ mb: 2 }}>
        <Typography variant="body2" color="text.secondary">প্রোফর্মা শুধু দামের প্রস্তাব: স্টক, টাকা বা বাকি বদলায় না।</Typography>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <ListExportButtons title="প্রোফর্মা ইনভয়েস" filename="proformas" columns={COLUMNS} rows={rows || []} />
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => { setNotice(''); setOpen(true); }}>নতুন প্রোফর্মা</Button>
        </Stack>
      </Stack>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}
      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>নম্বর</TableCell>
              <TableCell>তারিখ</TableCell>
              <TableCell>ক্রেতা</TableCell>
              <TableCell>বিক্রয়কর্মী</TableCell>
              <TableCell align="right">আইটেম</TableCell>
              <TableCell align="right">মোট</TableCell>
              <TableCell align="right">কার্যক্রম</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows && rows.length === 0 && (
              <TableRow><TableCell colSpan={7} align="center" sx={{ py: 3 }}>কোনো প্রোফর্মা নেই</TableCell></TableRow>
            )}
            {(rows || []).map((r) => (
              <TableRow key={r.order_uuid}>
                <TableCell sx={{ fontWeight: 600 }}>{r.order_number}</TableCell>
                <TableCell>{formatDate(r.order_date)}</TableCell>
                <TableCell>{r.customer_name || 'সাধারণ ক্রেতা'}</TableCell>
                <TableCell>{r.salesperson_name || '—'}</TableCell>
                <TableCell align="right">{r.item_count}</TableCell>
                <TableCell align="right">{money(r.total_amount)}</TableCell>
                <TableCell align="right">
                  <Button size="small" startIcon={<PrintIcon />} aria-label={`প্রিন্ট: ${r.order_number}`} onClick={() => printOne(r)}>প্রিন্ট</Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <SalesDocumentDialog open={open} title="নতুন প্রোফর্মা ইনভয়েস" saveLabel="প্রোফর্মা সংরক্ষণ করুন"
        onClose={() => setOpen(false)} onSave={save} api={api} catalog={catalog} customers={customers} />
    </Box>
  );
};

export default ProformaTab;
