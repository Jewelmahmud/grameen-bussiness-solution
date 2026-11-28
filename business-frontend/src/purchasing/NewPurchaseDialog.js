import React, { useEffect, useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Stack, TextField, Typography,
} from '@mui/material';
import { Add as AddIcon, Delete as DeleteIcon } from '@mui/icons-material';
import { catalogApi, inventoryApi, purchasingApi } from '../services/ErpApiService';
import { apiMessage, buildPurchasePayload } from './purchaseData';
import { defaultDueDate } from '../halkhata/paymentTerms';
import { formatMoney } from '../utils/format';

/** What the dialog calls by default: suppliers and the order from purchasing, warehouses from inventory, products from the catalog. */
export const defaultPurchaseApi = {
  listSuppliers: purchasingApi.listSuppliers,
  createPurchaseOrder: purchasingApi.createPurchaseOrder,
  updatePurchaseOrder: purchasingApi.updatePurchaseOrder,
  listWarehouses: inventoryApi.listWarehouses,
  listProducts: catalogApi.listProducts,
};

/** Endpoints answer with a plain list or { items, total }. */
const asList = (v) => (Array.isArray(v) ? v : (v && Array.isArray(v.items) ? v.items : []));

const EMPTY_LINE = { productId: '', quantity: '', unitCost: '' };
const native = { native: true };

/** The form's lines for an order being changed. */
const linesOf = (order) => order.items.map((i) => ({
  productId: i.productId, quantity: String(i.ordered), unitCost: String(i.unitCost),
}));

/** What an edit keeps although the form does not show it: order discount and costs, line tax and discount. */
function keptFromOrder(payload, order) {
  const items = payload.items.map((item) => {
    const old = order.items.find((i) => i.productId === item.product_uuid);
    return {
      ...item,
      ...(old?.taxPercentage ? { tax_percentage: old.taxPercentage } : {}),
      ...(old?.discountPercentage ? { discount_percentage: old.discountPercentage } : {}),
    };
  });
  return {
    ...payload,
    items,
    discount_amount: order.discountAmount || 0,
    shipping_cost: order.shippingCost || 0,
    other_cost: order.otherCost || 0,
  };
}

