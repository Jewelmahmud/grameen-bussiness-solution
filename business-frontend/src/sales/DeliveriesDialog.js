import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Table, TableBody, TableCell, TableHead,
  TableRow, TextField, Typography,
} from '@mui/material';
import { Print as PrintIcon } from '@mui/icons-material';
import { salesApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { printReportAsPdf } from '../utils/printReport';
import { challanPrintOptions } from './salesDocData';

const FIELDS = [['driver_name', 'চালকের নাম'], ['vehicle_number', 'গাড়ি নম্বর'], ['delivery_address', 'ডেলিভারির ঠিকানা']];

/** Challans of one sale: what is left to deliver, past challans, a new challan, printing. */
const DeliveriesDialog = ({ open, orderUuid, onClose, onFullChallan, api = salesApi, print = printReportAsPdf }) => {
  const [data, setData] = useState(null);
  const [quantities, setQuantities] = useState({});
  const [details, setDetails] = useState({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api.listDeliveries(orderUuid));
    } catch (e) {
      setError(apiMessage(e, 'ডেলিভারির তথ্য লোড করা যায়নি'));
    }
  }, [api, orderUuid]);

  useEffect(() => {
    if (!open || !orderUuid) return;
    setData(null); setQuantities({}); setDetails({}); setError(''); setNotice('');
    load();
  }, [open, orderUuid, load]);

  const items = Object.entries(quantities)
    .filter(([, q]) => Number(q) > 0)
    .map(([productUuid, q]) => ({ product_uuid: productUuid, quantity: Number(q) }));

  const save = async () => {
    setSaving(true); setError(''); setNotice('');
    try {
      const extra = Object.fromEntries(Object.entries(details).filter(([, v]) => String(v).trim()));
      const made = await api.createPartialDelivery(orderUuid, { items, ...extra });
      setNotice(`চালান ${made?.challan_number || ''} তৈরি হয়েছে`);
      setQuantities({}); setDetails({});
      await load();
    } catch (e) {
      setError(apiMessage(e, 'চালান তৈরি করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  const printChallan = (challan) => {
    if (!print(challanPrintOptions(data.order, challan))) setError('প্রিন্ট উইন্ডো খোলা যায়নি। ব্রাউজারে পপ-আপ চালু করুন।');
  };

  const anyLeft = (data?.items || []).some((i) => i.remaining_quantity > 0);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>চালান ও আংশিক ডেলিভারি {data?.order?.order_number || ''}</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {notice && <Alert severity="success" sx={{ mb: 2 }}>{notice}</Alert>}
        {data && (
          <>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>পণ্য</TableCell>
                  <TableCell align="right">বিক্রি</TableCell>
                  <TableCell align="right">দেওয়া হয়েছে</TableCell>
                  <TableCell align="right">বাকি</TableCell>
                  <TableCell align="right">এবার</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {data.items.map((i) => (
                  <TableRow key={i.product_uuid}>
                    <TableCell>{i.product_name}</TableCell>
                    <TableCell align="right">{i.ordered_quantity}</TableCell>
                    <TableCell align="right">{i.delivered_quantity}</TableCell>
                    <TableCell align="right">{i.remaining_quantity}</TableCell>
                    <TableCell align="right">
                      {i.remaining_quantity > 0 && (
                        <TextField type="number" size="small" sx={{ width: 110 }} value={quantities[i.product_uuid] || ''}
                          inputProps={{ min: 0, max: i.remaining_quantity, step: 'any', 'aria-label': `এবার দেবেন: ${i.product_name}` }}
                          onChange={(e) => setQuantities((q) => ({ ...q, [i.product_uuid]: e.target.value }))} />
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {anyLeft ? (
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mt: 2 }}>
                {FIELDS.map(([key, label]) => (
                  <TextField key={key} fullWidth size="small" label={label} value={details[key] || ''}
                    onChange={(e) => setDetails((d) => ({ ...d, [key]: e.target.value }))} />
                ))}
                <Button variant="contained" onClick={save} disabled={saving || items.length === 0} sx={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
                  চালান তৈরি করুন
                </Button>
              </Stack>
            ) : <Alert severity="info" sx={{ mt: 2 }}>সব পণ্যের চালান করা হয়ে গেছে</Alert>}

            <Typography variant="subtitle2" sx={{ mt: 3, mb: 1 }}>আগের চালান</Typography>
            {data.challans.length === 0 && <Typography variant="body2" color="text.secondary">এখনো কোনো চালান নেই</Typography>}
            <Table size="small">
              <TableBody>
                {data.challans.map((c) => (
                  <TableRow key={c.challan_uuid}>
                    <TableCell sx={{ fontWeight: 600 }}>{c.challan_number}</TableCell>
                    <TableCell>{c.delivery_date}</TableCell>
                    <TableCell>{(c.items || []).map((i) => `${i.product_name} × ${Number(i.quantity)}`).join(', ')}</TableCell>
                    <TableCell align="right">
                      <Button size="small" startIcon={<PrintIcon />} aria-label={`চালান প্রিন্ট: ${c.challan_number}`} onClick={() => printChallan(c)}>
                        প্রিন্ট
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        )}
      </DialogContent>
      <DialogActions>
        {onFullChallan && <Button onClick={() => onFullChallan(orderUuid)}>পুরো বিক্রয়ের চালান</Button>}
        <Button onClick={onClose}>বন্ধ করুন</Button>
      </DialogActions>
    </Dialog>
  );
};

export default DeliveriesDialog;
