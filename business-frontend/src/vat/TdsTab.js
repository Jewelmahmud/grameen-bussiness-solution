import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { reportApi } from '../services/ErpApiService';

const fmtMoney = (n) => `৳${Number(n || 0).toLocaleString('bn-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const todayStr = () => new Date().toISOString().slice(0, 10);

const DEFAULT_SECTIONS = [
  { code: 'SEC_52', label: 'ধারা ৫২ — পণ্য সরবরাহ (৩%)', defaultRate: 3 },
  { code: 'SEC_52AA', label: 'ধারা ৫২এএ — সেবা প্রদান (১০%)', defaultRate: 10 },
  { code: 'SEC_53A', label: 'ধারা ৫৩এ — ভাড়া (৫%)', defaultRate: 5 },
  { code: 'SEC_53E', label: 'ধারা ৫৩ই — কমিশন (১০%)', defaultRate: 10 },
  { code: 'CUSTOM', label: 'অন্যান্য (Custom)', defaultRate: 0 },
];

const TdsTab = ({ api = reportApi }) => {
  const [data, setData] = useState({ summary: { total_tds: 0, deposited: 0, pending: 0 }, items: [], sections: DEFAULT_SECTIONS });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({
    section_code: 'SEC_52', party_type: 'supplier', party_name: '', party_tin: '',
    base_amount: '', tds_rate: '3', deduction_date: todayStr(), reference_number: '',
  });
  const [depTarget, setDepTarget] = useState(null);
  const [challanNo, setChallanNo] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await api.listTds();
      setData({
        summary: res?.summary || { total_tds: 0, deposited: 0, pending: 0 },
        items: Array.isArray(res?.items) ? res.items : [],
        sections: Array.isArray(res?.sections) && res.sections.length ? res.sections : DEFAULT_SECTIONS,
      });
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'TDS তালিকা লোড ব্যর্থ');
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async () => {
    setError('');
    try {
      await api.createTds({
        ...form,
        base_amount: Number(form.base_amount),
        tds_rate: Number(form.tds_rate),
      });
      setAddOpen(false);
      setNotice('TDS কর্তন সংরক্ষিত হয়েছে');
      setForm({
        section_code: 'SEC_52', party_type: 'supplier', party_name: '', party_tin: '',
        base_amount: '', tds_rate: '3', deduction_date: todayStr(), reference_number: '',
      });
      await load();
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'TDS সংরক্ষণ ব্যর্থ');
    }
  };

  const handleDeposit = async () => {
    if (!depTarget) return;
    setError('');
    try {
      await api.markDeposited(depTarget.tds_uuid, { challan_number: challanNo, deposited_date: todayStr() });
      setDepTarget(null);
      setChallanNo('');
      setNotice('ট্রেজারি চালান জমা আপডেট হয়েছে');
      await load();
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'জমা আপডেট ব্যর্থ');
    }
  };

  return (
    <Box>
      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}

      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid item xs={12} sm={4}>
          <Card variant="outlined"><CardContent>
            <Typography variant="caption" color="text.secondary">মোট TDS কর্তন</Typography>
            <Typography variant="h6" fontWeight={700}>{fmtMoney(data.summary.total_tds)}</Typography>
          </CardContent></Card>
        </Grid>
        <Grid item xs={12} sm={4}>
          <Card variant="outlined"><CardContent>
            <Typography variant="caption" color="text.secondary">সরকারি কোষাগারে জমা</Typography>
            <Typography variant="h6" fontWeight={700} color="success.main">{fmtMoney(data.summary.deposited)}</Typography>
          </CardContent></Card>
        </Grid>
        <Grid item xs={12} sm={4}>
          <Card variant="outlined"><CardContent>
            <Typography variant="caption" color="text.secondary">জমা বাকি (Pending)</Typography>
            <Typography variant="h6" fontWeight={700} color="warning.main">{fmtMoney(data.summary.pending)}</Typography>
          </CardContent></Card>
        </Grid>
      </Grid>

      <Card variant="outlined">
        <CardContent>
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
            <Typography variant="h6">উৎসে কর (TDS / Withholding Tax) রেজিস্টার</Typography>
            <Button variant="contained" onClick={() => setAddOpen(true)}>নতুন TDS কর্তন</Button>
          </Stack>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>সার্টিফিকেট নং</TableCell>
                <TableCell>তারিখ</TableCell>
                <TableCell>ধারা</TableCell>
                <TableCell>পার্টি ও TIN</TableCell>
                <TableCell align="right">মূল টাকা</TableCell>
                <TableCell align="right">হার (%)</TableCell>
                <TableCell align="right">TDS</TableCell>
                <TableCell>স্ট্যাটাস</TableCell>
                <TableCell align="right">অ্যাকশন</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.items.length === 0 ? (
                <TableRow><TableCell colSpan={9} align="center">কোনো TDS রেকর্ড নেই</TableCell></TableRow>
              ) : data.items.map((item) => (
                <TableRow key={item.tds_uuid}>
                  <TableCell>{item.certificate_number}</TableCell>
                  <TableCell>{item.deduction_date}</TableCell>
                  <TableCell>{item.section_code}</TableCell>
                  <TableCell>{item.party_name}{item.party_tin ? ` (${item.party_tin})` : ''}</TableCell>
                  <TableCell align="right">{fmtMoney(item.base_amount)}</TableCell>
                  <TableCell align="right">{item.tds_rate}%</TableCell>
                  <TableCell align="right"><strong>{fmtMoney(item.tds_amount)}</strong></TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={item.status === 'deposited' ? `জমা (${item.challan_number || ''})` : 'কর্তনকৃত'}
                      color={item.status === 'deposited' ? 'success' : 'warning'}
                    />
                  </TableCell>
                  <TableCell align="right">
                    {item.status !== 'deposited' && (
                      <Button size="small" variant="outlined" onClick={() => setDepTarget(item)}>চালান জমা</Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={addOpen} onClose={() => setAddOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>নতুন TDS কর্তন</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField
              select
              label="NBR ধারা"
              value={form.section_code}
              onChange={(e) => {
                const sec = data.sections.find((s) => s.code === e.target.value);
                setForm({ ...form, section_code: e.target.value, tds_rate: sec ? String(sec.defaultRate) : form.tds_rate });
              }}
            >
              {data.sections.map((s) => <MenuItem key={s.code} value={s.code}>{s.label}</MenuItem>)}
            </TextField>
            <TextField label="পার্টির নাম" value={form.party_name} onChange={(e) => setForm({ ...form, party_name: e.target.value })} />
            <TextField label="TIN নম্বর (ঐচ্ছিক)" value={form.party_tin} onChange={(e) => setForm({ ...form, party_tin: e.target.value })} />
            <TextField type="number" label="মূল পরিমাণ (৳)" value={form.base_amount} onChange={(e) => setForm({ ...form, base_amount: e.target.value })} />
            <TextField type="number" label="TDS হার (%)" value={form.tds_rate} onChange={(e) => setForm({ ...form, tds_rate: e.target.value })} />
            <TextField type="date" label="তারিখ" InputLabelProps={{ shrink: true }} value={form.deduction_date} onChange={(e) => setForm({ ...form, deduction_date: e.target.value })} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAddOpen(false)}>বাতিল</Button>
          <Button variant="contained" onClick={handleCreate}>সংরক্ষণ</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(depTarget)} onClose={() => setDepTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle>ট্রেজারি চালান জমা</DialogTitle>
        <DialogContent>
          <TextField
            fullWidth
            sx={{ mt: 1 }}
            label="চালান নম্বর (Treasury Challan No)"
            value={challanNo}
            onChange={(e) => setChallanNo(e.target.value)}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDepTarget(null)}>বাতিল</Button>
          <Button variant="contained" onClick={handleDeposit}>নিশ্চিত করুন</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default TdsTab;
