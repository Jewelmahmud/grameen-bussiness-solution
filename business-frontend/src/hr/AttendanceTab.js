import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Button, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { hrApi, businessSettingsApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import ListExportButtons from '../components/ListExportButtons';
import { formatDate, formatNumber } from '../utils/format';
import { ATTENDANCE_OPTIONS, attendanceRows, offDayNote, statusLabel, todayInDhaka } from './hrData';

/** One day's attendance of the active business's employees. */
const AttendanceTab = ({ api = hrApi, settingsApi = businessSettingsApi, today = todayInDhaka() }) => {
  const [date, setDate] = useState(today);
  const [rows, setRows] = useState(null);
  const [chosen, setChosen] = useState({});
  const [settings, setSettings] = useState(null);
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!date) return;
    try {
      const [employees, records] = await Promise.all([
        api.listEmployees({ status: 'active', limit: 500 }),
        api.listAttendance({ start_date: date, end_date: date, limit: 500 }),
      ]);
      setRows(attendanceRows(employees, records));
    } catch (e) {
      setRows([]);
      setMessage({ severity: 'error', text: apiMessage(e, 'উপস্থিতি লোড করা যায়নি') });
    }
  }, [api, date]);

  useEffect(() => { setRows(null); setChosen({}); load(); }, [load]);
  // The day-off note is a help only: without it the screen still works.
  useEffect(() => { settingsApi.get().then(setSettings).catch(() => setSettings(null)); }, [settingsApi]);

  const valueOf = (row) => chosen[row.employeeUuid] ?? row.saved;
  const changed = (rows || []).filter((row) => valueOf(row) && valueOf(row) !== row.saved);

  const markRest = () => setChosen((current) => {
    const next = { ...current };
    (rows || []).forEach((row) => { if (!(next[row.employeeUuid] ?? row.saved)) next[row.employeeUuid] = 'present'; });
    return next;
  });

  const save = async () => {
    setSaving(true); setMessage(null);
    let done = 0;
    try {
      for (const row of changed) {
        // eslint-disable-next-line no-await-in-loop
        await api.markAttendance({ employee_uuid: row.employeeUuid, attendance_date: date, status: valueOf(row) });
        done += 1;
      }
      setMessage({ severity: 'success', text: `${formatNumber(done)} জনের উপস্থিতি সংরক্ষিত হয়েছে` });
      setChosen({});
      await load();
    } catch (e) {
      setMessage({ severity: 'error', text: apiMessage(e, 'উপস্থিতি সংরক্ষণ করা যায়নি') });
    } finally {
      setSaving(false);
    }
  };

  const dayOff = offDayNote(date, settings);
  const columns = [
    { label: 'কোড', value: (r) => r.code },
    { label: 'নাম', value: (r) => r.name },
    { label: 'উপস্থিতি', value: (r) => statusLabel(r.saved) },
  ];

  return (
    <Stack spacing={2}>
      {message && <Alert severity={message.severity} onClose={() => setMessage(null)}>{message.text}</Alert>}
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }} justifyContent="space-between">
        <TextField type="date" size="small" label="তারিখ" InputLabelProps={{ shrink: true }} value={date}
          onChange={(e) => setDate(e.target.value)} />
        <ListExportButtons title="উপস্থিতি" subtitle={formatDate(date)} filename={`attendance-${date}`} columns={columns} rows={rows || []} />
      </Stack>
      {dayOff && <Alert severity="info">{dayOff} — বেতনের কর্মদিবসে এই দিন ধরা হয় না।</Alert>}
      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow><TableCell>কোড</TableCell><TableCell>নাম</TableCell><TableCell>উপস্থিতি</TableCell></TableRow>
          </TableHead>
          <TableBody>
            {(rows || []).map((row) => (
              <TableRow key={row.employeeUuid}>
                <TableCell>{row.code}</TableCell>
                <TableCell>{row.name}</TableCell>
                <TableCell>
                  <TextField select size="small" value={valueOf(row)} SelectProps={{ native: true }}
                    inputProps={{ 'aria-label': `অবস্থা: ${row.name}` }} sx={{ minWidth: 180 }}
                    onChange={(e) => setChosen((c) => ({ ...c, [row.employeeUuid]: e.target.value }))}>
                    <option value="" disabled>লেখা হয়নি</option>
                    {row.saved && !ATTENDANCE_OPTIONS.some((o) => o.value === row.saved) && (
                      <option value={row.saved}>{statusLabel(row.saved)}</option>
                    )}
                    {ATTENDANCE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </TextField>
                </TableCell>
              </TableRow>
            ))}
            {rows && rows.length === 0 && (
              <TableRow><TableCell colSpan={3}><Typography color="text.secondary">কোনো সক্রিয় কর্মচারী নেই</Typography></TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>
      <Stack direction="row" spacing={1.5}>
        <Button variant="outlined" onClick={markRest} disabled={saving || !rows?.length}>বাকিদের উপস্থিত দিন</Button>
        <Button variant="contained" onClick={save} disabled={saving || changed.length === 0}>সংরক্ষণ করুন</Button>
      </Stack>
    </Stack>
  );
};

export default AttendanceTab;
