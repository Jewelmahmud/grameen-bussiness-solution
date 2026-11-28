import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  MenuItem,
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
  Typography,
} from '@mui/material';
import {
  Add as AddIcon,
  Delete as DeleteIcon,
  Edit as EditIcon,
  Refresh as RefreshIcon,
} from '@mui/icons-material';
import { staffApi } from '../services/ErpApiService';
import { useOptionalBusiness } from '../business/BusinessContext';
import { apiMessage } from '../purchasing/purchaseData';
import {
  STAFF_ROLES,
  buildStaffPayload,
  buildStaffUpdate,
  normalizeStaff,
  roleLabel,
} from './staffData';

const EMPTY_ADD = {
  phone: '',
  role: 'cashier',
  businessId: '',
  designation: '',
  firstName: '',
  lastName: '',
  email: '',
  password: '',
};

const RoleAndBusinessFields = ({ form, setForm, businesses }) => (
  <>
    <TextField
      select
      label="ভূমিকা"
      value={form.role}
      onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
      helperText={(STAFF_ROLES.find((r) => r.value === form.role) || {}).hint}
    >
      {STAFF_ROLES.map((r) => (
        <MenuItem key={r.value} value={r.value}>{r.label}</MenuItem>
      ))}
    </TextField>
    <TextField
      select
      label="ব্যবসা"
      value={form.businessId}
      onChange={(e) => setForm((f) => ({ ...f, businessId: e.target.value }))}
      helperText="নির্দিষ্ট ব্যবসা বেছে নিলে স্টাফ শুধু সেই ব্যবসাতেই কাজ করতে পারবে"
    >
      <MenuItem value="">সব ব্যবসা</MenuItem>
      {businesses.map((b) => (
        <MenuItem key={b.business_uuid} value={b.business_uuid}>{b.name}</MenuItem>
      ))}
    </TextField>
    <TextField
      label="পদবি (ঐচ্ছিক)"
      value={form.designation}
      onChange={(e) => setForm((f) => ({ ...f, designation: e.target.value }))}
    />
  </>
);

