import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Paper, Table, TableBody, TableCell,
  TableContainer, TableHead, TableRow, Typography,
} from '@mui/material';
import { purchasingApi } from '../services/ErpApiService';
import { useOptionalBusiness } from '../business/BusinessContext';
import { printHtmlDocument } from '../pos/thermalReceipt';
import { apiMessage } from './purchaseData';
import { goodsReceiptHtml, lineName, quantityText } from './documentData';
import ListExportButtons from '../components/ListExportButtons';
import { formatDate } from '../utils/format';

const ReceiptDialog = ({ grnUuid, onClose, api, print }) => {
  const business = useOptionalBusiness()?.activeBusiness;
  const [note, setNote] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!grnUuid) return undefined;
    let alive = true;
    setNote(null); setError('');
    api.getGoodsReceipt(grnUuid)
      .then((n) => { if (alive) setNote(n); })
      .catch((e) => { if (alive) setError(apiMessage(e, 'গ্রহণ রশিদ লোড করা যায়নি')); });
    return () => { alive = false; };
  }, [grnUuid, api]);

  return (
    <Dialog open={Boolean(grnUuid)} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>পণ্য গ্রহণ রশিদ {note?.grn_number}</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error">{error}</Alert>}
        {note && (
          <>
            <Typography variant="body2">তারিখ: {note.received_date} · ক্রয় আদেশ: {note.po_number}</Typography>
            <Typography variant="body2">সরবরাহকারী: {note.supplier_name || '—'} · চালান নং: {note.challan_number || '—'}</Typography>
            <Typography variant="body2">গুদাম: {note.warehouse_name || '—'} · গ্রহণকারী: {note.received_by_name || '—'}</Typography>
            {note.note && <Typography variant="body2">নোট: {note.note}</Typography>}
            <Table size="small" sx={{ mt: 2 }}>
              <TableHead>
                <TableRow>
                  <TableCell>পণ্য</TableCell><TableCell align="right">গৃহীত</TableCell>
                  <TableCell align="right">বাতিল</TableCell><TableCell>বাতিলের কারণ</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(note.items || []).map((i, n) => (
                  <TableRow key={`${i.product_uuid}-${n}`}>
                    <TableCell>{lineName(i)}</TableCell>
                    <TableCell align="right">{quantityText(i.received_quantity)}</TableCell>
                    <TableCell align="right">{quantityText(i.rejected_quantity)}</TableCell>
                    <TableCell>{i.reject_reason || '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>বন্ধ করুন</Button>
        <Button variant="contained" disabled={!note}
          onClick={() => print(goodsReceiptHtml(note, business?.business_name_bn || business?.business_name_en || ''))}>
          প্রিন্ট করুন
        </Button>
      </DialogActions>
    </Dialog>
  );
};

const COLUMNS = [
  { label: 'রশিদ নং', value: (r) => r.grn_number },
  { label: 'তারিখ', value: (r) => r.received_date || '', text: (r) => formatDate(r.received_date) },
  { label: 'ক্রয় আদেশ', value: (r) => r.po_number || '' },
  { label: 'সরবরাহকারী', value: (r) => r.supplier_name || '' },
  { label: 'চালান নং', value: (r) => r.challan_number || '' },
  { label: 'গৃহীত', value: (r) => Number(r.received_total || 0), text: (r) => quantityText(r.received_total) },
  { label: 'বাতিল', value: (r) => Number(r.rejected_total || 0), text: (r) => quantityText(r.rejected_total) },
];

/** Goods received notes of the business, or of one purchase order (`poId`). */
const GoodsReceiptsTab = ({ api = purchasingApi, poId, print = printHtmlDocument, refreshKey }) => {
  const [rows, setRows] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [openUuid, setOpenUuid] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const data = await api.listGoodsReceipts(poId ? { po_uuid: poId } : {});
      setRows(Array.isArray(data) ? data : []);
      setLoaded(true);
    } catch (e) {
      setRows([]);
      setLoaded(false);
      setError(apiMessage(e, 'গ্রহণ রশিদের তালিকা লোড করা যায়নি'));
    }
  }, [api, poId]);

  useEffect(() => { load(); }, [load, refreshKey]);

  return (
    <Box>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {!poId && (
        <Box sx={{ mb: 2, display: 'flex', justifyContent: 'flex-end' }}>
          <ListExportButtons title="পণ্য গ্রহণ রশিদ" filename="goods-receipts" columns={COLUMNS} rows={rows} />
        </Box>
      )}
      <TableContainer component={Paper} variant={poId ? 'outlined' : 'elevation'}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>রশিদ নং</TableCell><TableCell>তারিখ</TableCell>
              {!poId && <><TableCell>ক্রয় আদেশ</TableCell><TableCell>সরবরাহকারী</TableCell></>}
              <TableCell>চালান নং</TableCell><TableCell align="right">গৃহীত</TableCell><TableCell align="right">বাতিল</TableCell><TableCell />
            </TableRow>
          </TableHead>
          <TableBody>
            {loaded && rows.length === 0 && (
              <TableRow><TableCell colSpan={poId ? 6 : 8} align="center">এখনো কোনো গ্রহণ রশিদ নেই</TableCell></TableRow>
            )}
            {rows.map((r) => (
              <TableRow key={r.grn_uuid}>
                <TableCell>{r.grn_number}</TableCell>
                <TableCell>{formatDate(r.received_date)}</TableCell>
                {!poId && <><TableCell>{r.po_number}</TableCell><TableCell>{r.supplier_name}</TableCell></>}
                <TableCell>{r.challan_number || '—'}</TableCell>
                <TableCell align="right">{quantityText(r.received_total)}</TableCell>
                <TableCell align="right">{quantityText(r.rejected_total)}</TableCell>
                <TableCell align="right">
                  <Button size="small" aria-label={`দেখুন: ${r.grn_number}`} onClick={() => setOpenUuid(r.grn_uuid)}>দেখুন</Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <ReceiptDialog grnUuid={openUuid} api={api} print={print} onClose={() => setOpenUuid(null)} />
    </Box>
  );
};

export default GoodsReceiptsTab;
