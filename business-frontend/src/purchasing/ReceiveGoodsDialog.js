import React, { useEffect, useState } from 'react';
import {
  Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Table, TableBody, TableCell,
  TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { purchasingApi } from '../services/ErpApiService';
import { apiMessage, buildReceivePayload } from './purchaseData';

const NO_DETAILS = { challan: '', receivedDate: '', note: '' };

/**
 * Receive goods against a purchase order: stock goes up by the good quantity, rejected goods are only
 * recorded, and together they never pass what is still to come. The server writes a goods received note.
 */
const ReceiveGoodsDialog = ({ open, po, onClose, onReceived, api = purchasingApi }) => {
  const [lines, setLines] = useState([]);
  const [details, setDetails] = useState(NO_DETAILS);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !po) return;
    setError('');
    setDetails(NO_DETAILS);
    setLines(po.items.map((i) => ({ ...i, receiveNow: 0, rejectNow: 0, rejectReason: '' })));
  }, [open, po]);

  const patchLine = (index, patch) => setLines((all) => all.map((l, i) => (i === index ? { ...l, ...patch(l) } : l)));
  const upTo = (value, max) => Math.min(max, Math.max(0, Number(value) || 0));
  const setReceiveNow = (index, value) => patchLine(index, (l) => {
    const receiveNow = upTo(value, l.remaining);
    return { receiveNow, rejectNow: Math.min(l.rejectNow, l.remaining - receiveNow) };
  });
  const setRejectNow = (index, value) => patchLine(index, (l) => ({ rejectNow: upTo(value, l.remaining - l.receiveNow) }));
  const setDetail = (key) => (e) => setDetails((d) => ({ ...d, [key]: e.target.value }));

  const submit = async () => {
    setSaving(true);
    setError('');
    try {
      onReceived(await api.receiveGoods(po.id, buildReceivePayload(lines, details)));
    } catch (e) {
      setError(apiMessage(e, 'পণ্য গ্রহণ করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  const hasQuantity = lines.some((l) => l.receiveNow > 0 || l.rejectNow > 0);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>পণ্য গ্রহণ{po ? ` - ${po.number}` : ''}</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          যা ভালো অবস্থায় এসেছে তা “এখন গ্রহণ”-এ লিখুন, স্টক বাড়বে। ফেরত দেওয়া বা নষ্ট পণ্য “বাতিল”-এ লিখুন, তা স্টকে যাবে না।
        </Typography>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>পণ্য</TableCell>
              <TableCell align="right">অর্ডার</TableCell>
              <TableCell align="right">আগে গৃহীত</TableCell>
              <TableCell align="right">বাকি</TableCell>
              <TableCell align="right">এখন গ্রহণ</TableCell>
              <TableCell align="right">বাতিল</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {lines.map((line, i) => (
              <TableRow key={`${line.productId}-${line.variantId || ''}`} aria-label={line.name}>
                <TableCell>
                  {line.name}
                  {line.rejectNow > 0 && (
                    <TextField size="small" fullWidth placeholder="বাতিলের কারণ" value={line.rejectReason} sx={{ mt: 1 }}
                      inputProps={{ 'aria-label': `বাতিলের কারণ: ${line.name}`, maxLength: 500 }}
                      onChange={(e) => { const reason = e.target.value; patchLine(i, () => ({ rejectReason: reason })); }} />
                  )}
                </TableCell>
                <TableCell align="right">{line.ordered}</TableCell>
                <TableCell align="right">{line.received}</TableCell>
                <TableCell align="right">{line.remaining}</TableCell>
                <TableCell align="right">
                  <TextField
                    type="number" size="small" value={line.receiveNow} sx={{ width: 100 }}
                    disabled={line.remaining === 0}
                    inputProps={{ min: 0, max: line.remaining, 'aria-label': 'এখন গ্রহণ' }}
                    onChange={(e) => setReceiveNow(i, e.target.value)}
                  />
                </TableCell>
                <TableCell align="right">
                  <TextField
                    type="number" size="small" value={line.rejectNow} sx={{ width: 90 }}
                    disabled={line.remaining === 0}
                    inputProps={{ min: 0, max: line.remaining - line.receiveNow, 'aria-label': 'বাতিল পরিমাণ' }}
                    onChange={(e) => setRejectNow(i, e.target.value)}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mt: 2 }}>
          <TextField fullWidth size="small" label="সরবরাহকারীর চালান নম্বর" value={details.challan} onChange={setDetail('challan')}
            inputProps={{ maxLength: 100 }} />
          <TextField fullWidth size="small" type="date" label="গ্রহণের তারিখ" value={details.receivedDate} onChange={setDetail('receivedDate')}
            InputLabelProps={{ shrink: true }} helperText="ফাঁকা রাখলে আজ" />
        </Stack>
        <TextField fullWidth size="small" label="নোট (ঐচ্ছিক)" value={details.note} onChange={setDetail('note')} sx={{ mt: 2 }} />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>বাতিল</Button>
        <Button variant="contained" onClick={submit} disabled={!hasQuantity || saving}>পণ্য গ্রহণ করুন</Button>
      </DialogActions>
    </Dialog>
  );
};

export default ReceiveGoodsDialog;
