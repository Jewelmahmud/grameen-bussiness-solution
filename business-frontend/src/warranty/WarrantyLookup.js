import React, { useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Chip, CircularProgress, Grid, InputAdornment, Paper, TextField, Typography,
} from '@mui/material';
import { Search as SearchIcon, VerifiedUser as WarrantyIcon } from '@mui/icons-material';
import { warrantyApi } from '../services/ErpApiService';
import { useWarrantyLookup } from './useWarrantyLookup';
import { validityLabel, WARRANTY_TYPE_LABEL } from './warrantyData';

const Field = ({ label, children }) => (
  <Box>
    <Typography variant="caption" color="text.secondary">{label}</Typography>
    <Typography variant="body2" sx={{ fontWeight: 500 }}>{children || '—'}</Typography>
  </Box>
);

/** Counter search: one box for invoice, phone, serial or IMEI; one card per sold unit. */
const WarrantyLookup = ({ api = warrantyApi, onOpenClaim }) => {
  const [text, setText] = useState('');
  const { query, results, loading, error, searched, search } = useWarrantyLookup(api);

  const submit = (e) => {
    e.preventDefault();
    search(text);
  };

  return (
    <Box>
      <Paper component="form" onSubmit={submit} sx={{ p: 2, mb: 2, display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        <TextField
          fullWidth label="Invoice, phone, serial or IMEI" value={text} autoFocus
          onChange={(e) => setText(e.target.value)} sx={{ flex: 1, minWidth: 220 }}
          InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment> }}
        />
        <Button type="submit" variant="contained" disabled={loading || text.trim().length < 2}>Search</Button>
      </Paper>

      {loading && <Box sx={{ textAlign: 'center', py: 3 }}><CircularProgress /></Box>}
      {!loading && error && <Alert severity="error">Search failed. Check the connection and try again.</Alert>}
      {!loading && !error && searched && results.length === 0 && (
        <Alert severity="info">{`No warranty found for "${query}"`}</Alert>
      )}

      {!loading && results.length > 0 && (
        <Grid container spacing={2}>
          {results.map((w) => (
            <Grid item xs={12} md={6} key={w.id}>
              <Card data-testid="warranty-result" variant="outlined" sx={{ borderColor: w.valid ? 'success.light' : 'error.light' }}>
                <CardContent>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 1, mb: 1.5 }}>
                    <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                      <WarrantyIcon color={w.valid ? 'success' : 'disabled'} />
                      <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>{w.productName}</Typography>
                    </Box>
                    <Chip size="small" color={w.valid ? 'success' : 'error'} label={validityLabel(w)} />
                  </Box>
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                    {`${WARRANTY_TYPE_LABEL[w.type] || 'Warranty'} · ${w.periodMonths} months`}
                  </Typography>
                  <Grid container spacing={1.5}>
                    <Grid item xs={6}><Field label="Sold on">{w.saleDate}</Field></Grid>
                    <Grid item xs={6}><Field label="Valid until">{w.expiryDate}</Field></Grid>
                    <Grid item xs={6}><Field label="Invoice">{w.invoice}</Field></Grid>
                    <Grid item xs={6}><Field label={w.imei ? 'IMEI' : 'Serial'}>{w.imei || w.serial}</Field></Grid>
                    <Grid item xs={6}><Field label="Customer">{w.customerName}</Field></Grid>
                    <Grid item xs={6}><Field label="Phone">{w.customerPhone}</Field></Grid>
                  </Grid>
                  <Box sx={{ mt: 2, display: 'flex', justifyContent: 'flex-end' }}>
                    <Button variant={w.valid ? 'contained' : 'outlined'} size="small" onClick={() => onOpenClaim(w)}>
                      Open claim
                    </Button>
                  </Box>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}
    </Box>
  );
};

export default WarrantyLookup;
