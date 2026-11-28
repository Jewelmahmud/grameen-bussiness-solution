import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Chip, CircularProgress, Paper, Tab, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Tabs, Typography,
} from '@mui/material';
import { warrantyApi } from '../../services/ErpApiService';
import WarrantyLookup from '../../warranty/WarrantyLookup';
import ClaimDialog from '../../warranty/ClaimDialog';
import ClaimsTable from '../../warranty/ClaimsTable';
import { useClaims } from '../../warranty/useClaims';
import { normalizeWarranty, validityLabel } from '../../warranty/warrantyData';
import RepairJobsTab from '../../warranty/RepairJobsTab';

const EXPIRING_DAYS = 30;

/** Active warranties ending within the next 30 days (to remind customers / plan stock). */
const ExpiringSoon = ({ api }) => {
  const [state, setState] = useState({ rows: [], loading: true, error: null });

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const rows = await api.list({ status: 'active', expiring_within_days: EXPIRING_DAYS });
      setState({ rows: (rows || []).map(normalizeWarranty), loading: false, error: null });
    } catch (error) {
      setState({ rows: [], loading: false, error });
    }
  }, [api]);

  useEffect(() => { load(); }, [load]);

  if (state.loading) return <Box sx={{ textAlign: 'center', py: 3 }}><CircularProgress /></Box>;
  if (state.error) return <Alert severity="error">Could not load warranties.</Alert>;
  if (!state.rows.length) {
    return <Typography color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>{`No warranty ends in the next ${EXPIRING_DAYS} days.`}</Typography>;
  }
  return (
    <Paper>
      <TableContainer>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Product</TableCell><TableCell>IMEI / Serial</TableCell><TableCell>Customer</TableCell>
              <TableCell>Invoice</TableCell><TableCell>Valid until</TableCell><TableCell>Status</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {state.rows.map((w) => (
              <TableRow key={w.id} hover>
                <TableCell>{w.productName}</TableCell>
                <TableCell>{w.imei || w.serial || '—'}</TableCell>
                <TableCell>{w.customerName || '—'}{w.customerPhone && ` · ${w.customerPhone}`}</TableCell>
                <TableCell>{w.invoice}</TableCell>
                <TableCell>{w.expiryDate}</TableCell>
                <TableCell><Chip size="small" color={w.valid ? 'warning' : 'error'} label={validityLabel(w)} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Paper>
  );
};

/**
 * Warranty: look up a sold unit at the counter (invoice, phone, serial or IMEI), see the sale date
 * and whether the company / shop warranty is still valid, take the item in as a claim, and track claims.
 */
const WarrantyPage = ({ api = warrantyApi }) => {
  const [tab, setTab] = useState('claims');
  const [claimFor, setClaimFor] = useState(null);
  const claims = useClaims(api);

  return (
    <Box>
      <Box sx={{ mb: 3 }}>
        <Typography variant="h4" sx={{ fontWeight: 600 }}>Warranty</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          Find a sold item by invoice number, customer phone, serial or IMEI
        </Typography>
      </Box>

      <WarrantyLookup api={api} onOpenClaim={setClaimFor} />

      <Tabs value={tab} onChange={(e, v) => setTab(v)} sx={{ mt: 4, mb: 2 }}>
        <Tab value="claims" label="Claims" />
        <Tab value="expiring" label="Expiring soon" />
        <Tab value="jobs" label="রিপেয়ার জব কার্ড" />
      </Tabs>

      {tab === 'claims' && (
        claims.loading ? <Box sx={{ textAlign: 'center', py: 3 }}><CircularProgress /></Box>
          : claims.error ? <Alert severity="error">Could not load claims.</Alert>
            : <ClaimsTable claims={claims.claims} onMove={claims.move} />
      )}
      {tab === 'expiring' && <ExpiringSoon api={api} />}
      {tab === 'jobs' && <RepairJobsTab api={api} />}

      <ClaimDialog
        open={Boolean(claimFor)}
        warranty={claimFor}
        onSubmit={async (id, body) => { await claims.create(id, body); setTab('claims'); }}
        onClose={() => setClaimFor(null)}
      />
    </Box>
  );
};

export default WarrantyPage;
