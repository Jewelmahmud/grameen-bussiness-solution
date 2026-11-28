import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle,
  Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography,
} from '@mui/material';
import { Add as AddIcon, Print as PrintIcon, SwapHoriz as ConvertIcon } from '@mui/icons-material';
import { catalogApi, customerApi, salesApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { printReportAsPdf } from '../utils/printReport';
import SalesDocumentDialog from './SalesDocumentDialog';
import SerialEntryDialog from '../pos/SerialEntryDialog';
import PaymentChoice, { EMPTY_PAYMENT, paymentFields } from './PaymentChoice';
import { documentPrintOptions } from './salesDocData';
import { formatDate, formatMoney } from '../utils/format';
import ListExportButtons from '../components/ListExportButtons';

const money = (n) => formatMoney(n);

const COLUMNS = [
  { label: 'নম্বর', value: (r) => r.order_number },
  { label: 'তারিখ', value: (r) => r.order_date || '', text: (r) => formatDate(r.order_date) },
  { label: 'ক্রেতা', value: (r) => r.customer_name || 'সাধারণ ক্রেতা' },
  { label: 'আইটেম', value: (r) => Number(r.item_count || 0) },
  { label: 'মোট', value: (r) => Number(r.total_amount || 0), text: (r) => formatMoney(r.total_amount) },
  { label: 'অবস্থা', value: (r) => (r.status === 'confirmed' ? 'রূপান্তরিত' : 'অপেক্ষমাণ') },
];

const QuotationsTab = ({
  api = salesApi, catalog = catalogApi, customers = customerApi, print = printReportAsPdf, onConverted,
}) => {
  const [quotations, setQuotations] = useState([]);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [converting, setConverting] = useState(null);
  const [payment, setPayment] = useState(EMPTY_PAYMENT);
  const [convertError, setConvertError] = useState('');
  const [serialLines, setSerialLines] = useState(null);
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const rows = await api.listQuotations();
      setQuotations(Array.isArray(rows) ? rows : []);
    } catch (e) {
      setError(apiMessage(e, 'কোটেশন তালিকা লোড করা যায়নি'));
    }
  }, [api]);

  useEffect(() => { load(); }, [load]);

  const save = async (payload) => {
    await api.createQuotation(payload);
    setOpen(false);
    await load();
  };

  const startConvert = (q) => { setConverting(q); setPayment(EMPTY_PAYMENT); setConvertError(''); };

  const convert = async (serials) => {
    setSerialLines(null);
    setSaving(true);
    setConvertError('');
    try {
      await api.convertQuotation(converting.order_uuid, { ...paymentFields(payment), ...(serials ? { serials } : {}) });
      setConverting(null);
      await load();
      if (onConverted) onConverted();
    } catch (e) {
      setConvertError(apiMessage(e, 'কোটেশন রূপান্তর করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  /** A serial-tracked product needs its serial or IMEI numbers before it can be sold. */
  const startConversion = async () => {
    let needing = [];
    try {
      const order = api.getSale ? await api.getSale(converting.order_uuid) : null;
      const byProduct = new Map();
      (order?.items || []).filter((i) => i.requires_serial).forEach((i) => {
        const line = byProduct.get(i.product_uuid) || { productId: i.product_uuid, name: i.product_name, quantity: 0 };
        byProduct.set(i.product_uuid, { ...line, quantity: line.quantity + Number(i.quantity) });
      });
      needing = [...byProduct.values()];
    } catch (e) {
      setConvertError(apiMessage(e, 'কোটেশনের পণ্য লোড করা যায়নি'));
      return;
    }
    if (needing.length) setSerialLines(needing);
    else convert();
  };

  const toOrder = async (q) => {
    setError('');
    setNotice('');
    try {
      const order = await api.quotationToOrder(q.order_uuid);
      setNotice(`সেলস অর্ডার ${order?.order_number || ''} তৈরি হয়েছে`);
      await load();
    } catch (e) {
      setError(apiMessage(e, 'অর্ডার তৈরি করা যায়নি'));
    }
  };

  const printOne = async (q) => {
    setError('');
    try {
      const order = await api.getSale(q.order_uuid);
      if (!print(documentPrintOptions('কোটেশন', order))) setError('প্রিন্ট উইন্ডো খোলা যায়নি। ব্রাউজারে পপ-আপ চালু করুন।');
    } catch (e) {
      setError(apiMessage(e, 'কোটেশন প্রিন্ট করা যায়নি'));
    }
  };

  return (
    <Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} sx={{ mb: 2 }}>
        <Typography variant="body2" color="text.secondary">
          কোটেশন স্টক কমায় না; বিক্রয়ে রূপান্তর করলে স্টক ও হিসাব আপডেট হবে।
        </Typography>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <ListExportButtons title="কোটেশন" filename="quotations" columns={COLUMNS} rows={quotations} />
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setOpen(true)}>
          নতুন কোটেশন
        </Button>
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
              <TableCell align="right">আইটেম</TableCell>
              <TableCell align="right">মোট</TableCell>
              <TableCell>অবস্থা</TableCell>
              <TableCell align="right">কার্যক্রম</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {quotations.length === 0 ? (
              <TableRow><TableCell colSpan={7} align="center" sx={{ py: 3 }}>কোনো কোটেশন নেই</TableCell></TableRow>
            ) : quotations.map((q) => (
              <TableRow key={q.order_uuid}>
                <TableCell sx={{ fontWeight: 600 }}>{q.order_number}</TableCell>
                <TableCell>{formatDate(q.order_date)}</TableCell>
                <TableCell>{q.customer_name || 'সাধারণ ক্রেতা'}</TableCell>
                <TableCell align="right">{q.item_count}</TableCell>
                <TableCell align="right">{money(q.total_amount)}</TableCell>
                <TableCell>
                  <Chip
                    size="small"
                    color={q.status === 'confirmed' ? 'success' : 'warning'}
                    label={q.status === 'confirmed' ? 'রূপান্তরিত' : 'অপেক্ষমাণ'}
                  />
                </TableCell>
                <TableCell align="right">
                  <Button size="small" startIcon={<PrintIcon />} aria-label={`প্রিন্ট: ${q.order_number}`} onClick={() => printOne(q)}>
                    প্রিন্ট
                  </Button>
                  {q.status === 'pending' && (
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<ConvertIcon />}
                      aria-label={`বিক্রয়ে রূপান্তর: ${q.order_number}`}
                      onClick={() => startConvert(q)}
                    >
                      বিক্রয়ে রূপান্তর
                    </Button>
                  )}
                  {q.status === 'pending' && (
                    <Button size="small" aria-label={`অর্ডারে রূপান্তর: ${q.order_number}`} onClick={() => toOrder(q)}>
                      অর্ডারে রূপান্তর
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      <SalesDocumentDialog open={open} title="নতুন কোটেশন তৈরি করুন" saveLabel="কোটেশন সংরক্ষণ করুন"
        onClose={() => setOpen(false)} onSave={save} api={api} catalog={catalog} customers={customers} />

      {converting && (
        <Dialog open onClose={() => setConverting(null)} maxWidth="sm" fullWidth>
          <DialogTitle>বিক্রয়ে রূপান্তর: {converting.order_number} ({money(converting.total_amount)})</DialogTitle>
          <DialogContent dividers>
            {convertError && <Alert severity="error" sx={{ mb: 2 }}>{convertError}</Alert>}
            <PaymentChoice value={payment} onChange={setPayment} />
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setConverting(null)}>ফিরে যান</Button>
            <Button variant="contained" onClick={startConversion} disabled={saving}>বিক্রয় সম্পন্ন করুন</Button>
          </DialogActions>
        </Dialog>
      )}
      {converting && serialLines && (
        <SerialEntryDialog open lines={serialLines} onCancel={() => setSerialLines(null)} onConfirm={({ serials }) => convert(serials)} />
      )}
    </Box>
  );
};

export default QuotationsTab;
