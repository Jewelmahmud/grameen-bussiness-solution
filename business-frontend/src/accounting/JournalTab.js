import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Paper, Stack, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { Add as AddIcon } from '@mui/icons-material';
import { financeApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import JournalEntryDialog from './JournalEntryDialog';
import {
  money, monthRange, normalizeEntry, referenceLabel, statusLabel,
} from './accountingData';

const STATUS_COLOR = { draft: 'warning', posted: 'success', cancelled: 'default' };

/** One entry with its lines; a draft can be posted or cancelled, a posted entry can be reversed. */
const EntryDetailDialog = ({ entryId, onClose, onChanged, api }) => {
  const [entry, setEntry] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revDate, setRevDate] = useState(monthRange().end);
  const [revReason, setRevReason] = useState('');

  useEffect(() => {
    if (!entryId) return;
    setEntry(null);
    setError('');
    setRevDate(monthRange().end);
    setRevReason('');
    api.getJournalEntry(entryId)
      .then((row) => setEntry(normalizeEntry(row)))
      .catch((e) => setError(apiMessage(e, 'এন্ট্রি লোড করা যায়নি')));
  }, [entryId, api]);

  const act = async (fn, fallback) => {
    setBusy(true);
    setError('');
    try {
      await fn(entryId);
      onChanged();
    } catch (e) {
      setError(apiMessage(e, fallback));
    } finally {
      setBusy(false);
    }
  };

  const cancel = () => {
    if (!window.confirm('এই খসড়া এন্ট্রিটি বাতিল করবেন?')) return;
    act(api.cancelJournalEntry, 'এন্ট্রি বাতিল করা যায়নি');
  };

  const reverse = () => {
    act(() => api.reverseJournalEntry(entryId, { entry_date: revDate, reason: revReason }), 'এন্ট্রি রিভার্স করা যায়নি');
  };

  const canReverse = entry && entry.status === 'posted' && entry.referenceType !== 'reversal' && !entry.isReversed;

  return (
    <Dialog open={Boolean(entryId)} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>
        {entry ? `${entry.number} · ${statusLabel(entry.status)}` : 'জার্নাল এন্ট্রি'}
        {entry && entry.isReversed && <Chip size="small" color="warning" label="রিভার্স হয়েছে" sx={{ ml: 1 }} />}
      </DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {entry && (
          <>
            <Typography variant="body2" sx={{ mb: 2 }}>
              {entry.date} · {entry.description} · {referenceLabel(entry.referenceType)}
              {entry.referenceNumber ? ` (${entry.referenceNumber})` : ''}
            </Typography>
            <TableContainer component={Paper} variant="outlined">
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>অ্যাকাউন্ট</TableCell><TableCell>নোট</TableCell>
                    <TableCell align="right">ডেবিট</TableCell><TableCell align="right">ক্রেডিট</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {entry.lines.map((l, i) => (
                    <TableRow key={`${l.accountId}-${i}`}>
                      <TableCell>{l.accountCode} {l.accountName}</TableCell>
                      <TableCell>{l.description}</TableCell>
                      <TableCell align="right">{l.debit ? money(l.debit) : ''}</TableCell>
                      <TableCell align="right">{l.credit ? money(l.credit) : ''}</TableCell>
                    </TableRow>
                  ))}
                  <TableRow>
                    <TableCell colSpan={2}><strong>মোট</strong></TableCell>
                    <TableCell align="right"><strong>{money(entry.debit)}</strong></TableCell>
                    <TableCell align="right"><strong>{money(entry.credit)}</strong></TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </TableContainer>
            {canReverse && (
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mt: 2 }}>
                <TextField type="date" size="small" label="রিভার্সের তারিখ" InputLabelProps={{ shrink: true }}
                  value={revDate} onChange={(e) => setRevDate(e.target.value)} />
                <TextField size="small" fullWidth label="রিভার্সের কারণ" value={revReason}
                  onChange={(e) => setRevReason(e.target.value)} />
              </Stack>
            )}
          </>
        )}
      </DialogContent>
      <DialogActions>
        {entry && entry.status === 'draft' && (
          <>
            <Button color="error" onClick={cancel} disabled={busy}>এন্ট্রি বাতিল করুন</Button>
            <Button variant="contained" onClick={() => act(api.postJournalEntry, 'এন্ট্রি পোস্ট করা যায়নি')} disabled={busy}>পোস্ট করুন</Button>
          </>
        )}
        {canReverse && (
          <Button color="warning" variant="outlined" onClick={reverse} disabled={busy}>রিভার্স এন্ট্রি করুন</Button>
        )}
        <Button onClick={onClose}>বন্ধ করুন</Button>
      </DialogActions>
    </Dialog>
  );
};

