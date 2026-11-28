import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Paper, Stack, Table, TableBody, TableCell,
  TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { hrApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import ListExportButtons from '../components/ListExportButtons';
import { formatMoney, formatNumber, localDigits } from '../utils/format';
import { MONTHS, normalizeRun, normalizeSlip, todayInDhaka } from './hrData';

/** Monthly payroll runs: process a month once, then see each employee's days and pay. */
const PayrollRunsTab = ({ api = hrApi, today = todayInDhaka() }) => {
  const [runs, setRuns] = useState(null);
  const [runUuid, setRunUuid] = useState('');
  const [slips, setSlips] = useState([]);
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [month, setMonth] = useState(Number(today.slice(5, 7)));
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [refused, setRefused] = useState(false);

  const load = useCallback(async (select) => {
    try {
      const list = (await api.listPayrollRuns()) || [];
      const normalized = list.map(normalizeRun);
      setRuns(normalized);
      setRunUuid(select || normalized[0]?.uuid || '');
    } catch (e) {
      setRuns(null);
      setRefused(e?.response?.status === 403);
      setMessage({ severity: 'error', text: apiMessage(e, 'পে-রোল লোড করা যায়নি') });
    }
  }, [api]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    let active = true;
    setSlips([]);
    if (runUuid) {
      api.getPayrollItems(runUuid)
        .then((items) => { if (active) setSlips((items || []).map(normalizeSlip)); })
        .catch((e) => { if (active) setMessage({ severity: 'error', text: apiMessage(e, 'বেতনের তালিকা লোড করা যায়নি') }); });
    }
    return () => { active = false; };
  }, [api, runUuid]);

  const monthLabel = `${MONTHS[month - 1]} ${localDigits(year)}`;
  const process = async () => {
    setConfirming(false); setSaving(true); setMessage(null);
    try {
      const done = await api.processPayroll({ year, month });
      setMessage({ severity: 'success', text: `${monthLabel} মাসের পে-রোল প্রক্রিয়া হয়েছে` });
      await load(done?.run_uuid);
    } catch (e) {
      setMessage({ severity: 'error', text: apiMessage(e, 'পে-রোল প্রক্রিয়া করা যায়নি') });
    } finally {
      setSaving(false);
    }
  };

  const days = (s) => `${formatNumber(s.worked)}/${formatNumber(s.total)}`;
  const columns = [
    { label: 'কোড', value: (s) => s.code },
    { label: 'নাম', value: (s) => s.name },
    { label: 'উপস্থিত/কর্মদিবস', value: (s) => `${s.worked}/${s.total}`, text: days },
    { label: 'মূল বেতন', value: (s) => s.base, text: (s) => formatMoney(s.base) },
    { label: 'কাটা', value: (s) => s.deductions, text: (s) => formatMoney(s.deductions) },
    { label: 'প্রদেয়', value: (s) => s.net, text: (s) => formatMoney(s.net) },
  ];
  const run = (runs || []).find((r) => r.uuid === runUuid);

  return (
    <Stack spacing={2}>
      {message && <Alert severity={message.severity} onClose={() => setMessage(null)}>{message.text}</Alert>}

      {!refused && (
      <Paper sx={{ p: 2 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
          <TextField select size="small" label="মাস" value={month} SelectProps={{ native: true }}
            onChange={(e) => setMonth(Number(e.target.value))}>
            {MONTHS.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
          </TextField>
          <TextField type="number" size="small" label="বছর" value={year} inputProps={{ min: 2001, max: 2100 }}
            onChange={(e) => setYear(Number(e.target.value))} sx={{ width: 120 }} />
          <Button variant="contained" disabled={saving || !(year > 2000)} onClick={() => setConfirming(true)}>
            পে-রোল প্রক্রিয়া করুন
          </Button>
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          সব ব্যবসার সক্রিয় কর্মচারীর বেতন একসাথে হিসাব হয়, প্রত্যেকের ব্যবসার কর্মদিবস ও উপস্থিতি ধরে। এখানে টাকা পরিশোধ লেখা হয় না।
        </Typography>
      </Paper>
      )}

      {runs && runs.length === 0 && <Typography color="text.secondary">কোনো পে-রোল প্রক্রিয়া হয়নি</Typography>}

      {runs && runs.length > 0 && (
        <>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }} justifyContent="space-between">
            <TextField select size="small" label="প্রক্রিয়া হওয়া মাস" value={runUuid} SelectProps={{ native: true }}
              onChange={(e) => setRunUuid(e.target.value)} sx={{ minWidth: 220 }}>
              {runs.map((r) => <option key={r.uuid} value={r.uuid}>{`${r.label} · ${formatMoney(r.net)}`}</option>)}
            </TextField>
            <ListExportButtons title={`বেতন ${run?.label || ''}`.trim()} filename={`payroll-${run?.year}-${run?.month}`}
              columns={columns} rows={slips} />
          </Stack>
          <TableContainer component={Paper}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  {columns.map((c, i) => <TableCell key={c.label} align={i > 1 ? 'right' : 'left'}>{c.label}</TableCell>)}
                </TableRow>
              </TableHead>
              <TableBody>
                {slips.map((s) => (
                  <TableRow key={s.uuid}>
                    {columns.map((c, i) => <TableCell key={c.label} align={i > 1 ? 'right' : 'left'}>{(c.text || c.value)(s)}</TableCell>)}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      )}

      <Dialog open={confirming} onClose={() => setConfirming(false)} disableScrollLock>
        <DialogTitle>{monthLabel} মাসের পে-রোল</DialogTitle>
        <DialogContent>
          <Typography>এই মাসের পে-রোল একবার প্রক্রিয়া হলে আবার করা যাবে না। উপস্থিতি ঠিক আছে কিনা দেখে নিন।</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirming(false)}>বাতিল</Button>
          <Button variant="contained" onClick={process}>নিশ্চিত করুন</Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
};

export default PayrollRunsTab;
