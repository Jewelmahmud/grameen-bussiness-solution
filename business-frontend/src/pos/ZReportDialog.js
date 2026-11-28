import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle,
  Divider, Paper, Stack, Table, TableBody, TableCell, TableRow, TextField, Typography,
} from '@mui/material';
import { Print as PrintIcon } from '@mui/icons-material';
import { posApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { formatMoney } from '../utils/format';

const money = (n) => formatMoney(n);

const ZReportDialog = ({ open, sessionUuid, api = posApi, onClose, onClosed }) => {
  const [report, setReport] = useState(null);
  const [closingCash, setClosingCash] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!open || !sessionUuid) return;
    setError('');
    try {
      const data = await api.getZReport(sessionUuid);
      setReport(data);
    } catch (e) {
      setError(apiMessage(e, 'Z-রিপোর্ট লোড করা যায়নি'));
    }
  }, [api, open, sessionUuid]);

  useEffect(() => {
    setClosingCash('');
    setNotes('');
    load();
  }, [load]);

  const handleCloseShift = async () => {
    const val = Number(closingCash);
    if (closingCash === '' || !Number.isFinite(val) || val < 0) {
      setError('ক্যাশে থাকা নগদ টাকার পরিমাণ দিন');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await api.closeSession(sessionUuid, { closing_balance: val, notes: notes.trim() || undefined });
      onClosed();
    } catch (e) {
      setError(apiMessage(e, 'শিফট বন্ধ করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  const expected = Number(report?.expected_balance || 0);
  const counted = closingCash !== '' && Number.isFinite(Number(closingCash)) ? Number(closingCash) : null;
  const diff = counted !== null ? counted - expected : null;

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Z-রিপোর্ট ও শিফট সমাপনী {report?.session_number ? `(${report.session_number})` : ''}</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {report && (
          <Stack spacing={2}>
            <Paper variant="outlined" sx={{ p: 2 }}>
              <Table size="small">
                <TableBody>
                  <TableRow><TableCell>প্রারম্ভিক নগদ</TableCell><TableCell align="right">{money(report.opening_balance)}</TableCell></TableRow>
                  <TableRow><TableCell>মোট বিক্রয় ({report.sale_count || 0} টি)</TableCell><TableCell align="right">{money(report.net_sales)}</TableCell></TableRow>
                  <TableRow><TableCell>নগদ বিক্রয়</TableCell><TableCell align="right">{money(report.by_method?.cash)}</TableCell></TableRow>
                  <TableRow><TableCell>বিকাশ / মোবাইল ব্যাংকিং</TableCell><TableCell align="right">{money(report.by_method?.mobile_banking)}</TableCell></TableRow>
                  <TableRow><TableCell>কার্ড বিক্রয়</TableCell><TableCell align="right">{money(report.by_method?.card)}</TableCell></TableRow>
                  <TableRow><TableCell>বাকি (হালখাতা)</TableCell><TableCell align="right">{money(report.by_method?.halkhata)}</TableCell></TableRow>
                  <TableRow><TableCell>অনুমোদিত ফেরত</TableCell><TableCell align="right">-{money(report.total_refunds)}</TableCell></TableRow>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700 }}>ক্যাশ বক্সে প্রত্যাশিত নগদ</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>{money(expected)}</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </Paper>

            {report.status !== 'closed' && (
              <>
                <Divider />
                <TextField
                  type="number"
                  label="ক্যাশে প্রাপ্ত নগদ (৳)"
                  value={closingCash}
                  onChange={(e) => setClosingCash(e.target.value)}
                  inputProps={{ min: 0, step: 'any' }}
                />
                {diff !== null && (
                  <Box>
                    <Typography variant="body2" color={diff === 0 ? 'success.main' : 'warning.main'} fontWeight={600}>
                      পার্থক্য: {diff >= 0 ? `+${money(diff)}` : `-${money(Math.abs(diff))}`}
                    </Typography>
                  </Box>
                )}
                <TextField label="সমাপনী নোট" value={notes} onChange={(e) => setNotes(e.target.value)} />
              </>
            )}
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button startIcon={<PrintIcon />} onClick={() => window.print()}>প্রিন্ট</Button>
        <Button onClick={onClose}>বন্ধ করুন</Button>
        {report && report.status !== 'closed' && (
          <Button variant="contained" color="warning" onClick={handleCloseShift} disabled={saving}>
            শিফট বন্ধ করুন
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};

export default ZReportDialog;
