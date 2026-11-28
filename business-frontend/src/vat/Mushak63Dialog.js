import React, { useEffect, useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle,
  Divider, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography,
} from '@mui/material';
import { Print as PrintIcon } from '@mui/icons-material';
import { reportApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { formatMoney } from '../utils/format';

const money = (n) => formatMoney(n);

const Mushak63Dialog = ({ open, orderUuid, api = reportApi, onClose }) => {
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !orderUuid) return;
    setError('');
    setDoc(null);
    api.getMushak63(orderUuid).then(setDoc).catch((e) => setError(apiMessage(e, 'মূসক-৬.৩ লোড করা যায়নি')));
  }, [open, orderUuid, api]);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>মূসক-৬.৩ · কর চালানপত্র (Tax Invoice)</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {doc && (
          <Box>
            <Stack alignItems="center" sx={{ mb: 2 }}>
              <Typography variant="subtitle2">গণপ্রজাতন্ত্রী বাংলাদেশ সরকার · জাতীয় রাজস্ব বোর্ড</Typography>
              <Typography variant="h6" fontWeight={700}>{doc.form_title_bn}</Typography>
              <Typography variant="body2" color="text.secondary">{`চালান নং: ${doc.invoice_number} · তারিখ: ${doc.issue_date}`}</Typography>
            </Stack>
            <Divider sx={{ mb: 2 }} />
            <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={2} sx={{ mb: 2 }}>
              <Box>
                <Typography variant="subtitle2" fontWeight={700}>বিক্রেতা:</Typography>
                <Typography variant="body2">{doc.seller?.name}</Typography>
                {doc.seller?.bin_number && <Typography variant="body2">BIN / TIN: {doc.seller.bin_number}</Typography>}
                {doc.seller?.address && <Typography variant="body2">{doc.seller.address}</Typography>}
              </Box>
              <Box>
                <Typography variant="subtitle2" fontWeight={700}>ক্রেতা:</Typography>
                <Typography variant="body2">{doc.buyer?.name}</Typography>
                {doc.buyer?.phone && <Typography variant="body2">ফোন: {doc.buyer.phone}</Typography>}
                {doc.buyer?.address && <Typography variant="body2">{doc.buyer.address}</Typography>}
              </Box>
            </Stack>

            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>ক্রমিক</TableCell>
                  <TableCell>পণ্য/সেবার বিবরণ</TableCell>
                  <TableCell align="right">পরিমাণ</TableCell>
                  <TableCell align="right">একক মূল্য</TableCell>
                  <TableCell align="right">মোট মূল্য (ভ্যাট ব্যতীত)</TableCell>
                  <TableCell align="right">মূসক হার</TableCell>
                  <TableCell align="right">মূসক পরিমাণ</TableCell>
                  <TableCell align="right">সর্বমোট মূল্য</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(doc.items || []).map((item) => (
                  <TableRow key={item.sl}>
                    <TableCell>{item.sl}</TableCell>
                    <TableCell>{item.product_name}</TableCell>
                    <TableCell align="right">{item.quantity}</TableCell>
                    <TableCell align="right">{money(item.unit_price)}</TableCell>
                    <TableCell align="right">{money(item.taxable_value)}</TableCell>
                    <TableCell align="right">{`${item.vat_rate}%`}</TableCell>
                    <TableCell align="right">{money(item.vat_amount)}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 600 }}>{money(item.total_with_vat)}</TableCell>
                  </TableRow>
                ))}
                <TableRow>
                  <TableCell colSpan={6} align="right" sx={{ fontWeight: 700 }}>মোট মূসক ও সর্বমোট:</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>{money(doc.totals?.vat_amount)}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>{money(doc.totals?.grand_total)}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>বন্ধ করুন</Button>
        <Button variant="contained" startIcon={<PrintIcon />} onClick={() => window.print()} disabled={!doc}>
          প্রিন্ট করুন
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default Mushak63Dialog;
