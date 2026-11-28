import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Paper,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { Add as AddIcon, Edit as EditIcon, Refresh as RefreshIcon } from '@mui/icons-material';
import { businessApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { buildBranchPayload, normalizeBranch } from './branchAndSummaryData';

const BranchesTab = ({ api = businessApi }) => {
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', code: '', phone: '', address: '' });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.listBranches();
      const raw = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : []);
      setBranches(raw.map(normalizeBranch));
    } catch (err) {
      setError(apiMessage(err, 'শাখার তালিকা লোড করা যায়নি'));
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', code: '', phone: '', address: '' });
    setFormError('');
    setDialogOpen(true);
  };

  const openEdit = (branch) => {
    setEditing(branch);
    setForm({
      name: branch.name,
      code: branch.code,
      phone: branch.phone,
      address: branch.address,
    });
    setFormError('');
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      setFormError('শাখার নাম দিন');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const isEdit = Boolean(editing);
      const payload = buildBranchPayload({ ...form, isEdit });
      if (isEdit) {
        await api.updateBranch(editing.id, payload);
      } else {
        await api.createBranch(payload);
      }
      setDialogOpen(false);
      await load();
    } catch (err) {
      setFormError(apiMessage(err, editing ? 'শাখা হালনাগাদ করা যায়নি' : 'শাখা যোগ করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (branch) => {
    if (branch.isMain) return;
    setError('');
    try {
      await api.updateBranch(branch.id, { is_active: !branch.isActive });
      await load();
    } catch (err) {
      setError(apiMessage(err, 'শাখার অবস্থা পরিবর্তন করা যায়নি'));
    }
  };

  return (
    <Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2} sx={{ mb: 2 }}>
        <Box>
          <Typography variant="h6" fontWeight={700}>শাখা সমূহ</Typography>
          <Typography variant="body2" color="text.secondary">
            এই ব্যবসার সকল শাখা (শাখাগুলো একই হিসাব, গ্রাহক ও সরবরাহকারী শেয়ার করে)
          </Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" startIcon={<RefreshIcon />} onClick={load} disabled={loading}>
            রিফ্রেশ
          </Button>
          <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate}>
            নতুন শাখা
          </Button>
        </Stack>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>শাখার নাম</TableCell>
              <TableCell>কোড</TableCell>
              <TableCell>ফোন</TableCell>
              <TableCell>ঠিকানা</TableCell>
              <TableCell align="center">অবস্থা</TableCell>
              <TableCell align="right">কার্যক্রম</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={6} align="center" sx={{ py: 4 }}>
                  <CircularProgress size={26} />
                </TableCell>
              </TableRow>
            ) : branches.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                  কোনো শাখা পাওয়া যায়নি
                </TableCell>
              </TableRow>
            ) : (
              branches.map((branch) => (
                <TableRow key={branch.id} hover>
                  <TableCell sx={{ fontWeight: 600 }}>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <span>{branch.name}</span>
                      {branch.isMain && <Chip label="প্রধান" size="small" color="primary" variant="outlined" />}
                    </Stack>
                  </TableCell>
                  <TableCell>{branch.code || '-'}</TableCell>
                  <TableCell>{branch.phone || '-'}</TableCell>
                  <TableCell>{branch.address || '-'}</TableCell>
                  <TableCell align="center">
                    <Tooltip title={branch.isMain ? 'প্রধান শাখা নিষ্ক্রিয় করা যাবে না' : ''}>
                      <span>
                        <Switch
                          size="small"
                          checked={branch.isActive}
                          disabled={branch.isMain}
                          onChange={() => handleToggle(branch)}
                          inputProps={{ 'aria-label': `${branch.name} সক্রিয়` }}
                        />
                      </span>
                    </Tooltip>
                  </TableCell>
                  <TableCell align="right">
                    <IconButton size="small" aria-label="সম্পাদনা" onClick={() => openEdit(branch)}>
                      <EditIcon fontSize="small" />
                    </IconButton>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{editing ? 'শাখা সম্পাদনা' : 'নতুন শাখা'}</DialogTitle>
        <DialogContent dividers>
          {formError && <Alert severity="error" sx={{ mb: 2 }}>{formError}</Alert>}
          <Stack spacing={2} sx={{ mt: 0.5 }}>
            <TextField
              label="শাখার নাম"
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
            {!editing && (
              <TextField
                label="কোড (ঐচ্ছিক)"
                value={form.code}
                onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
              />
            )}
            <TextField
              label="ফোন"
              value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
            />
            <TextField
              label="ঠিকানা"
              multiline
              rows={2}
              value={form.address}
              onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>বাতিল</Button>
          <Button variant="contained" onClick={handleSave} disabled={!form.name.trim() || saving}>
            {editing ? 'সংরক্ষণ করুন' : 'শাখা যোগ করুন'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default BranchesTab;
