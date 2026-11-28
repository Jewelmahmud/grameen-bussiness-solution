import React, { useEffect, useState } from 'react';
import {
  Alert, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, TextField, Typography,
} from '@mui/material';
import { CLAIM_TYPES, validityLabel } from './warrantyData';

/** Take an item in against a warranty. Expired warranties need "accept although expired" and a reason. */
const ClaimDialog = ({ open, warranty, onSubmit, onClose }) => {
  const [issue, setIssue] = useState('');
  const [type, setType] = useState('repair');
  const [override, setOverride] = useState(false);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState('');

  useEffect(() => {
    if (open) {
      setIssue(''); setType('repair'); setOverride(false); setNote(''); setFailure(''); setSaving(false);
    }
  }, [open, warranty?.id]);

  if (!warranty) return null;
  const expired = !warranty.valid;
  const ready = issue.trim() && (!expired || (override && note.trim()));

  const save = async () => {
    setSaving(true);
    setFailure('');
    const body = { issue_description: issue.trim(), claim_type: type };
    if (expired) Object.assign(body, { override_expired: true, notes: note.trim() });
    try {
      await onSubmit(warranty.id, body);
      onClose();
    } catch (err) {
      setFailure(err?.response?.data?.message || 'Could not save the claim');
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>New claim · {warranty.productName}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {`Invoice ${warranty.invoice} · sold ${warranty.saleDate} · ${validityLabel(warranty)}`}
        </Typography>
        {failure && <Alert severity="error" sx={{ mb: 2 }}>{failure}</Alert>}
        {expired && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            This warranty has expired. You can still take the item in as a goodwill repair.
          </Alert>
        )}
        <TextField
          fullWidth multiline minRows={3} label="Problem" value={issue} sx={{ mb: 2 }}
          onChange={(e) => setIssue(e.target.value)}
        />
        <TextField select fullWidth label="Claim type" value={type} onChange={(e) => setType(e.target.value)} sx={{ mb: 1 }}>
          {CLAIM_TYPES.map((t) => <MenuItem key={t.value} value={t.value}>{t.label}</MenuItem>)}
        </TextField>
        {expired && (
          <>
            <FormControlLabel
              control={<Checkbox checked={override} onChange={(e) => setOverride(e.target.checked)} />}
              label="Accept although expired"
            />
            {override && (
              <TextField fullWidth label="Reason" value={note} onChange={(e) => setNote(e.target.value)} />
            )}
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={!ready || saving}>Save claim</Button>
      </DialogActions>
    </Dialog>
  );
};

export default ClaimDialog;