/** Journal: every entry (automatic and manual) for a date range, plus manual entries. */
const JournalTab = ({ api = financeApi }) => {
  const [range, setRange] = useState(monthRange());
  const [status, setStatus] = useState('');
  const [entries, setEntries] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await api.listJournalEntries({
        start_date: range.start, end_date: range.end, limit: 200, ...(status ? { status } : {}),
      });
      setEntries((Array.isArray(rows) ? rows : []).map(normalizeEntry));
    } catch (e) {
      setError(apiMessage(e, 'জার্নাল লোড করা যায়নি'));
    } finally {
      setLoading(false);
    }
  }, [api, range, status]);

  useEffect(() => { load(); }, [load]);

  const startAdding = async () => {
    setAdding(true);
    try {
      const rows = await api.listAccounts();
      setAccounts(Array.isArray(rows) ? rows : []);
    } catch (e) {
      setAccounts([]);
    }
  };

  return (
    <Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }} alignItems={{ sm: 'center' }}>
        <TextField type="date" size="small" label="শুরু" InputLabelProps={{ shrink: true }} value={range.start}
          onChange={(e) => setRange({ ...range, start: e.target.value })} />
        <TextField type="date" size="small" label="শেষ" InputLabelProps={{ shrink: true }} value={range.end}
          onChange={(e) => setRange({ ...range, end: e.target.value })} />
        <TextField select size="small" label="অবস্থা" value={status} SelectProps={{ native: true }} InputLabelProps={{ shrink: true }}
          onChange={(e) => setStatus(e.target.value)} sx={{ minWidth: 160 }}>
          <option value="">সব</option>
          <option value="draft">খসড়া</option>
          <option value="posted">পোস্ট হয়েছে</option>
          <option value="cancelled">বাতিল</option>
        </TextField>
        <Box sx={{ flex: 1 }} />
        <Button variant="contained" startIcon={<AddIcon />} onClick={startAdding}>নতুন এন্ট্রি</Button>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>নম্বর</TableCell><TableCell>তারিখ</TableCell><TableCell>বিবরণ</TableCell>
              <TableCell>উৎস</TableCell><TableCell>অবস্থা</TableCell><TableCell align="right">পরিমাণ</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {!loading && entries.length === 0 && (
              <TableRow><TableCell colSpan={6} align="center">এই সময়ে কোনো এন্ট্রি নেই</TableCell></TableRow>
            )}
            {entries.map((e) => (
              <TableRow key={e.id} hover sx={{ cursor: 'pointer' }} onClick={() => setOpenId(e.id)}>
                <TableCell>{e.number}</TableCell>
                <TableCell>{e.date}</TableCell>
                <TableCell>{e.description}</TableCell>
                <TableCell>{referenceLabel(e.referenceType)}</TableCell>
                <TableCell>
                  <Chip size="small" color={STATUS_COLOR[e.status] || 'default'} label={statusLabel(e.status)} />
                  {e.isReversed && <Chip size="small" color="warning" label="রিভার্স হয়েছে" sx={{ ml: 0.5 }} />}
                </TableCell>
                <TableCell align="right">{money(e.debit)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      <EntryDetailDialog entryId={openId} api={api} onClose={() => setOpenId(null)} onChanged={() => { setOpenId(null); load(); }} />
      <JournalEntryDialog open={adding} accounts={accounts} api={api} onClose={() => setAdding(false)}
        onSaved={() => { setAdding(false); load(); }} />
    </Box>
  );
};

export default JournalTab;