/** Create a purchase order, or change a pending one (`order`): supplier, warehouse, products, quantity and cost. */
const NewPurchaseDialog = ({ open, onClose, onCreated, order = null, api = defaultPurchaseApi }) => {
  const [suppliers, setSuppliers] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [products, setProducts] = useState([]);
  const [supplierUuid, setSupplierUuid] = useState('');
  const [warehouseUuid, setWarehouseUuid] = useState('');
  const [lines, setLines] = useState([{ ...EMPTY_LINE }]);
  const [notes, setNotes] = useState('');
  const [dueDate, setDueDate] = useState(null); // null = untouched, the supplier's term applies
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSupplierUuid(order?.supplierId || ''); setWarehouseUuid(order?.warehouseId || '');
    setLines(order ? linesOf(order) : [{ ...EMPTY_LINE }]); setNotes(order?.notes || '');
    setDueDate(order ? order.dueDate || '' : null); setError('');
    Promise.all([api.listSuppliers(), api.listWarehouses(), api.listProducts()])
      .then(([s, w, p]) => {
        const wh = asList(w);
        setSuppliers(asList(s)); setWarehouses(wh); setProducts(asList(p));
        if (wh.length === 1 && !order) setWarehouseUuid(wh[0].warehouse_uuid);
      })
      .catch(() => setError('সরবরাহকারী, গুদাম বা পণ্য লোড করা যায়নি'));
  }, [open, api, order]);

  const setLine = (index, patch) => setLines((all) => all.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  const payload = buildPurchasePayload({ supplierUuid, warehouseUuid, lines, notes, dueDate });
  const supplier = suppliers.find((s) => s.supplier_uuid === supplierUuid);
  const termDate = defaultDueDate(supplier ? supplier.payment_terms_days : null);
  const total = payload.items.reduce((sum, i) => sum + i.quantity * i.unit_cost, 0);

  const submit = async () => {
    setSaving(true);
    setError('');
    try {
      onCreated(order
        ? await api.updatePurchaseOrder(order.id, keptFromOrder(payload, order))
        : await api.createPurchaseOrder(payload));
    } catch (e) {
      setError(apiMessage(e, order ? 'ক্রয় আদেশ বদলানো যায়নি' : 'ক্রয় তৈরি করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>{order ? `ক্রয় আদেশ বদলান - ${order.number}` : 'নতুন ক্রয়'}</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }}>
          <TextField select fullWidth label="সরবরাহকারী" value={supplierUuid} SelectProps={native} InputLabelProps={{ shrink: true }}
            onChange={(e) => { setSupplierUuid(e.target.value); setDueDate(null); }}>
            <option value="">নির্বাচন করুন</option>
            {suppliers.map((s) => <option key={s.supplier_uuid} value={s.supplier_uuid}>{s.name}</option>)}
          </TextField>
          <TextField select fullWidth label="গুদাম" value={warehouseUuid} SelectProps={native} InputLabelProps={{ shrink: true }}
            onChange={(e) => setWarehouseUuid(e.target.value)}>
            <option value="">নির্বাচন করুন</option>
            {warehouses.map((w) => <option key={w.warehouse_uuid} value={w.warehouse_uuid}>{w.name}</option>)}
          </TextField>
        </Stack>

        {lines.map((line, i) => (
          <Stack key={i} direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 1.5 }} alignItems="center">
            <TextField select fullWidth label="পণ্য" value={line.productId} SelectProps={native} InputLabelProps={{ shrink: true }}
              onChange={(e) => setLine(i, { productId: e.target.value })}>
              <option value="">নির্বাচন করুন</option>
              {products.map((p) => <option key={p.product_uuid} value={p.product_uuid}>{p.name}</option>)}
            </TextField>
            <TextField type="number" label="পরিমাণ" value={line.quantity} sx={{ minWidth: 120 }} inputProps={{ min: 0 }}
              onChange={(e) => setLine(i, { quantity: e.target.value })} />
            <TextField type="number" label="ক্রয়মূল্য" value={line.unitCost} sx={{ minWidth: 140 }} inputProps={{ min: 0 }}
              onChange={(e) => setLine(i, { unitCost: e.target.value })} />
            <IconButton aria-label="লাইন মুছুন" disabled={lines.length === 1} onClick={() => setLines((all) => all.filter((_, k) => k !== i))}>
              <DeleteIcon />
            </IconButton>
          </Stack>
        ))}
        <Button startIcon={<AddIcon />} onClick={() => setLines((all) => [...all, { ...EMPTY_LINE }])}>আরেকটি পণ্য</Button>

        <Box sx={{ mt: 2 }}>
          <TextField fullWidth label="নোট" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Box>
        <TextField type="date" label="পরিশোধের তারিখ" InputLabelProps={{ shrink: true }} sx={{ mt: 2, minWidth: 240 }}
          value={dueDate ?? termDate} onChange={(e) => setDueDate(e.target.value)}
          helperText={termDate ? 'ফাঁকা রাখলে সরবরাহকারীর মেয়াদ অনুযায়ী' : 'ফাঁকা রাখলে কোনো তারিখ থাকবে না'} />
        <Typography sx={{ mt: 2, fontWeight: 600 }}>মোট: {formatMoney(total)}</Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>বাতিল</Button>
        <Button variant="contained" onClick={submit} disabled={!supplierUuid || !warehouseUuid || payload.items.length === 0 || saving}>
          {order ? 'পরিবর্তন সংরক্ষণ করুন' : 'ক্রয় তৈরি করুন'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default NewPurchaseDialog;
