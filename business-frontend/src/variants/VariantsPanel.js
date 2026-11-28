import React, { useEffect, useState } from 'react';
import {
  Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  IconButton, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { Add as AddIcon, Delete as DeleteIcon, Edit as EditIcon } from '@mui/icons-material';
import { catalogApi } from '../services/ErpApiService';
import { useVariants } from './useVariants';
import { validateVariant } from './variantsData';

const EMPTY = { name: '', sku: '', sellingPrice: '', costPrice: '', barcode: '' };

const VariantDialog = ({ initial, onClose, onSave }) => {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState('');
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async () => {
    const found = validateVariant(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    setFailure('');
    try {
      await onSave(form);
      onClose();
    } catch (err) {
      setFailure(err.response?.data?.message || err.message || 'Save failed');
      setSaving(false);
    }
  };

  const field = (key, label, extra = {}) => (
    <TextField
      label={label} value={form[key]} onChange={set(key)} fullWidth margin="dense"
      error={Boolean(errors[key])} helperText={errors[key] || ''} {...extra}
    />
  );

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{initial.id ? 'Edit variant' : 'Add variant'}</DialogTitle>
      <DialogContent>
        {failure && <Alert severity="error" sx={{ mb: 1 }}>{failure}</Alert>}
        {field('name', 'Name')}
        {field('sku', 'SKU')}
        {field('sellingPrice', 'Selling price', { type: 'number' })}
        {field('costPrice', 'Cost price', { type: 'number' })}
        {field('barcode', 'Barcode')}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={submit} disabled={saving}>Save</Button>
      </DialogActions>
    </Dialog>
  );
};

const VariantsPanel = ({ api = catalogApi, listProducts }) => {
  const [products, setProducts] = useState([]);
  const [productUuid, setProductUuid] = useState('');
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const { variants, loading, error, create, update, remove } = useVariants(productUuid || null, api);

  useEffect(() => {
    let live = true;
    (listProducts || (() => api.listProducts()))()
      .then((rows) => { if (live) setProducts(Array.isArray(rows) ? rows : rows?.products || []); })
      .catch(() => { if (live) setProducts([]); });
    return () => { live = false; };
  }, [api, listProducts]);

  const save = (form) => (editing.id ? update(editing.id, form) : create(form));

  return (
    <Box>
      <Paper sx={{ p: 2, mb: 2, display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
        <TextField
          select SelectProps={{ native: true }} label="Product" value={productUuid}
          onChange={(e) => setProductUuid(e.target.value)} sx={{ minWidth: 260 }} InputLabelProps={{ shrink: true }}
        >
          <option value="">—</option>
          {products.map((p) => (
            <option key={p.product_uuid} value={p.product_uuid}>{p.name || p.product_name}</option>
          ))}
        </TextField>
        <Button variant="contained" startIcon={<AddIcon />} disabled={!productUuid} onClick={() => setEditing(EMPTY)}>
          Add variant
        </Button>
      </Paper>

      {!productUuid ? (
        <Typography color="text.secondary">Choose a product to see its variants.</Typography>
      ) : error ? (
        <Alert severity="error">{error.response?.data?.message || 'Could not load variants'}</Alert>
      ) : (
        <Paper>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Name</TableCell><TableCell>SKU</TableCell><TableCell>Barcode</TableCell>
                  <TableCell align="right">Cost</TableCell><TableCell align="right">Price</TableCell>
                  <TableCell>Status</TableCell><TableCell align="center">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  <TableRow><TableCell colSpan={7} align="center"><CircularProgress size={24} /></TableCell></TableRow>
                ) : variants.length === 0 ? (
                  <TableRow><TableCell colSpan={7} align="center">No variants for this product yet</TableCell></TableRow>
                ) : variants.map((v) => (
                  <TableRow key={v.id} hover>
                    <TableCell>{v.name}</TableCell>
                    <TableCell>{v.sku}</TableCell>
                    <TableCell>{v.barcode || '—'}</TableCell>
                    <TableCell align="right">{v.costPrice}</TableCell>
                    <TableCell align="right">{v.sellingPrice}</TableCell>
                    <TableCell>
                      <Chip size="small" label={v.isActive ? 'Active' : 'Inactive'} color={v.isActive ? 'success' : 'default'} />
                    </TableCell>
                    <TableCell align="center">
                      <IconButton size="small" aria-label={`Edit ${v.sku}`}
                        onClick={() => setEditing({ id: v.id, name: v.name, sku: v.sku, sellingPrice: v.sellingPrice, costPrice: v.costPrice, barcode: v.barcode })}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                      <IconButton size="small" color="error" aria-label={`Delete ${v.sku}`} onClick={() => setDeleting(v)}>
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      )}

      {editing && <VariantDialog initial={editing} onClose={() => setEditing(null)} onSave={save} />}

      <Dialog open={Boolean(deleting)} onClose={() => setDeleting(null)}>
        <DialogTitle>Delete variant?</DialogTitle>
        <DialogContent>
          <Typography>{deleting?.name} ({deleting?.sku}) will be removed permanently.</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleting(null)}>Cancel</Button>
          <Button color="error" onClick={async () => { const id = deleting.id; setDeleting(null); await remove(id); }}>
            Confirm
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default VariantsPanel;
