import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Stack, TextField, Typography,
} from '@mui/material';
import { Add as AddIcon, Close as CloseIcon } from '@mui/icons-material';
import { financeApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import {
  buildJournalPayload, emptyLine, journalProblem, lineTotals, money, monthRange, normalizeAccount,
} from './accountingData';

/**
 * Manual journal entry: date, description, two or more lines (each one account with a debit
 * or a credit). Saved as a draft, or saved and posted to the ledger at once.
 */
const JournalEntryDialog = ({ open, accounts = [], onClose, onSaved, api = financeApi }) => {
  const [date, setDate] = useState(monthRange().end);
  const [description, setDescription] = useState('');
  const [lines, setLines] = useState([emptyLine(), emptyLine()]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDate(monthRange().end); setDescription(''); setLines([emptyLine(), emptyLine()]); setError('');
  }, [open]);

  const options = useMemo(
    () => accounts.map(normalizeAccount).filter((a) => a.isActive).sort((x, y) => String(x.code).localeCompare(String(y.code))),
    [accounts],
  );

  const setLine = (i, key) => (e) => {
    const value = e.target.value;
    setLines((prev) => prev.map((l, k) => (k === i ? { ...l, [key]: value } : l)));
  };
  const removeLine = (i) => setLines((prev) => prev.filter((_, k) => k !== i));

  const totals = lineTotals(lines);
  const problem = journalProblem({ description, lines });

  const save = async (andPost) => {
    setSaving(true);
    setError('');
    try {
      const created = await api.createJournalEntry(buildJournalPayload({ date, description, lines }));
      if (andPost) await api.postJournalEntry(created.entry_uuid);
      onSaved();
    } catch (e) {
      setError(apiMessage(e, 'এন্ট্রি সংরক্ষণ করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>নতুন জার্নাল এন্ট্রি</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Stack spacing={2}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField type="date" label="তারিখ" value={date} InputLabelProps={{ shrink: true }} onChange={(e) => setDate(e.target.value)} />
            <TextField fullWidth label="বিবরণ" value={description} onChange={(e) => setDescription(e.target.value)} />
          </Stack>

          {lines.map((line, i) => {
            const n = i + 1;
            return (
              <Stack key={n} direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }}>
                <TextField select size="small" label={`লাইন ${n} অ্যাকাউন্ট`} value={line.accountId} SelectProps={{ native: true }}
                  InputLabelProps={{ shrink: true }} onChange={setLine(i, 'accountId')} sx={{ minWidth: 220, flex: 2 }}>
                  <option value="">অ্যাকাউন্ট বেছে নিন</option>
                  {options.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.displayName}</option>)}
                </TextField>
                <TextField size="small" type="number" label={`লাইন ${n} ডেবিট`} value={line.debit} inputProps={{ min: 0 }}
                  onChange={setLine(i, 'debit')} sx={{ flex: 1 }} />
                <TextField size="small" type="number" label={`লাইন ${n} ক্রেডিট`} value={line.credit} inputProps={{ min: 0 }}
                  onChange={setLine(i, 'credit')} sx={{ flex: 1 }} />
                <TextField size="small" label={`লাইন ${n} নোট`} value={line.description} onChange={setLine(i, 'description')} sx={{ flex: 1 }} />
                <IconButton size="small" aria-label={`লাইন ${n} সরান`} onClick={() => removeLine(i)} disabled={lines.length <= 2}>
                  <CloseIcon fontSize="small" />
                </IconButton>
              </Stack>
            );
          })}

          <Button size="small" startIcon={<AddIcon />} sx={{ alignSelf: 'flex-start' }}
            onClick={() => setLines((prev) => [...prev, emptyLine()])}>লাইন যোগ করুন</Button>

          <Typography data-testid="journal-totals" variant="body2">
            মোট ডেবিট {money(totals.debit)} · মোট ক্রেডিট {money(totals.credit)}
            {totals.difference !== 0 && ` · পার্থক্য ${money(Math.abs(totals.difference))}`}
          </Typography>
          {problem && <Alert severity="info">{problem}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>বাতিল</Button>
        <Button onClick={() => save(false)} disabled={Boolean(problem) || saving}>খসড়া সংরক্ষণ</Button>
        <Button variant="contained" onClick={() => save(true)} disabled={Boolean(problem) || saving}>সংরক্ষণ ও পোস্ট</Button>
      </DialogActions>
    </Dialog>
  );
};

export default JournalEntryDialog;