const StaffPage = ({ api = staffApi, businesses: businessesProp }) => {
  const ctx = useOptionalBusiness();
  const businesses = useMemo(
    () => businessesProp || (ctx && ctx.businesses) || [],
    [businessesProp, ctx]
  );
  const businessName = (id) => {
    if (!id) return 'সব ব্যবসা';
    const found = businesses.find((b) => b.business_uuid === id);
    return found ? found.name : '-';
  };

  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [addOpen, setAddOpen] = useState(false);
  const [addForm, setAddForm] = useState(EMPTY_ADD);
  const [lookup, setLookup] = useState(null); // null | { found, name }
  const [addError, setAddError] = useState('');
  const [busy, setBusy] = useState(false);

  const [editing, setEditing] = useState(null);
  const [editForm, setEditForm] = useState(EMPTY_ADD);
  const [editError, setEditError] = useState('');

  const [removing, setRemoving] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.listStaff();
      const raw = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : []);
      setStaff(raw.map(normalizeStaff));
    } catch (err) {
      setError(apiMessage(err, 'স্টাফের তালিকা লোড করা যায়নি'));
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const openAdd = () => {
    setAddForm(EMPTY_ADD);
    setLookup(null);
    setAddError('');
    setAddOpen(true);
  };

  const handleLookup = async () => {
    setBusy(true);
    setAddError('');
    try {
      const res = await api.lookupStaff(addForm.phone.trim());
      setLookup({ found: Boolean(res && res.found), name: (res && res.name) || '' });
    } catch (err) {
      setAddError(apiMessage(err, 'অনুসন্ধান করা যায়নি'));
    } finally {
      setBusy(false);
    }
  };

  const handleAdd = async () => {
    setBusy(true);
    setAddError('');
    try {
      const payload = buildStaffPayload(addForm);
      if (lookup && lookup.found) {
        delete payload.first_name;
        delete payload.last_name;
        delete payload.password;
        delete payload.email;
      }
      await api.addStaff(payload);
      setAddOpen(false);
      await load();
    } catch (err) {
      if (err?.response?.data?.needs) setLookup({ found: false, name: '' });
      setAddError(apiMessage(err, 'স্টাফ যোগ করা যায়নি'));
    } finally {
      setBusy(false);
    }
  };

  const openEdit = (member) => {
    setEditing(member);
    setEditForm({ ...EMPTY_ADD, role: member.role, businessId: member.businessId, designation: member.designation });
    setEditError('');
  };

  const handleEdit = async () => {
    setBusy(true);
    setEditError('');
    try {
      await api.updateStaff(editing.id, buildStaffUpdate(editForm));
      setEditing(null);
      await load();
    } catch (err) {
      setEditError(apiMessage(err, 'স্টাফের তথ্য হালনাগাদ করা যায়নি'));
    } finally {
      setBusy(false);
    }
  };

  const handleToggle = async (member) => {
    setError('');
    try {
      await api.updateStaff(member.id, { status: member.isActive ? 'suspended' : 'active' });
      await load();
    } catch (err) {
      setError(apiMessage(err, 'স্টাফের অবস্থা পরিবর্তন করা যায়নি'));
    }
  };

  const handleRemove = async () => {
    const member = removing;
    setRemoving(null);
    setError('');
    try {
      await api.removeStaff(member.id);
      await load();
    } catch (err) {
      setError(apiMessage(err, 'স্টাফ সরানো যায়নি'));
    }
  };

  const needsNewAccount = lookup && !lookup.found;
  const canAdd = Boolean(lookup)
    && (!needsNewAccount
      || (addForm.firstName.trim() && addForm.lastName.trim() && addForm.password));

  return (
    <Box sx={{ p: { xs: 1, md: 3 } }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2} sx={{ mb: 2 }}>
        <Box>
          <Typography variant="h5" fontWeight={700}>স্টাফ ও অনুমতি</Typography>
          <Typography variant="body2" color="text.secondary">
            ম্যানেজার, হিসাবরক্ষক, ক্যাশিয়ার ও স্টাফ যোগ করুন; ভূমিকা অনুযায়ী তারা শুধু অনুমোদিত কাজ করতে পারবে
          </Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" startIcon={<RefreshIcon />} onClick={load} disabled={loading}>
            রিফ্রেশ
          </Button>
          <Button variant="contained" startIcon={<AddIcon />} onClick={openAdd}>
            নতুন স্টাফ
          </Button>
        </Stack>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>নাম</TableCell>
              <TableCell>মোবাইল</TableCell>
              <TableCell>ভূমিকা</TableCell>
              <TableCell>ব্যবসা</TableCell>
              <TableCell>পদবি</TableCell>
              <TableCell align="center">অবস্থা</TableCell>
              <TableCell align="right">কার্যক্রম</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                  <CircularProgress size={26} />
                </TableCell>
              </TableRow>
            ) : staff.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                  এখনো কোনো স্টাফ যোগ করা হয়নি
                </TableCell>
              </TableRow>
            ) : (
              staff.map((m) => (
                <TableRow key={m.id} hover>
                  <TableCell sx={{ fontWeight: 600 }}>{m.name || '-'}</TableCell>
                  <TableCell>{m.phone || '-'}</TableCell>
                  <TableCell><Chip size="small" label={roleLabel(m.role)} color="primary" variant="outlined" /></TableCell>
                  <TableCell>{businessName(m.businessId)}</TableCell>
                  <TableCell>{m.designation || '-'}</TableCell>
                  <TableCell align="center">
                    <Stack direction="row" alignItems="center" justifyContent="center">
                      <Switch
                        size="small"
                        checked={m.isActive}
                        onChange={() => handleToggle(m)}
                        inputProps={{ 'aria-label': `${m.name} সক্রিয়`, role: 'switch' }}
                      />
                      {!m.isActive && <Chip size="small" label="স্থগিত" color="warning" />}
                    </Stack>
                  </TableCell>
                  <TableCell align="right">
                    <IconButton size="small" aria-label="সম্পাদনা" onClick={() => openEdit(m)}>
                      <EditIcon fontSize="small" />
                    </IconButton>
                    <IconButton size="small" aria-label="সরান" onClick={() => setRemoving(m)}>
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>

      {/* Add */}
      <Dialog open={addOpen} onClose={() => setAddOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>নতুন স্টাফ</DialogTitle>
        <DialogContent dividers>
          {addError && <Alert severity="error" sx={{ mb: 2 }}>{addError}</Alert>}
          <Stack spacing={2} sx={{ mt: 0.5 }}>
            <Stack direction="row" spacing={1}>
              <TextField
                fullWidth
                label="মোবাইল নম্বর"
                required
                value={addForm.phone}
                onChange={(e) => {
                  setAddForm((f) => ({ ...f, phone: e.target.value }));
                  setLookup(null);
                }}
              />
              <Button variant="outlined" onClick={handleLookup} disabled={!addForm.phone.trim() || busy}>
                খুঁজুন
              </Button>
            </Stack>
            {lookup && lookup.found && (
              <Alert severity="success">অ্যাকাউন্ট পাওয়া গেছে: {lookup.name || addForm.phone}</Alert>
            )}
            {needsNewAccount && (
              <>
                <Alert severity="info">এই নম্বরে অ্যাকাউন্ট নেই। নাম ও পাসওয়ার্ড দিয়ে নতুন অ্যাকাউন্ট তৈরি করুন।</Alert>
                <TextField
                  label="নামের প্রথম অংশ"
                  required
                  value={addForm.firstName}
                  onChange={(e) => setAddForm((f) => ({ ...f, firstName: e.target.value }))}
                />
                <TextField
                  label="নামের শেষ অংশ"
                  required
                  value={addForm.lastName}
                  onChange={(e) => setAddForm((f) => ({ ...f, lastName: e.target.value }))}
                />
                <TextField
                  label="ইমেইল (ঐচ্ছিক)"
                  value={addForm.email}
                  onChange={(e) => setAddForm((f) => ({ ...f, email: e.target.value }))}
                />
                <TextField
                  label="পাসওয়ার্ড"
                  type="password"
                  required
                  value={addForm.password}
                  onChange={(e) => setAddForm((f) => ({ ...f, password: e.target.value }))}
                />
              </>
            )}
            {lookup && <RoleAndBusinessFields form={addForm} setForm={setAddForm} businesses={businesses} />}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAddOpen(false)}>বাতিল</Button>
          <Button variant="contained" onClick={handleAdd} disabled={!canAdd || busy}>
            স্টাফ যোগ করুন
          </Button>
        </DialogActions>
      </Dialog>

      {/* Edit */}
      <Dialog open={Boolean(editing)} onClose={() => setEditing(null)} maxWidth="sm" fullWidth>
        <DialogTitle>স্টাফ সম্পাদনা{editing ? `: ${editing.name}` : ''}</DialogTitle>
        <DialogContent dividers>
          {editError && <Alert severity="error" sx={{ mb: 2 }}>{editError}</Alert>}
          <Stack spacing={2} sx={{ mt: 0.5 }}>
            <RoleAndBusinessFields form={editForm} setForm={setEditForm} businesses={businesses} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditing(null)}>বাতিল</Button>
          <Button variant="contained" onClick={handleEdit} disabled={busy}>
            সংরক্ষণ করুন
          </Button>
        </DialogActions>
      </Dialog>

      {/* Remove */}
      <Dialog open={Boolean(removing)} onClose={() => setRemoving(null)}>
        <DialogTitle>স্টাফ সরাবেন?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {removing ? `${removing.name} আর এই ব্যবসায় কাজ করতে পারবে না।` : ''}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRemoving(null)}>বাতিল</Button>
          <Button color="error" variant="contained" onClick={handleRemove}>হ্যাঁ, সরান</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default StaffPage;
