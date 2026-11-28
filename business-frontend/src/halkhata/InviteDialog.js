import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Stack, Switch,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField,
} from '@mui/material';
import { apiMessage } from '../purchasing/purchaseData';
import { money, normalizeDueRow } from './halkhataData';

const MAX_INVITES = 500;
// every customer, including those who owe nothing or have money held by the shop
const ALL_CUSTOMERS = { min_due: -999999999, limit: MAX_INVITES };

/** Choose which customers to invite; the server records each one's due at this moment. */
const InviteDialog = ({ open, event, onClose, onInvited, api }) => {
  const [customers, setCustomers] = useState([]);
  const [picked, setPicked] = useState([]);
  const [search, setSearch] = useState('');
  const [onlyDue, setOnlyDue] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    setPicked([]); setSearch(''); setOnlyDue(true); setError(''); setLoaded(false); setCustomers([]);
    api.listHalkhata(ALL_CUSTOMERS)
      .then((rows) => { if (alive) { setCustomers((Array.isArray(rows) ? rows : []).map(normalizeDueRow)); setLoaded(true); } })
      .catch((e) => { if (alive) setError(apiMessage(e, 'গ্রাহকের তালিকা লোড করা যায়নি')); });
    return () => { alive = false; };
  }, [open, api]);

  const invited = useMemo(() => new Set((event?.invitations || []).map((i) => i.user_uuid)), [event]);
  const term = search.trim().toLowerCase();
  const shown = customers.filter((c) => (!onlyDue || c.due > 0)
    && (!term || c.name.toLowerCase().includes(term) || c.phone.includes(term)));
  const selectable = shown.filter((c) => !invited.has(c.id)).map((c) => c.id);
  const allPicked = selectable.length > 0 && selectable.every((id) => picked.includes(id));
  const toggle = (id) => setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  const toggleAll = () => setPicked((list) => (allPicked
    ? list.filter((id) => !selectable.includes(id))
    : [...new Set([...list, ...selectable])]));

  const submit = async () => {
    setSaving(true);
    setError('');
    try {
      onInvited(await api.inviteToHalkhata(event.event_uuid, { customer_uuids: picked }));
    } catch (e) {
      setError(apiMessage(e, 'আমন্ত্রণ করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>গ্রাহক আমন্ত্রণ</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 1 }}>
          <TextField size="small" fullWidth label="খুঁজুন (নাম বা ফোন)" value={search} onChange={(e) => setSearch(e.target.value)} />
          <FormControlLabel sx={{ whiteSpace: 'nowrap' }} label="শুধু যাদের বাকি আছে"
            control={<Switch checked={onlyDue} onChange={(e) => setOnlyDue(e.target.checked)} />} />
        </Stack>
        <TableContainer sx={{ maxHeight: 360 }}>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell padding="checkbox">
                  <Checkbox size="small" inputProps={{ 'aria-label': 'সবাইকে বাছাই করুন' }} checked={allPicked}
                    disabled={selectable.length === 0} onChange={toggleAll} />
                </TableCell>
                <TableCell>গ্রাহক</TableCell><TableCell>ফোন</TableCell><TableCell align="right">বাকি</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loaded && shown.length === 0 && <TableRow><TableCell colSpan={4} align="center">কোনো গ্রাহক পাওয়া যায়নি</TableCell></TableRow>}
              {shown.map((c) => (
                <TableRow key={c.id}>
                  <TableCell padding="checkbox">
                    <Checkbox size="small" inputProps={{ 'aria-label': `বাছাই: ${c.name}` }}
                      checked={invited.has(c.id) || picked.includes(c.id)} disabled={invited.has(c.id)} onChange={() => toggle(c.id)} />
                  </TableCell>
                  <TableCell>{c.name} {invited.has(c.id) && <Chip size="small" label="আমন্ত্রিত" />}</TableCell>
                  <TableCell>{c.phone}</TableCell>
                  <TableCell align="right">{money(c.due)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
        {customers.length >= MAX_INVITES && (
          <Alert severity="info" sx={{ mt: 1 }}>প্রথম {MAX_INVITES.toLocaleString('bn-BD')} জন গ্রাহক দেখানো হচ্ছে।</Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>বাতিল</Button>
        <Button variant="contained" onClick={submit} disabled={picked.length === 0 || picked.length > MAX_INVITES || saving}>
          আমন্ত্রণ করুন ({picked.length.toLocaleString('bn-BD')})
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default InviteDialog;
