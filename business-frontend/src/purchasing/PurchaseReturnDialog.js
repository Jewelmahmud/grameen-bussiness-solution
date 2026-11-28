import React, { useEffect, useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Table, TableBody, TableCell,
  TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { purchasingApi } from '../services/ErpApiService';
import { apiMessage, buildReturnPayload } from './purchaseData';

/** Return goods to the supplier: stock goes down by what is sent back, never more than is still here. */
const PurchaseReturnDialog = ({ open, po, onClose, onReturned, api = purchasingApi }) => {
  const [lines, setLines] = useState([]);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !po) return;
    setError(''); setReason('');
    setLines(po.items.map((i) => ({ ...i, returnNow: 0 })));
  }, [open, po]);

  const setReturnNow = (index, value) => setLines((all) => all.map((l, i) => (
    i === index ? { ...l, returnNow: Math.min(l.returnable, Math.max(0, Number(value) || 0)) } : l
  )));

  const submit = async () => {
    setSaving(true);
    setError('');
    try {
      await api.createPurchaseReturn(buildReturnPayload({ poId: po.id, reason, lines }));
      onReturned();
    } catch (e) {
      setError(apiMessage(e, 'ফেরত দেওয়া যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  const hasQuantity = lines.some((l) => l.returnNow > 0);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>সরবরাহকারীকে ফেরত{po ? ` - ${po.number}` : ''}</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          যা ফেরত পাঠাচ্ছেন তার পরিমাণ লিখুন। ফেরত দিলে স্টক কমবে, দাম ক্রয় আদেশের দামে হবে।
        </Typography>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>পণ্য</TableCell>
              <TableCell align="right">গৃহীত</TableCell>
              <TableCell align="right">আগে ফেরত</TableCell>
              <TableCell align="right">ফেরত দেওয়া যাবে</TableCell>
              <TableCell align="right">এখন ফেরত</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {lines.map((line, i) => (
              <TableRow key={`${line.productId}-${line.variantId || ''}`} aria-label={line.name}>
                <TableCell>{line.name}</TableCell>
                <TableCell align="right">{line.received}</TableCell>
                <TableCell align="right">{line.returned}</TableCell>
                <TableCell align="right">{line.returnable}</TableCell>
                <TableCell align="right">
                  <TextField
                    type="number" size="small" value={line.returnNow} sx={{ width: 100 }}
                    disabled={line.returnable === 0}
                    inputProps={{ min: 0, max: line.returnable, 'aria-label': 'এখন ফেরত' }}
                    onChange={(e) => setReturnNow(i, e.target.value)}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <Box sx={{ mt: 2 }}>
          <TextField fullWidth label="কারণ" value={reason} onChange={(e) => setReason(e.target.value)} />
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>বাতিল</Button>
        <Button variant="contained" onClick={submit} disabled={!hasQuantity || saving}>ফেরত দিন</Button>
      </DialogActions>
    </Dialog>
  );
};

export default PurchaseReturnDialog;
