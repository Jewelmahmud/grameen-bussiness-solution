import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Divider, TextField, Typography,
} from '@mui/material';
import { isPlausiblePhone, validateSerialEntries } from './serials';

const blankEntries = (lines) => Object.fromEntries(
  (lines || []).map((l) => [l.productId, Array.from({ length: l.quantity }, () => ({ serial_number: '', imei: '' }))]),
);

/**
 * Before a warranty sale is saved: one Serial / IMEI row per unit of each serial-tracked line,
 * and (optionally) the customer's name and phone so the warranty can be found later.
 * onConfirm({ serials: { [productId]: [{ serial_number, imei }] }, customer: { name?, phone? } | null })
 */
const SerialEntryDialog = ({ open, lines = [], askCustomer = false, onConfirm, onCancel }) => {
  const [entries, setEntries] = useState(() => blankEntries(lines));
  const [customer, setCustomer] = useState({ name: '', phone: '' });

  // Reset when the dialog opens or the lines really change (not on every parent render).
  const linesKey = JSON.stringify(lines.map((l) => [l.productId, l.quantity]));
  useEffect(() => {
    if (open) {
      setEntries(blankEntries(lines));
      setCustomer({ name: '', phone: '' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, linesKey]);

  const errors = useMemo(() => Object.fromEntries(
    lines.map((l) => [l.productId, validateSerialEntries(entries[l.productId], l.quantity)]),
  ), [entries, lines]);

  // Show an IMEI format error as soon as it is typed; "missing" errors only block the button.
  const visibleError = (productId) => {
    const e = errors[productId];
    return e && !e.startsWith('Enter a serial') ? e : null;
  };

  const phoneOk = isPlausiblePhone(customer.phone);
  const ready = Object.values(errors).every((e) => e === null) && phoneOk;

  const setEntry = (productId, index, key) => (e) => {
    const value = e.target.value;
    setEntries((all) => ({
      ...all,
      [productId]: all[productId].map((row, i) => (i === index ? { ...row, [key]: value } : row)),
    }));
  };

  const confirm = () => {
    const name = customer.name.trim();
    const phone = customer.phone.trim();
    const contact = askCustomer && (name || phone) ? { ...(name && { name }), ...(phone && { phone }) } : null;
    onConfirm({ serials: entries, customer: contact });
  };

  return (
    <Dialog open={open} onClose={onCancel} maxWidth="sm" fullWidth>
      <DialogTitle>Warranty details</DialogTitle>
      <DialogContent>
        {lines.map((line) => (
          <Box key={line.productId} sx={{ mb: 2 }}>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>{line.name} × {line.quantity}</Typography>
            {entries[line.productId]?.map((row, i) => (
              <Box key={i} sx={{ display: 'flex', gap: 1, mb: 1, flexWrap: 'wrap' }}>
                <TextField
                  size="small" label={`Serial (unit ${i + 1})`} value={row.serial_number}
                  onChange={setEntry(line.productId, i, 'serial_number')} sx={{ flex: 1, minWidth: 160 }}
                />
                <TextField
                  size="small" label={`IMEI (unit ${i + 1})`} value={row.imei} inputProps={{ inputMode: 'numeric' }}
                  onChange={setEntry(line.productId, i, 'imei')} sx={{ flex: 1, minWidth: 160 }}
                />
              </Box>
            ))}
            {visibleError(line.productId) && <Alert severity="error" sx={{ py: 0 }}>{visibleError(line.productId)}</Alert>}
          </Box>
        ))}

        {askCustomer && (
          <>
            {lines.length > 0 && <Divider sx={{ my: 2 }} />}
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
              Customer contact helps find this warranty later (optional).
            </Typography>
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              <TextField
                size="small" label="Customer name" value={customer.name}
                onChange={(e) => setCustomer((c) => ({ ...c, name: e.target.value }))} sx={{ flex: 1, minWidth: 160 }}
              />
              <TextField
                size="small" label="Customer phone" value={customer.phone} inputProps={{ inputMode: 'tel' }}
                error={!phoneOk} helperText={phoneOk ? '' : 'At least 10 digits'}
                onChange={(e) => setCustomer((c) => ({ ...c, phone: e.target.value }))} sx={{ flex: 1, minWidth: 160 }}
              />
            </Box>
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel}>Cancel</Button>
        <Button variant="contained" onClick={confirm} disabled={!ready}>Confirm</Button>
      </DialogActions>
    </Dialog>
  );
};

export default SerialEntryDialog;
