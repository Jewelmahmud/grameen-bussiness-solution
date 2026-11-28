import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Dialog, DialogActions, DialogContent, DialogTitle, Paper, Stack,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography,
} from '@mui/material';
import { apiMessage } from '../purchasing/purchaseData';
import CreditCustomerPicker from './CreditCustomerPicker';
import { money, normalizeDueRow } from './halkhataData';

/** Customers whose money the shop is holding (paid more than they owe), and taking new advances. */
const AdvanceTab = ({ api, refreshKey = 0, onTake, onViewStatement }) => {
  const [rows, setRows] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const data = await api.listHalkhata({ view: 'advance' });
      setRows((Array.isArray(data) ? data : []).map(normalizeDueRow));
    } catch (e) {
      setRows([]);
      setError(apiMessage(e, 'অগ্রিমের তালিকা লোড করা যায়নি'));
    } finally {
      setLoaded(true);
    }
  }, [api, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  const total = Math.round(rows.reduce((s, r) => s + (r.advance || 0), 0) * 100) / 100;
  const closePicker = () => { setPicking(false); setPicked(null); };

  return (
    <Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} justifyContent="space-between" alignItems={{ sm: 'center' }} sx={{ mb: 2 }}>
        <Card variant="outlined"><CardContent>
          <Typography variant="caption" color="text.secondary">মোট অগ্রিম জমা</Typography>
          <Typography variant="h6" data-testid="total-advance">{money(total)}</Typography>
        </CardContent></Card>
        <Button variant="contained" onClick={() => setPicking(true)}>গ্রাহক থেকে অগ্রিম নিন</Button>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>গ্রাহক</TableCell><TableCell>ফোন</TableCell><TableCell align="right">অগ্রিম জমা</TableCell>
              <TableCell>শেষ জমা</TableCell><TableCell />
            </TableRow>
          </TableHead>
          <TableBody>
            {loaded && !error && rows.length === 0 && (
              <TableRow><TableCell colSpan={5} align="center">কোনো গ্রাহকের অগ্রিম জমা নেই</TableCell></TableRow>
            )}
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell>{r.name}</TableCell>
                <TableCell>{r.phone}</TableCell>
                <TableCell align="right"><strong>{money(r.advance)}</strong></TableCell>
                <TableCell>{r.lastPayment || '—'}</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                  <Button size="small" aria-label={`অগ্রিম নিন: ${r.name}`} onClick={() => onTake(r)}>অগ্রিম নিন</Button>
                  <Button size="small" aria-label={`হিসাব: ${r.name}`} onClick={() => onViewStatement(r)}>হিসাব</Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      <Dialog open={picking} onClose={closePicker} maxWidth="xs" fullWidth>
        <DialogTitle>কার কাছ থেকে অগ্রিম?</DialogTitle>
        <DialogContent dividers>
          <CreditCustomerPicker value={picked} onChange={setPicked} api={api} />
        </DialogContent>
        <DialogActions>
          <Button onClick={closePicker}>বাতিল</Button>
          <Button variant="contained" disabled={!picked} onClick={() => { const c = picked; closePicker(); onTake(c); }}>
            এগিয়ে যান
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default AdvanceTab;
