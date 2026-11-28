import React, { useEffect, useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle,
  Divider, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography,
} from '@mui/material';
import { Print as PrintIcon } from '@mui/icons-material';
import { salesApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { printHtmlDocument } from '../pos/thermalReceipt';
import { formatDate } from '../utils/format';
import { challanHtml } from './challanHtml';

const DeliveryChallanDialog = ({ open, orderUuid, api = salesApi, onClose, print = printHtmlDocument }) => {
  const [challan, setChallan] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !orderUuid) return;
    setError('');
    setChallan(null);
    api.getDeliveryChallan(orderUuid).then(setChallan).catch((e) => setError(apiMessage(e, 'ডেলিভারি চালান লোড করা যায়নি')));
  }, [open, orderUuid, api]);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>ডেলিভারি চালান (Delivery Challan)</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {challan && (
          <Box>
            <Stack alignItems="center" sx={{ mb: 2 }}>
              <Typography variant="h6" fontWeight={700}>{challan.business?.name}</Typography>
              <Typography variant="body2" color="text.secondary">{`চালান নং: ${challan.challan_number} · অর্ডার: ${challan.order_number}`}</Typography>
              <Typography variant="caption" color="text.secondary">{`তারিখ: ${formatDate(challan.challan_date)} · গুদাম: ${challan.warehouse?.name}`}</Typography>
            </Stack>
            <Divider sx={{ mb: 2 }} />
            <Box sx={{ mb: 2 }}>
              <Typography variant="body2"><strong>প্রাপক:</strong> {challan.customer?.name}</Typography>
              {challan.customer?.phone && <Typography variant="body2"><strong>ফোন:</strong> {challan.customer.phone}</Typography>}
              {challan.customer?.address && <Typography variant="body2"><strong>ঠিকানা:</strong> {challan.customer.address}</Typography>}
            </Box>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>ক্রমিক</TableCell>
                  <TableCell>পণ্যের নাম</TableCell>
                  <TableCell>SKU</TableCell>
                  <TableCell align="right">পরিমাণ</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(challan.items || []).map((it) => (
                  <TableRow key={it.sl}>
                    <TableCell>{it.sl}</TableCell>
                    <TableCell>{it.product_name}</TableCell>
                    <TableCell>{it.sku || '—'}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 600 }}>{it.quantity}</TableCell>
                  </TableRow>
                ))}
                <TableRow>
                  <TableCell colSpan={3} align="right" sx={{ fontWeight: 700 }}>মোট পরিমাণ:</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>{challan.total_quantity}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
            <Stack direction="row" justifyContent="space-between" sx={{ mt: 4 }}>
              <Typography variant="caption">প্রেরকের স্বাক্ষর: ____________</Typography>
              <Typography variant="caption">গ্রহীতার স্বাক্ষর: ____________</Typography>
            </Stack>
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>বন্ধ করুন</Button>
        <Button variant="contained" startIcon={<PrintIcon />} onClick={() => print(challanHtml(challan))} disabled={!challan}>
          প্রিন্ট করুন
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default DeliveryChallanDialog;
