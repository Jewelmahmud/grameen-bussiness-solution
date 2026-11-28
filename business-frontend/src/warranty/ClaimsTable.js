import React, { useState } from 'react';
import {
  Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Paper, Radio,
  RadioGroup, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { CLAIM_STATUS, RESOLUTION_TYPES, claimActions } from './warrantyData';

/** Finish a claim: how it was resolved, what it cost, notes. */
const CompleteDialog = ({ claim, onClose, onConfirm }) => {
  const [resolution, setResolution] = useState('');
  const [cost, setCost] = useState('');
  const [notes, setNotes] = useState('');
  const costOk = cost === '' || Number(cost) >= 0;

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Complete {claim.number}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" sx={{ mb: 1 }}>How was it resolved?</Typography>
        <RadioGroup row value={resolution} onChange={(e) => setResolution(e.target.value)}>
          {RESOLUTION_TYPES.map((r) => <FormControlLabel key={r.value} value={r.value} control={<Radio />} label={r.label} />)}
        </RadioGroup>
        <TextField
          fullWidth type="number" label="Cost (৳)" value={cost} margin="dense" inputProps={{ min: 0, step: '0.01' }}
          error={!costOk} onChange={(e) => setCost(e.target.value)}
        />
        <TextField fullWidth multiline minRows={2} label="Notes" value={notes} margin="dense" onChange={(e) => setNotes(e.target.value)} />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained" disabled={!resolution || !costOk}
          onClick={() => onConfirm({
            status: 'completed',
            resolution_type: resolution,
            ...(cost !== '' && { cost: Number(cost) }),
            ...(notes.trim() && { resolution_notes: notes.trim() }),
          })}
        >
          Complete claim
        </Button>
      </DialogActions>
    </Dialog>
  );
};

/** Claims with only the status moves the backend allows for each row. */
const ClaimsTable = ({ claims, onMove }) => {
  const [completing, setCompleting] = useState(null);
  const [failure, setFailure] = useState('');

  const move = async (claim, body) => {
    setFailure('');
    try {
      await onMove(claim.id, body);
    } catch (err) {
      setFailure(err?.response?.data?.message || 'Could not update the claim');
    }
  };

  if (!claims.length) {
    return <Typography color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>No claims yet.</Typography>;
  }

  return (
    <Box>
      {failure && <Alert severity="error" sx={{ mb: 1 }}>{failure}</Alert>}
      <Paper>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Claim</TableCell><TableCell>Product</TableCell><TableCell>Customer</TableCell>
                <TableCell>Problem</TableCell><TableCell>Status</TableCell><TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {claims.map((c) => {
                const s = CLAIM_STATUS[c.status] || { label: c.status, color: 'default' };
                return (
                  <TableRow key={c.id} data-testid="claim-row" hover>
                    <TableCell>
                      <Typography variant="body2" sx={{ fontWeight: 500 }}>{c.number}</Typography>
                      <Typography variant="caption" color="text.secondary">{c.date} · {c.invoice}</Typography>
                    </TableCell>
                    <TableCell>
                      {c.productName}
                      {(c.imei || c.serial) && <Typography variant="caption" display="block" color="text.secondary">{c.imei || c.serial}</Typography>}
                    </TableCell>
                    <TableCell>
                      {c.customerName || '—'}
                      {c.customerPhone && <Typography variant="caption" display="block" color="text.secondary">{c.customerPhone}</Typography>}
                    </TableCell>
                    <TableCell sx={{ maxWidth: 260, whiteSpace: 'pre-line' }}>{c.issue}</TableCell>
                    <TableCell>
                      <Chip size="small" label={s.label} color={s.color} />
                      {c.status === 'completed' && c.resolutionType && (
                        <Typography variant="caption" display="block" color="text.secondary">{`${c.resolutionType} · ৳${c.cost}`}</Typography>
                      )}
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                      {claimActions(c.status).map((a) => (
                        <Button
                          key={a.status} size="small" color={a.status === 'rejected' ? 'error' : 'primary'}
                          onClick={() => (a.status === 'completed' ? setCompleting(c) : move(c, { status: a.status }))}
                        >
                          {a.label}
                        </Button>
                      ))}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>
      {completing && (
        <CompleteDialog
          claim={completing}
          onClose={() => setCompleting(null)}
          onConfirm={async (body) => { const c = completing; setCompleting(null); await move(c, body); }}
        />
      )}
    </Box>
  );
};

export default ClaimsTable;
