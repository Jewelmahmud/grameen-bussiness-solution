import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Chip, Dialog, DialogActions, DialogContent,
  DialogTitle, Divider, Grid, MenuItem, Paper, Stack, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, TextField, ToggleButton, ToggleButtonGroup, Typography,
} from '@mui/material';
import { Add as AddIcon, Build as BuildIcon, Print as PrintIcon } from '@mui/icons-material';
import { warrantyApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { printHtmlDocument } from '../pos/thermalReceipt';
import { renderCode128Svg } from '../pos/barcodeLabels';
import { useOptionalBusiness } from '../business/BusinessContext';
import { JOB_MOVES, JOB_STATUS_OPTIONS, jobStatusInfo } from './repairJobData';
import { REPAIR_SLIP_FORMATS, buildRepairSlipHtml } from './repairSlip';

const money = (n) => `৳${Number(n || 0).toLocaleString('bn-BD')}`;
const bnNum = (n) => Number(n || 0).toLocaleString('bn-BD');

const RepairJobsTab = ({ api = warrantyApi, onPrintHtml = printHtmlDocument }) => {
  const businessCtx = useOptionalBusiness();
  const [jobs, setJobs] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [openCreate, setOpenCreate] = useState(false);
  const [editJob, setEditJob] = useState(null);
  const [slipJob, setSlipJob] = useState(null);
  const [slipFormat, setSlipFormat] = useState('a5');
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    customer_name: '', customer_phone: '', device_name: '', device_model: '',
    serial_or_imei: '', problem_description: '', technician_name: '',
    estimated_cost: '', advance_paid: '', promised_date: '',
  });

  const [editForm, setEditForm] = useState({
    status: 'received', diagnosis: '', technician_name: '', parts_cost: '0', labor_cost: '0',
  });

  const load = useCallback(async () => {
    setError('');
    try {
      const rows = await api.listJobs({
        status: statusFilter || undefined,
        search: search || undefined,
      });
      setJobs(Array.isArray(rows) ? rows : []);
    } catch (e) {
      setError(apiMessage(e, 'রিপেয়ার জব তালিকা লোড করা যায়নি'));
    }
  }, [api, statusFilter, search]);

  useEffect(() => { load(); }, [load]);

  const handleCreate = async () => {
    setError('');
    setSaving(true);
    try {
      await api.createJob({
        ...form,
        estimated_cost: Number(form.estimated_cost || 0),
        advance_paid: Number(form.advance_paid || 0),
        promised_date: form.promised_date || null,
      });
      setOpenCreate(false);
      setForm({
        customer_name: '', customer_phone: '', device_name: '', device_model: '',
        serial_or_imei: '', problem_description: '', technician_name: '',
        estimated_cost: '', advance_paid: '', promised_date: '',
      });
      await load();
    } catch (e) {
      setError(apiMessage(e, 'জব কার্ড তৈরি করা যায়নি'));
    } finally { setSaving(false); }
  };

  const openEdit = (job) => {
    setEditJob(job);
    setEditForm({
      status: job.status,
      diagnosis: job.diagnosis || '',
      technician_name: job.technician_name || '',
      parts_cost: String(job.parts_cost ?? 0),
      labor_cost: String(job.labor_cost ?? 0),
    });
  };

  const handleUpdate = async () => {
    if (!editJob) return;
    setError('');
    setSaving(true);
    try {
      await api.updateJob(editJob.job_uuid, {
        status: editForm.status,
        diagnosis: editForm.diagnosis,
        technician_name: editForm.technician_name,
        parts_cost: Number(editForm.parts_cost || 0),
        labor_cost: Number(editForm.labor_cost || 0),
      });
      setEditJob(null);
      await load();
    } catch (e) {
      setError(apiMessage(e, 'জব কার্ড হালনাগাদ করা যায়নি'));
    } finally { setSaving(false); }
  };

  const openCount = jobs.filter((j) => !['delivered', 'cancelled'].includes(j.status)).length;
  const readyCount = jobs.filter((j) => j.status === 'ready').length;
  const dueTotal = jobs.reduce((s, j) => s + Number(j.due_amount || 0), 0);

  return (
    <Box>
      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid item xs={12} sm={4}>
          <Card variant="outlined"><CardContent>
            <Typography variant="caption" color="text.secondary">চলমান জব</Typography>
            <Typography variant="h5" fontWeight={700}>{bnNum(openCount)}</Typography>
          </CardContent></Card>
        </Grid>
        <Grid item xs={12} sm={4}>
          <Card variant="outlined"><CardContent>
            <Typography variant="caption" color="text.secondary">ডেলিভারির জন্য প্রস্তুত</Typography>
            <Typography variant="h5" fontWeight={700} color="success.main">{bnNum(readyCount)}</Typography>
          </CardContent></Card>
        </Grid>
        <Grid item xs={12} sm={4}>
          <Card variant="outlined"><CardContent>
            <Typography variant="caption" color="text.secondary">বাকি সার্ভিস বিল</Typography>
            <Typography variant="h5" fontWeight={700}>{money(dueTotal)}</Typography>
          </CardContent></Card>
        </Grid>
      </Grid>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} justifyContent="space-between" sx={{ mb: 2 }}>
        <Stack direction="row" spacing={1.5} flexWrap="wrap">
          <TextField
            size="small"
            label="খুঁজুন (জব নং / মোবাইল / ডিভাইস)"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            sx={{ minWidth: 240 }}
          />
          <TextField
            select
            size="small"
            label="অবস্থা"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            sx={{ minWidth: 180 }}
          >
            <MenuItem value="">সব অবস্থা</MenuItem>
            {JOB_STATUS_OPTIONS.map((s) => <MenuItem key={s.value} value={s.value}>{s.label}</MenuItem>)}
          </TextField>
        </Stack>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setOpenCreate(true)}>
          নতুন জব কার্ড
        </Button>
      </Stack>

      <Paper variant="outlined">
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>জব নম্বর</TableCell>
                <TableCell>তারিখ</TableCell>
                <TableCell>গ্রাহক</TableCell>
                <TableCell>ডিভাইস</TableCell>
                <TableCell align="right">মোট বিল</TableCell>
                <TableCell align="right">বাকি</TableCell>
                <TableCell>অবস্থা</TableCell>
                <TableCell align="right">কার্যক্রম</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {jobs.length === 0 ? (
                <TableRow><TableCell colSpan={8} align="center">কোনো রিপেয়ার জব কার্ড নেই</TableCell></TableRow>
              ) : jobs.map((j) => {
                const st = jobStatusInfo(j.status);
                return (
                  <TableRow key={j.job_uuid} hover>
                    <TableCell>{j.job_number}</TableCell>
                    <TableCell>{j.received_date}</TableCell>
                    <TableCell>{`${j.customer_name} (${j.customer_phone})`}</TableCell>
                    <TableCell>{j.device_name}</TableCell>
                    <TableCell align="right">{money(j.total_cost)}</TableCell>
                    <TableCell align="right">{money(j.due_amount)}</TableCell>
                    <TableCell><Chip size="small" color={st.color} label={st.label} /></TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                        <Button size="small" startIcon={<BuildIcon />} onClick={() => openEdit(j)}>আপডেট</Button>
                        <Button size="small" startIcon={<PrintIcon />} onClick={() => setSlipJob(j)}>স্লিপ</Button>
                      </Stack>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      <Dialog open={openCreate} onClose={() => setOpenCreate(false)} maxWidth="sm" fullWidth>
        <DialogTitle>নতুন রিপেয়ার জব কার্ড</DialogTitle>
        <DialogContent dividers>
          <Grid container spacing={2} sx={{ mt: 0 }}>
            <Grid item xs={12} sm={6}>
              <TextField fullWidth required label="গ্রাহকের নাম" value={form.customer_name} onChange={(e) => setForm((f) => ({ ...f, customer_name: e.target.value }))} />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField fullWidth required label="মোবাইল নম্বর" value={form.customer_phone} onChange={(e) => setForm((f) => ({ ...f, customer_phone: e.target.value }))} />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField fullWidth required label="ডিভাইস / পণ্য" value={form.device_name} onChange={(e) => setForm((f) => ({ ...f, device_name: e.target.value }))} />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField fullWidth label="সিরিয়াল / IMEI" value={form.serial_or_imei} onChange={(e) => setForm((f) => ({ ...f, serial_or_imei: e.target.value }))} />
            </Grid>
            <Grid item xs={12}>
              <TextField fullWidth required multiline rows={2} label="সমস্যার বিবরণ" value={form.problem_description} onChange={(e) => setForm((f) => ({ ...f, problem_description: e.target.value }))} />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField fullWidth type="number" label="আনুমানিক খরচ (৳)" value={form.estimated_cost} onChange={(e) => setForm((f) => ({ ...f, estimated_cost: e.target.value }))} />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField fullWidth type="number" label="অগ্রিম (৳)" value={form.advance_paid} onChange={(e) => setForm((f) => ({ ...f, advance_paid: e.target.value }))} />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField fullWidth type="date" label="সম্ভাব্য তারিখ" InputLabelProps={{ shrink: true }} value={form.promised_date} onChange={(e) => setForm((f) => ({ ...f, promised_date: e.target.value }))} />
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpenCreate(false)}>বাতিল</Button>
          <Button variant="contained" onClick={handleCreate} disabled={saving}>জব কার্ড তৈরি করুন</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(editJob)} onClose={() => setEditJob(null)} maxWidth="sm" fullWidth>
        <DialogTitle>{`জব কার্ড আপডেট · ${editJob?.job_number || ''}`}</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2} sx={{ mt: 0.5 }}>
            <TextField
              select
              label="অবস্থা"
              value={editForm.status}
              onChange={(e) => setEditForm((f) => ({ ...f, status: e.target.value }))}
            >
              {[editJob?.status, ...(JOB_MOVES[editJob?.status] || [])].filter(Boolean).map((st) => (
                <MenuItem key={st} value={st}>{jobStatusInfo(st).label}</MenuItem>
              ))}
            </TextField>
            <TextField label="টেকনিশিয়ান" value={editForm.technician_name} onChange={(e) => setEditForm((f) => ({ ...f, technician_name: e.target.value }))} />
            <TextField multiline rows={2} label="ডায়াগনোসিস / কাজের বিবরণ" value={editForm.diagnosis} onChange={(e) => setEditForm((f) => ({ ...f, diagnosis: e.target.value }))} />
            <Grid container spacing={2}>
              <Grid item xs={6}>
                <TextField fullWidth type="number" label="পার্টস খরচ (৳)" value={editForm.parts_cost} onChange={(e) => setEditForm((f) => ({ ...f, parts_cost: e.target.value }))} />
              </Grid>
              <Grid item xs={6}>
                <TextField fullWidth type="number" label="সার্ভিস চার্জ (৳)" value={editForm.labor_cost} onChange={(e) => setEditForm((f) => ({ ...f, labor_cost: e.target.value }))} />
              </Grid>
            </Grid>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditJob(null)}>বাতিল</Button>
          <Button variant="contained" onClick={handleUpdate} disabled={saving}>হালনাগাদ করুন</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(slipJob)} onClose={() => setSlipJob(null)} maxWidth="sm" fullWidth>
        <DialogTitle>
          <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1}>
            <Typography variant="h6" fontWeight={700}>রিপেয়ার জব স্লিপ</Typography>
            <ToggleButtonGroup
              size="small"
              exclusive
              value={slipFormat}
              onChange={(_e, next) => { if (next) setSlipFormat(next); }}
              aria-label="স্লিপ ফরম্যাট"
            >
              {Object.values(REPAIR_SLIP_FORMATS).map((f) => (
                <ToggleButton key={f.id} value={f.id}>{f.label}</ToggleButton>
              ))}
            </ToggleButtonGroup>
          </Stack>
        </DialogTitle>
        <DialogContent dividers sx={{ bgcolor: 'grey.100', display: 'flex', justifyContent: 'center', py: 2.5 }}>
          {slipJob && (
            <Paper
              elevation={2}
              sx={{
                width: slipFormat === '80mm' ? 300 : '100%',
                p: 2.5,
                bgcolor: '#fff',
                transition: 'width 0.2s ease',
              }}
            >
              <Stack spacing={0.75}>
                <Box textAlign="center">
                  <Typography variant="subtitle1" fontWeight={700}>
                    {businessCtx?.activeBusiness?.business_name_bn
                      || businessCtx?.activeBusiness?.business_name_en
                      || 'গ্রামীণ সার্ভিস সেন্টার'}
                  </Typography>
                  <Typography variant="h6" fontWeight={700}>{slipJob.job_number}</Typography>
                  <Box
                    sx={{ maxWidth: 180, mx: 'auto', my: 0.5 }}
                    dangerouslySetInnerHTML={{
                      __html: renderCode128Svg(slipJob.job_number || '', { height: 28, showText: false }),
                    }}
                  />
                </Box>
                <Divider sx={{ borderStyle: 'dashed' }} />
                <Typography variant="body2">{`গ্রাহক: ${slipJob.customer_name} (${slipJob.customer_phone})`}</Typography>
                <Typography variant="body2">{`ডিভাইস: ${slipJob.device_name}${slipJob.device_model ? ` (${slipJob.device_model})` : ''}`}</Typography>
                {slipJob.serial_or_imei && (
                  <Typography variant="body2">{`সিরিয়াল / IMEI: ${slipJob.serial_or_imei}`}</Typography>
                )}
                <Typography variant="body2">{`সমস্যা: ${slipJob.problem_description}`}</Typography>
                {slipJob.diagnosis && (
                  <Typography variant="body2">{`ডায়াগনোসিস: ${slipJob.diagnosis}`}</Typography>
                )}
                {slipJob.promised_date && (
                  <Typography variant="body2">{`সম্ভাব্য ডেলিভারি: ${slipJob.promised_date}`}</Typography>
                )}
                <Divider sx={{ borderStyle: 'dashed' }} />
                <Typography variant="body2" fontWeight={700}>
                  {`মোট বিল: ${money(slipJob.total_cost)} · অগ্রিম: ${money(slipJob.advance_paid)} · বাকি: ${money(slipJob.due_amount)}`}
                </Typography>
              </Stack>
            </Paper>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSlipJob(null)}>বন্ধ করুন</Button>
          <Button
            variant="contained"
            startIcon={<PrintIcon />}
            onClick={() => onPrintHtml(buildRepairSlipHtml(slipJob, {
              format: slipFormat,
              business: businessCtx?.activeBusiness || null,
            }))}
          >
            স্লিপ প্রিন্ট করুন
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default RepairJobsTab;
