import React, { useEffect, useState } from 'react';
import {
  Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  List, ListItemButton, ListItemText, MenuItem, Select, Table, TableBody, TableCell, TableHead, TableRow,
  TextField, Typography,
} from '@mui/material';
import { returnsApi } from '../services/ErpApiService';
import { buildReturnPayload } from './returnsData';

const CONDITIONS = [
  { value: 'good', label: 'ভালো (স্টকে ফিরবে)' },
  { value: 'opened', label: 'খোলা (স্টকে ফিরবে)' },
  { value: 'damaged', label: 'নষ্ট (স্টকে ফিরবে না)' },
];

/** Create a return: pick a recent sale, choose quantities (up to what was sold) and a reason. */
const NewReturnDialog = ({ open, onClose, onCreated, api = returnsApi }) => {
  const [sales, setSales] = useState(null);
  const [sale, setSale] = useState(null);
  const [lines, setLines] = useState([]);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSale(null); setLines([]); setReason(''); setError('');
    api.listSales({ limit: 30 }).then(setSales).catch(() => setError('বিক্রয় লোড করা যায়নি'));
  }, [open, api]);

  const chooseSale = async (orderUuid) => {
    setError('');
    try {
      const detail = await api.getSale(orderUuid);
      setSale(detail);
      setLines((detail.items || []).map((item) => ({
        productId: item.product_uuid, name: item.product_name || item.name || '', sold: Number(item.quantity), quantity: 0, condition: 'good',
      })));
    } catch (e) {
      setError('বিক্রয়ের বিস্তারিত লোড করা যায়নি');
    }
  };

  const setLine = (index, patch) => setLines((all) => all.map((l, i) => (i === index ? { ...l, ...patch } : l)));

  const submit = async () => {
    setSaving(true);
    setError('');
    try {
      await api.createReturn(buildReturnPayload({ orderUuid: sale.order_uuid, reason, lines }));
      onCreated();
    } catch (e) {
      setError((e && e.response && e.response.data && e.response.data.message) || 'ফেরত তৈরি করা যায়নি');
    } finally {
      setSaving(false);
    }
  };

  const hasQuantity = lines.some((l) => l.quantity > 0);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>নতুন ফেরত</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {!sale && (
          <>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>কোন বিক্রয়ের ফেরত?</Typography>
            {sales === null ? <CircularProgress size={24} /> : (
              <List dense>
                {sales.length === 0 && <Typography color="text.secondary">কোনো বিক্রয় পাওয়া যায়নি</Typography>}
                {sales.map((s) => (
                  <ListItemButton key={s.order_uuid} onClick={() => chooseSale(s.order_uuid)}>
                    <ListItemText primary={s.order_number} secondary={`৳${Number(s.total_amount)} · ${String(s.created_at || '').slice(0, 10)}`} />
                  </ListItemButton>
                ))}
              </List>
            )}
          </>
        )}
        {sale && (
          <>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>বিক্রয় {sale.order_number}</Typography>
            <Table size="small">
              <TableHead>
                <TableRow><TableCell>পণ্য</TableCell><TableCell>বিক্রি</TableCell><TableCell>ফেরত</TableCell><TableCell>অবস্থা</TableCell></TableRow>
              </TableHead>
              <TableBody>
                {lines.map((line, i) => (
                  <TableRow key={line.productId} aria-label={line.name}>
                    <TableCell>{line.name}</TableCell>
                    <TableCell>{line.sold}</TableCell>
                    <TableCell>
                      <TextField
                        type="number" size="small" value={line.quantity} sx={{ width: 90 }}
                        inputProps={{ min: 0, max: line.sold, 'aria-label': 'ফেরতের পরিমাণ' }}
                        onChange={(e) => setLine(i, { quantity: Math.min(line.sold, Math.max(0, Number(e.target.value) || 0)) })}
                      />
                    </TableCell>
                    <TableCell>
                      <Select size="small" value={line.condition} onChange={(e) => setLine(i, { condition: e.target.value })}>
                        {CONDITIONS.map((c) => <MenuItem key={c.value} value={c.value}>{c.label}</MenuItem>)}
                      </Select>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Box sx={{ mt: 2 }}>
              <TextField fullWidth label="কারণ" value={reason} onChange={(e) => setReason(e.target.value)} />
            </Box>
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>বাতিল</Button>
        <Button variant="contained" onClick={submit} disabled={!sale || !hasQuantity || saving}>ফেরত তৈরি করুন</Button>
      </DialogActions>
    </Dialog>
  );
};

export default NewReturnDialog;
