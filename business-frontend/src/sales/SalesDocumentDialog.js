import React, { useEffect, useState } from 'react';
import {
  Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Stack, TextField, Typography,
} from '@mui/material';
import { Add as AddIcon, Delete as DeleteIcon } from '@mui/icons-material';
import { catalogApi, customerApi, salesApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import SalespersonSelect from './SalespersonSelect';
import { listAllProducts } from '../utils/allProducts';
import { EMPTY_LINE, buildDocumentPayload, previewTotal } from './salesDocData';
import { formatMoney } from '../utils/format';

const asList = (v) => (Array.isArray(v) ? v : (v && Array.isArray(v.items) ? v.items : []));
const native = { native: true };

/**
 * New quotation, proforma or sales order: customer, salesperson, product lines, discount and note.
 * `onSave(payload)` sends it; a refusal is shown here and the dialog stays open.
 */
const SalesDocumentDialog = ({
  open, title, saveLabel, onClose, onSave, api = salesApi, catalog = catalogApi, customers = customerApi,
}) => {
  const [products, setProducts] = useState([]);
  const [people, setPeople] = useState([]);
  const [customerUuid, setCustomerUuid] = useState('');
  const [salespersonUuid, setSalespersonUuid] = useState('');
  const [lines, setLines] = useState([{ ...EMPTY_LINE }]);
  const [discount, setDiscount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    setCustomerUuid(''); setSalespersonUuid(''); setLines([{ ...EMPTY_LINE }]); setDiscount(''); setNote(''); setError('');
    Promise.resolve()
      .then(() => listAllProducts(catalog))
      .then((rows) => { if (alive) setProducts(rows); })
      .catch(() => { if (alive) setError('পণ্যের তালিকা লোড করা যায়নি'); });
    Promise.resolve()
      .then(() => customers.listCustomers({ limit: 500 }))
      .then((rows) => { if (alive) setPeople(asList(rows)); })
      .catch(() => {}); // a document may be written without a customer
    return () => { alive = false; };
  }, [open, catalog, customers]);

  const setLine = (index, patch) => setLines((all) => all.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  const chooseProduct = (index, productId) => {
    const product = products.find((p) => p.product_uuid === productId);
    setLine(index, { productId, price: product ? String(Number(product.selling_price || 0)) : '' });
  };
  const payload = buildDocumentPayload({ customerUuid, salespersonUuid, lines, discount, note });

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await onSave(payload);
    } catch (e) {
      setError(apiMessage(e, 'সংরক্ষণ করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }}>
          <TextField select fullWidth label="ক্রেতা" value={customerUuid} SelectProps={native} InputLabelProps={{ shrink: true }}
            onChange={(e) => setCustomerUuid(e.target.value)}>
            <option value="">সাধারণ ক্রেতা</option>
            {people.map((c) => <option key={c.user_uuid} value={c.user_uuid}>{`${c.name || c.phone || 'নাম নেই'}${c.phone ? ` — ${c.phone}` : ''}`}</option>)}
          </TextField>
          {open && <SalespersonSelect value={salespersonUuid} onChange={setSalespersonUuid} api={api} />}
        </Stack>

        {lines.map((line, i) => (
          <Stack key={i} direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 1.5 }} alignItems="center">
            <TextField select fullWidth label="পণ্য" value={line.productId} SelectProps={native} InputLabelProps={{ shrink: true }}
              onChange={(e) => chooseProduct(i, e.target.value)}>
              <option value="">পণ্য বেছে নিন</option>
              {products.map((p) => <option key={p.product_uuid} value={p.product_uuid}>{`${p.name} — ৳${p.selling_price}`}</option>)}
            </TextField>
            <TextField type="number" label="পরিমাণ" value={line.quantity} sx={{ minWidth: 120 }} inputProps={{ min: 0, step: 'any' }}
              onChange={(e) => setLine(i, { quantity: e.target.value })} />
            <TextField type="number" label="দর" value={line.price} sx={{ minWidth: 140 }} inputProps={{ min: 0, step: 'any' }}
              onChange={(e) => setLine(i, { price: e.target.value })} />
            <IconButton aria-label="লাইন মুছুন" disabled={lines.length === 1} onClick={() => setLines((all) => all.filter((_, k) => k !== i))}>
              <DeleteIcon />
            </IconButton>
          </Stack>
        ))}
        <Button startIcon={<AddIcon />} onClick={() => setLines((all) => [...all, { ...EMPTY_LINE }])}>আরেকটি পণ্য</Button>

        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mt: 2 }}>
          <TextField type="number" label="ছাড় (৳)" value={discount} onChange={(e) => setDiscount(e.target.value)} inputProps={{ min: 0, step: 'any' }} />
          <TextField fullWidth label="নোট" value={note} onChange={(e) => setNote(e.target.value)} />
        </Stack>
        <Typography sx={{ mt: 2, fontWeight: 600 }}>মোট: {formatMoney(previewTotal(lines, discount))}</Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>বাতিল</Button>
        <Button variant="contained" onClick={save} disabled={saving || payload.items.length === 0}>{saveLabel}</Button>
      </DialogActions>
    </Dialog>
  );
};

export default SalesDocumentDialog;
