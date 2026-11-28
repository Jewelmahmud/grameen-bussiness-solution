import React, { useEffect, useState } from 'react';
import {
  Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Stack, TextField,
} from '@mui/material';
import { Add as AddIcon, Delete as DeleteIcon } from '@mui/icons-material';
import { apiMessage } from './purchaseData';
import { buildRequisitionPayload, requisitionProblem } from './documentData';

/** Endpoints answer with a plain list or { items, total }. */
const asList = (v) => (Array.isArray(v) ? v : (v && Array.isArray(v.items) ? v.items : []));
const EMPTY_LINE = { productId: '', quantity: '' };
const native = { native: true };

/** Ask for goods: which products, how many, and by when. */
const NewRequisitionDialog = ({ open, onClose, onCreated, api }) => {
  const [warehouses, setWarehouses] = useState([]);
  const [products, setProducts] = useState([]);
  const [form, setForm] = useState({ warehouseUuid: '', neededBy: '', note: '' });
  const [lines, setLines] = useState([{ ...EMPTY_LINE }]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    setForm({ warehouseUuid: '', neededBy: '', note: '' }); setLines([{ ...EMPTY_LINE }]); setError('');
    Promise.all([api.listWarehouses(), api.listProducts()])
      .then(([w, p]) => { if (alive) { setWarehouses(asList(w)); setProducts(asList(p)); } })
      .catch(() => { if (alive) setError('গুদাম বা পণ্য লোড করা যায়নি'); });
    return () => { alive = false; };
  }, [open, api]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const setLine = (index, patch) => setLines((all) => all.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  const problem = requisitionProblem({ lines });

  const submit = async () => {
    setSaving(true);
    setError('');
    try {
      onCreated(await api.createRequisition(buildRequisitionPayload({ ...form, lines })));
    } catch (e) {
      setError(apiMessage(e, 'চাহিদাপত্র পাঠানো যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>নতুন চাহিদাপত্র</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {lines.map((line, i) => (
          <Stack key={i} direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 1.5 }} alignItems="center">
            <TextField select fullWidth label="পণ্য" value={line.productId} SelectProps={native} InputLabelProps={{ shrink: true }}
              onChange={(e) => setLine(i, { productId: e.target.value })}>
              <option value="">নির্বাচন করুন</option>
              {products.map((p) => <option key={p.product_uuid} value={p.product_uuid}>{p.name}</option>)}
            </TextField>
            <TextField type="number" label="পরিমাণ" value={line.quantity} sx={{ minWidth: 130 }} inputProps={{ min: 0 }}
              onChange={(e) => setLine(i, { quantity: e.target.value })} />
            <IconButton aria-label="লাইন মুছুন" disabled={lines.length === 1} onClick={() => setLines((all) => all.filter((_, k) => k !== i))}>
              <DeleteIcon />
            </IconButton>
          </Stack>
        ))}
        <Button startIcon={<AddIcon />} onClick={() => setLines((all) => [...all, { ...EMPTY_LINE }])}>আরেকটি পণ্য</Button>
        <Stack spacing={2} sx={{ mt: 2 }}>
          <TextField select label="গুদাম (ঐচ্ছিক)" value={form.warehouseUuid} SelectProps={native} InputLabelProps={{ shrink: true }}
            onChange={set('warehouseUuid')}>
            <option value="">পরে ঠিক হবে</option>
            {warehouses.map((w) => <option key={w.warehouse_uuid} value={w.warehouse_uuid}>{w.name}</option>)}
          </TextField>
          <TextField type="date" label="কবে দরকার (ঐচ্ছিক)" value={form.neededBy} onChange={set('neededBy')} InputLabelProps={{ shrink: true }} />
          <TextField label="নোট (ঐচ্ছিক)" value={form.note} onChange={set('note')} />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>বাতিল</Button>
        <Button variant="contained" onClick={submit} disabled={Boolean(problem) || saving}>চাহিদাপত্র পাঠান</Button>
      </DialogActions>
    </Dialog>
  );
};

export default NewRequisitionDialog;
