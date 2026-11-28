import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Table, TableBody, TableCell, TableHead,
  TableRow, TextField, Typography,
} from '@mui/material';
import { Print as PrintIcon } from '@mui/icons-material';
import { salesApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { printReportAsPdf } from '../utils/printReport';
import SerialEntryDialog from '../pos/SerialEntryDialog';
import PaymentChoice, { EMPTY_PAYMENT, paymentFields } from './PaymentChoice';
import { challanPrintOptions } from './salesDocData';
import { formatMoney } from '../utils/format';

const money = (n) => formatMoney(n);
const FIELDS = [['driver_name', 'চালকের নাম'], ['vehicle_number', 'গাড়ি নম্বর'], ['delivery_address', 'ডেলিভারির ঠিকানা']];

/** Delivers part or all of a sales order. The server makes the sale and the challan. */
const OrderDeliveryDialog = ({ orderUuid, onClose, onDelivered, api = salesApi, print = printReportAsPdf }) => {
  const [data, setData] = useState(null);
  const [quantities, setQuantities] = useState({});
  const [details, setDetails] = useState({});
  const [payment, setPayment] = useState(EMPTY_PAYMENT);
  const [serialLines, setSerialLines] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api.getSalesOrder(orderUuid));
    } catch (e) {
      setError(apiMessage(e, 'অর্ডারের তথ্য লোড করা যায়নি'));
    }
  }, [api, orderUuid]);

  useEffect(() => { load(); }, [load]);

  const chosen = (data?.items || []).filter((i) => Number(quantities[i.product_uuid]) > 0);

  const deliver = async (serials = {}) => {
    setSerialLines(null);
    setSaving(true); setError(''); setNotice('');
    try {
      const extra = Object.fromEntries(Object.entries(details).filter(([, v]) => String(v).trim()));
      const out = await api.deliverSalesOrder(orderUuid, {
        items: chosen.map((i) => ({
          product_uuid: i.product_uuid,
          quantity: Number(quantities[i.product_uuid]),
          ...(serials[i.product_uuid] ? { serials: serials[i.product_uuid] } : {}),
        })),
        ...paymentFields(payment),
        ...extra,
      });
      setNotice(`বিক্রয় ${out.sale?.order_number || ''} (${money(out.sale?.total_amount)}) ও চালান ${out.challan?.challan_number || ''} তৈরি হয়েছে`);
      setQuantities({}); setDetails({});
      await load();
      if (onDelivered) onDelivered(out);
    } catch (e) {
      setError(apiMessage(e, 'ডেলিভারি করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  const start = () => {
    const needing = chosen.filter((i) => i.requires_serial)
      .map((i) => ({ productId: i.product_uuid, name: i.product_name, quantity: Number(quantities[i.product_uuid]) }));
    if (needing.length) setSerialLines(needing);
    else deliver();
  };

  const open = data && (data.order.state === 'open' || data.order.state === 'partial');

  return (
    <>
      <Dialog open onClose={onClose} maxWidth="md" fullWidth>
        <DialogTitle>
          সেলস অর্ডার {data?.order?.order_number || ''}
          {data?.order?.customer_name ? ` · ${data.order.customer_name}` : ''}
        </DialogTitle>
        <DialogContent dividers>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          {notice && <Alert severity="success" sx={{ mb: 2 }}>{notice}</Alert>}
          {data && (
            <>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>পণ্য</TableCell>
                    <TableCell align="right">অর্ডার</TableCell>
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
                        {open && i.remaining_quantity > 0 && (
                          <TextField type="number" size="small" sx={{ width: 110 }} value={quantities[i.product_uuid] || ''}
                            inputProps={{ min: 0, max: i.remaining_quantity, step: 'any', 'aria-label': `এবার দেবেন: ${i.product_name}` }}
                            onChange={(e) => setQuantities((q) => ({ ...q, [i.product_uuid]: e.target.value }))} />
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              {open && (
                <Stack spacing={2} sx={{ mt: 2 }}>
                  <PaymentChoice value={payment} onChange={setPayment} />
                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                    {FIELDS.map(([key, label]) => (
                      <TextField key={key} fullWidth size="small" label={label} value={details[key] || ''}
                        onChange={(e) => setDetails((d) => ({ ...d, [key]: e.target.value }))} />
                    ))}
                  </Stack>
                  <Button variant="contained" onClick={start} disabled={saving || chosen.length === 0} sx={{ alignSelf: 'flex-end' }}>
                    ডেলিভারি দিন ও বিক্রয় করুন
                  </Button>
                </Stack>
              )}

              <Typography variant="subtitle2" sx={{ mt: 3, mb: 1 }}>আগের ডেলিভারি</Typography>
              {data.deliveries.length === 0 && <Typography variant="body2" color="text.secondary">এখনো কিছু ডেলিভারি হয়নি</Typography>}
              <Table size="small">
                <TableBody>
                  {data.deliveries.map((c) => (
                    <TableRow key={c.challan_uuid}>
                      <TableCell sx={{ fontWeight: 600 }}>{c.challan_number}</TableCell>
                      <TableCell>{c.delivery_date}</TableCell>
                      <TableCell>{(c.items || []).map((i) => `${i.product_name} × ${Number(i.quantity)}`).join(', ')}</TableCell>
                      <TableCell>{c.sale_number ? `${c.sale_number} · ${money(c.sale_total)}` : ''}</TableCell>
                      <TableCell align="right">
                        <Button size="small" startIcon={<PrintIcon />} aria-label={`চালান প্রিন্ট: ${c.challan_number}`}
                          onClick={() => print(challanPrintOptions(data.order, c))}>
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
          <Button onClick={onClose}>বন্ধ করুন</Button>
        </DialogActions>
      </Dialog>
      {serialLines && (
        <SerialEntryDialog open lines={serialLines} onCancel={() => setSerialLines(null)} onConfirm={({ serials }) => deliver(serials)} />
      )}
    </>
  );
};

export default OrderDeliveryDialog;
