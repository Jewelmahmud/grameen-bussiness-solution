import React from 'react';
import { Box, FormControlLabel, Grid, MenuItem, Switch, TextField, Typography } from '@mui/material';
import { WARRANTY_TYPES } from './productWarranty';

/** Warranty block of the product form. value/onChange use warrantyFormFromProduct's shape. */
const ProductWarrantyFields = ({ value, onChange }) => {
  const set = (patch) => onChange({ ...value, ...patch });
  const off = !value.hasWarranty;

  return (
    <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 2 }}>
      <Typography variant="subtitle2" sx={{ mb: 1 }}>ওয়ারেন্টি</Typography>
      <Grid container spacing={2} alignItems="center">
        <Grid item xs={12} sm={4}>
          <FormControlLabel
            control={(
              <Switch
                checked={value.hasWarranty}
                onChange={(e) => set({ hasWarranty: e.target.checked, ...(e.target.checked ? {} : { requiresSerial: false }) })}
                inputProps={{ 'aria-label': 'Has warranty' }}
              />
            )}
            label="Has warranty"
          />
        </Grid>
        <Grid item xs={6} sm={4}>
          <TextField
            fullWidth size="small" type="number" label="Warranty months" value={value.months} disabled={off}
            onChange={(e) => set({ months: e.target.value })} inputProps={{ min: 1, step: 1 }}
          />
        </Grid>
        <Grid item xs={6} sm={4}>
          <TextField
            select fullWidth size="small" label="Warranty by" value={value.type} disabled={off}
            onChange={(e) => set({ type: e.target.value })}
          >
            {WARRANTY_TYPES.map((t) => <MenuItem key={t.value} value={t.value}>{t.label}</MenuItem>)}
          </TextField>
        </Grid>
        <Grid item xs={12}>
          <FormControlLabel
            control={(
              <Switch
                checked={value.requiresSerial} disabled={off}
                onChange={(e) => set({ requiresSerial: e.target.checked })}
                inputProps={{ 'aria-label': 'Needs serial/IMEI at sale' }}
              />
            )}
            label="Needs serial/IMEI at sale (phones, electronics)"
          />
        </Grid>
      </Grid>
    </Box>
  );
};

export default ProductWarrantyFields;
