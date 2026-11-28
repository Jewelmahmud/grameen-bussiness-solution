import React, { useEffect, useState } from 'react';
import {
  Alert, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Table, TableBody, TableCell, TableHead,
  TableRow, TextField, Typography,
} from '@mui/material';
import { apiMessage } from './purchaseData';
import {
  REQUISITION_STATUS, buildConvertPayload, convertProblem, lineName, quantityText,
} from './documentData';

const asList = (v) => (Array.isArray(v) ? v : (v && Array.isArray(v.items) ? v.items : []));
const native = { native: true };
const DECIDED = { approve: 'চাহিদাপত্র অনুমোদিত হয়েছে', reject: 'চাহিদাপত্র প্রত্যাখ্যান করা হয়েছে', cancel: 'চাহিদাপত্র বাতিল করা হয়েছে' };

/** One requisition: approve, reject or cancel while pending; make the purchase order once approved. */
const RequisitionDialog = ({ requisitionUuid, onClose, onDecided, onOrdered, api }) => {
  const [data, setData] = useState(null);
  const [note, setNote] = useState('');
  const [suppliers, setSuppliers] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [supplierUuid, setSupplierUuid] = useState('');
  const [warehouseUuid, setWarehouseUuid] = useState('');
  const [costs, setCosts] = useState([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!requisitionUuid) return undefined;
    let alive = true;
    setData(null); setNote(''); setSupplierUuid(''); setError('');
    api.getRequisition(requisitionUuid)
      .then(async (r) => {
        if (!alive) return;
        setData(r);
        setWarehouseUuid(r.warehouse_uuid || '');
        setCosts((r.items || []).map((i) => (Number(i.cost_price) > 0 ? String(i.cost_price) : '')));
        if (r.status !== 'approved') return;
        const [s, w] = await Promise.all([api.listSuppliers(), api.listWarehouses()]);
        if (!alive) return;
        const list = asList(w);
        setSuppliers(asList(s));
        setWarehouses(list);
        if (!r.warehouse_uuid && list.length === 1) setWarehouseUuid(list[0].warehouse_uuid);
      })
      .catch((e) => { if (alive) setError(apiMessage(e, 'চাহিদাপত্র লোড করা যায়নি')); });
    return () => { alive = false; };
  }, [requisitionUuid, api]);

  const act = async (work, failure) => {
    setSaving(true);
    setError('');
    try {
      await work();
    } catch (e) {
      setError(apiMessage(e, failure));
    } finally {
      setSaving(false);
    }
  };

  const decide = (action) => act(async () => {
    await api.decideRequisition(requisitionUuid, action, note.trim() ? { note: note.trim() } : {});
    onDecided(DECIDED[action]);
  }, 'সিদ্ধান্ত সংরক্ষণ করা যায়নি');

  const items = data?.items || [];
  const approved = data?.status === 'approved';
  const pending = data?.status === 'pending';
  const problem = approved ? convertProblem({ supplierUuid, warehouseUuid, items, costs }) : null;

  const convert = () => act(async () => {
    onOrdered(await api.convertRequisition(requisitionUuid, buildConvertPayload({ supplierUuid, warehouseUuid, items, costs })));
  }, 'ক্রয় আদেশ তৈরি করা যায়নি');

  return (
    <Dialog open={Boolean(requisitionUuid)} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>
        চাহিদাপত্র {data?.requisition_number}{' '}
        {data && <Chip size="small" color={REQUISITION_STATUS[data.status]?.color} label={REQUISITION_STATUS[data.status]?.label || data.status} />}
      </DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {data && (
          <>
            <Typography variant="body2">চেয়েছেন: {data.requested_by_name || '—'} · কবে দরকার: {data.needed_by || '—'} · গুদাম: {data.warehouse_name || '—'}</Typography>
            {data.note && <Typography variant="body2">নোট: {data.note}</Typography>}
            {data.decided_by_name && <Typography variant="body2">সিদ্ধান্ত দিয়েছেন: {data.decided_by_name}</Typography>}
            {data.decision_note && <Typography variant="body2">সিদ্ধান্তের কারণ: {data.decision_note}</Typography>}
            {data.po_number && <Alert severity="success" sx={{ mt: 1 }}>ক্রয় আদেশ {data.po_number} তৈরি হয়েছে।</Alert>}
            <Table size="small" sx={{ my: 2 }}>
              <TableHead>
                <TableRow>
                  <TableCell>পণ্য</TableCell><TableCell align="right">পরিমাণ</TableCell>
                  {approved && <TableCell align="right">ক্রয়মূল্য (প্রতিটি)</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {items.map((line, i) => (
                  <TableRow key={`${line.product_uuid}-${line.variant_uuid || ''}`}>
                    <TableCell>{lineName(line)}{line.note ? ` — ${line.note}` : ''}</TableCell>
                    <TableCell align="right">{quantityText(line.quantity)}</TableCell>
                    {approved && (
                      <TableCell align="right">
                        <TextField type="number" size="small" sx={{ width: 130 }} value={costs[i] ?? ''}
                          inputProps={{ min: 0, 'aria-label': `ক্রয়মূল্য: ${lineName(line)}` }}
                          onChange={(e) => setCosts((all) => all.map((c, k) => (k === i ? e.target.value : c)))} />
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {pending && <TextField fullWidth label="সিদ্ধান্তের কারণ (ঐচ্ছিক)" value={note} onChange={(e) => setNote(e.target.value)} />}
            {approved && (
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField select fullWidth label="সরবরাহকারী" value={supplierUuid} SelectProps={native} InputLabelProps={{ shrink: true }}
                  onChange={(e) => setSupplierUuid(e.target.value)}>
                  <option value="">নির্বাচন করুন</option>
                  {suppliers.map((s) => <option key={s.supplier_uuid} value={s.supplier_uuid}>{s.name}</option>)}
                </TextField>
                <TextField select fullWidth label="গুদাম" value={warehouseUuid} SelectProps={native} InputLabelProps={{ shrink: true }}
                  onChange={(e) => setWarehouseUuid(e.target.value)}>
                  <option value="">নির্বাচন করুন</option>
                  {warehouses.map((w) => <option key={w.warehouse_uuid} value={w.warehouse_uuid}>{w.name}</option>)}
                </TextField>
              </Stack>
            )}
          </>
        )}
      </DialogContent>
      <DialogActions>
        {pending && (
          <>
            <Button color="inherit" onClick={() => decide('cancel')} disabled={saving} sx={{ mr: 'auto' }}>চাহিদাপত্র বাতিল করুন</Button>
            <Button color="error" onClick={() => decide('reject')} disabled={saving}>প্রত্যাখ্যান করুন</Button>
            <Button variant="contained" onClick={() => decide('approve')} disabled={saving}>অনুমোদন করুন</Button>
          </>
        )}
        {approved && (
          <Button variant="contained" onClick={convert} disabled={Boolean(problem) || saving}>ক্রয় আদেশ তৈরি করুন</Button>
        )}
        <Button onClick={onClose}>বন্ধ করুন</Button>
      </DialogActions>
    </Dialog>
  );
};

export default RequisitionDialog;
