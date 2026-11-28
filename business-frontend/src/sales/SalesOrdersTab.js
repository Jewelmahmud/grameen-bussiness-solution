import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Paper, Stack, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, Typography,
} from '@mui/material';
import { Add as AddIcon, LocalShipping as DeliverIcon, Print as PrintIcon } from '@mui/icons-material';
import { catalogApi, customerApi, salesApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { printReportAsPdf } from '../utils/printReport';
import SalesDocumentDialog from './SalesDocumentDialog';
import OrderDeliveryDialog from './OrderDeliveryDialog';
import { documentPrintOptions } from './salesDocData';
import { formatDate, formatMoney } from '../utils/format';
import ListExportButtons from '../components/ListExportButtons';

const money = (n) => formatMoney(n);
export const ORDER_STATES = {
  open: ['খোলা', 'warning'],
  partial: ['আংশিক ডেলিভারি', 'info'],
  delivered: ['ডেলিভারি সম্পন্ন', 'success'],
  cancelled: ['বাতিল', 'default'],
};

const COLUMNS = [
  { label: 'নম্বর', value: (r) => r.order_number },
  { label: 'তারিখ', value: (r) => r.order_date || '', text: (r) => formatDate(r.order_date) },
  { label: 'ক্রেতা', value: (r) => r.customer_name || 'সাধারণ ক্রেতা' },
  { label: 'অর্ডার পরিমাণ', value: (r) => Number(r.ordered_quantity || 0) },
  { label: 'ডেলিভারি হয়েছে', value: (r) => Number(r.delivered_quantity || 0) },
  { label: 'মোট', value: (r) => Number(r.total_amount || 0), text: (r) => formatMoney(r.total_amount) },
  { label: 'অবস্থা', value: (r) => ORDER_STATES[r.state]?.[0] || r.state || '' },
];

/** Confirmed customer orders. Each delivery makes a sale for the delivered goods. */
const SalesOrdersTab = ({
  api = salesApi, catalog = catalogApi, customers = customerApi, print = printReportAsPdf, onDelivered,
}) => {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [adding, setAdding] = useState(false);
  const [delivering, setDelivering] = useState(null);
  const [cancelling, setCancelling] = useState(null);

  const load = useCallback(async () => {
    try {
      const list = await api.listSalesOrders();
      setRows(Array.isArray(list) ? list : []);
    } catch (e) {
      setError(apiMessage(e, 'সেলস অর্ডার তালিকা লোড করা যায়নি'));
    }
  }, [api]);

  useEffect(() => { load(); }, [load]);

  const save = async (payload) => {
    const made = await api.createSalesOrder(payload);
    setAdding(false);
    setNotice(`সেলস অর্ডার ${made?.order_number || ''} সংরক্ষিত হয়েছে`);
    await load();
  };

  const cancel = async () => {
    const order = cancelling;
    setCancelling(null);
    setError('');
    try {
      await api.cancelSalesOrder(order.order_uuid);
      setNotice(`অর্ডার ${order.order_number} বাতিল করা হয়েছে`);
      await load();
    } catch (e) {
      setError(apiMessage(e, 'অর্ডার বাতিল করা যায়নি'));
    }
  };

  const printOne = async (row) => {
    setError('');
    try {
      const order = await api.getSale(row.order_uuid);
      if (!print(documentPrintOptions('সেলস অর্ডার', order))) setError('প্রিন্ট উইন্ডো খোলা যায়নি। ব্রাউজারে পপ-আপ চালু করুন।');
    } catch (e) {
      setError(apiMessage(e, 'অর্ডার প্রিন্ট করা যায়নি'));
    }
  };

  return (
    <Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} sx={{ mb: 2 }}>
        <Typography variant="body2" color="text.secondary">অর্ডারে স্টক বা টাকা বদলায় না; প্রতিটি ডেলিভারিতে দেওয়া পণ্যের বিক্রয় তৈরি হয়।</Typography>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <ListExportButtons title="সেলস অর্ডার" filename="sales-orders" columns={COLUMNS} rows={rows || []} />
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => { setNotice(''); setAdding(true); }}>নতুন সেলস অর্ডার</Button>
        </Stack>
      </Stack>
      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}
      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>নম্বর</TableCell>
              <TableCell>তারিখ</TableCell>
              <TableCell>ক্রেতা</TableCell>
              <TableCell align="right">ডেলিভারি / অর্ডার</TableCell>
              <TableCell align="right">মোট</TableCell>
              <TableCell>অবস্থা</TableCell>
              <TableCell align="right">কার্যক্রম</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows && rows.length === 0 && (
              <TableRow><TableCell colSpan={7} align="center" sx={{ py: 3 }}>কোনো সেলস অর্ডার নেই</TableCell></TableRow>
            )}
            {(rows || []).map((r) => {
              const [label, color] = ORDER_STATES[r.state] || [r.state, 'default'];
              const open = r.state === 'open' || r.state === 'partial';
              return (
                <TableRow key={r.order_uuid}>
                  <TableCell sx={{ fontWeight: 600 }}>{r.order_number}</TableCell>
                  <TableCell>{formatDate(r.order_date)}</TableCell>
                  <TableCell>{r.customer_name || 'সাধারণ ক্রেতা'}</TableCell>
                  <TableCell align="right">{r.delivered_quantity} / {r.ordered_quantity}</TableCell>
                  <TableCell align="right">{money(r.total_amount)}</TableCell>
                  <TableCell><Chip size="small" color={color} label={label} /></TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    <Button size="small" startIcon={<PrintIcon />} aria-label={`প্রিন্ট: ${r.order_number}`} onClick={() => printOne(r)}>প্রিন্ট</Button>
                    <Button size="small" variant="outlined" startIcon={<DeliverIcon />}
                      aria-label={`${open ? 'ডেলিভারি' : 'বিবরণ'}: ${r.order_number}`} onClick={() => setDelivering(r.order_uuid)}>
                      {open ? 'ডেলিভারি' : 'বিবরণ'}
                    </Button>
                    {open && (
                      <Button size="small" color="error" aria-label={`বাতিল: ${r.order_number}`} onClick={() => setCancelling(r)}>বাতিল</Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>

      <SalesDocumentDialog open={adding} title="নতুন সেলস অর্ডার" saveLabel="অর্ডার সংরক্ষণ করুন"
        onClose={() => setAdding(false)} onSave={save} api={api} catalog={catalog} customers={customers} />
      {delivering && (
        <OrderDeliveryDialog orderUuid={delivering} api={api} print={print}
          onClose={() => setDelivering(null)}
          onDelivered={(out) => { load(); if (onDelivered) onDelivered(out); }} />
      )}
      {cancelling && (
        <Dialog open onClose={() => setCancelling(null)} maxWidth="xs" fullWidth>
          <DialogTitle>অর্ডার {cancelling.order_number} বাতিল</DialogTitle>
          <DialogContent>
            <Typography variant="body2">বাকি পণ্য আর ডেলিভারি করা যাবে না। আগে করা বিক্রয় থাকবে।</Typography>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setCancelling(null)}>ফিরে যান</Button>
            <Button variant="contained" color="error" onClick={cancel}>অর্ডার বাতিল করুন</Button>
          </DialogActions>
        </Dialog>
      )}
    </Box>
  );
};

export default SalesOrdersTab;
