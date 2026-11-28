import React, { useState, useEffect, useCallback } from 'react';
import {
  Box,
  Typography,
  Paper,
  TextField,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  InputAdornment,
  Snackbar,
  Alert,
  Tooltip,
  Chip,
  CircularProgress,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Grid,
} from '@mui/material';
import {
  Search as SearchIcon,
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  Refresh as RefreshIcon,
} from '@mui/icons-material';
import { catalogApi } from '../../services/ErpApiService';

const UNIT_TYPES = [
  { value: 'weight', label: 'ওজন' },
  { value: 'volume', label: 'আয়তন' },
  { value: 'length', label: 'দৈর্ঘ্য' },
  { value: 'count', label: 'সংখ্যা' },
  { value: 'time', label: 'সময়' },
  { value: 'area', label: 'ক্ষেত্রফল' },
  { value: 'other', label: 'অন্যান্য' },
];

const normalizeUnit = (u) => ({
  unit_uuid: u.unit_uuid,
  name: u.name || '',
  short_name_en: typeof u.short_name === 'object' ? (u.short_name?.en || '') : (u.short_name || ''),
  short_name_bn: typeof u.short_name === 'object' ? (u.short_name?.bn || '') : '',
  unit_type: u.unit_type || 'other',
  is_base_unit: u.is_base_unit || false,
  is_active: u.is_active !== false,
  product_count: u.product_count || 0,
});

const UnitsPage = () => {
  const [units, setUnits] = useState([]);
  const [filteredUnits, setFilteredUnits] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [openDialog, setOpenDialog] = useState(false);
  const [dialogMode, setDialogMode] = useState('add');
  const [selectedUnit, setSelectedUnit] = useState(null);
  const [formData, setFormData] = useState({
    name: '',
    short_name_en: '',
    short_name_bn: '',
    unit_type: 'count',
    is_base_unit: 'false',
  });
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });

  const showSnackbar = (message, severity = 'success') =>
    setSnackbar({ open: true, message, severity });

  const fetchUnits = useCallback(async () => {
    setLoading(true);
    try {
      const data = await catalogApi.listUnits();
      const normalized = (Array.isArray(data) ? data : []).map(normalizeUnit);
      setUnits(normalized);
      setFilteredUnits(normalized);
    } catch (err) {
      showSnackbar(err.response?.data?.message || 'ইউনিট লোড করতে সমস্যা হয়েছে', 'error');
      setUnits([]);
      setFilteredUnits([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchUnits(); }, [fetchUnits]);

  useEffect(() => {
    const q = searchTerm.toLowerCase();
    setFilteredUnits(
      q
        ? units.filter(
            (u) =>
              u.name.toLowerCase().includes(q) ||
              u.short_name_en.toLowerCase().includes(q) ||
              u.short_name_bn.toLowerCase().includes(q)
          )
        : units
    );
  }, [searchTerm, units]);

  const openAdd = () => {
    setSelectedUnit(null);
    setFormData({ name: '', short_name_en: '', short_name_bn: '', unit_type: 'count', is_base_unit: 'false' });
    setDialogMode('add');
    setOpenDialog(true);
  };

  const openEdit = (unit) => {
    setSelectedUnit(unit);
    setFormData({
      name: unit.name,
      short_name_en: unit.short_name_en,
      short_name_bn: unit.short_name_bn,
      unit_type: unit.unit_type,
      is_base_unit: unit.is_base_unit ? 'true' : 'false',
    });
    setDialogMode('edit');
    setOpenDialog(true);
  };

  const handleDelete = async (unitUuid) => {
    if (!window.confirm('আপনি কি এই ইউনিটটি মুছে ফেলতে চান?')) return;
    try {
      await catalogApi.deleteUnit(unitUuid);
      setUnits((prev) => prev.filter((u) => u.unit_uuid !== unitUuid));
      showSnackbar('ইউনিট সফলভাবে মুছে ফেলা হয়েছে');
    } catch (err) {
      showSnackbar(err.response?.data?.message || 'ইউনিট মুছতে সমস্যা হয়েছে', 'error');
    }
  };

  const handleSave = async () => {
    if (!formData.name.trim() || !formData.short_name_en.trim()) {
      showSnackbar('ইউনিটের নাম এবং ইংরেজি সংক্ষিপ্ত নাম প্রয়োজন', 'error');
      return;
    }
    setSaving(true);
    const payload = {
      name: formData.name.trim(),
      short_name: { en: formData.short_name_en.trim(), bn: formData.short_name_bn.trim() || formData.short_name_en.trim() },
      unit_type: formData.unit_type,
      is_base_unit: formData.is_base_unit,
    };
    try {
      if (dialogMode === 'add') {
        const created = await catalogApi.createUnit(payload);
        setUnits((prev) => [normalizeUnit(created), ...prev]);
        showSnackbar('নতুন ইউনিট সফলভাবে যোগ করা হয়েছে');
      } else {
        const updated = await catalogApi.updateUnit(selectedUnit.unit_uuid, payload);
        setUnits((prev) => prev.map((u) => (u.unit_uuid === selectedUnit.unit_uuid ? normalizeUnit(updated) : u)));
        showSnackbar('ইউনিট সফলভাবে আপডেট করা হয়েছে');
      }
      setOpenDialog(false);
    } catch (err) {
      showSnackbar(err.response?.data?.message || 'ইউনিট সংরক্ষণ করতে সমস্যা হয়েছে', 'error');
    } finally {
      setSaving(false);
    }
  };

  const unitTypeLabel = (type) => UNIT_TYPES.find((t) => t.value === type)?.label || type;

  return (
    <Box>
      <Box sx={{ mb: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
        <Typography variant="h4" sx={{ fontWeight: 600 }}>ইউনিট সমূহ</Typography>
        <Box sx={{ display: 'flex', gap: 2 }}>
          <Button variant="outlined" startIcon={<RefreshIcon />} onClick={fetchUnits} disabled={loading}>
            রিফ্রেশ
          </Button>
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={openAdd}
            sx={{
              background: 'linear-gradient(135deg, #fa709a 0%, #fee140 100%)',
              '&:hover': { background: 'linear-gradient(135deg, #ea609a 0%, #eed130 100%)' },
            }}
          >
            নতুন ইউনিট যোগ করুন
          </Button>
        </Box>
      </Box>

      <Paper sx={{ p: 2, mb: 3 }}>
        <TextField
          fullWidth
          placeholder="ইউনিটের নাম বা সংক্ষিপ্ত নাম দিয়ে খুঁজুন..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment> }}
        />
      </Paper>

      <Paper>
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow sx={{ bgcolor: 'grey.100' }}>
                <TableCell sx={{ fontWeight: 600 }}>ইউনিটের নাম</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>সংক্ষিপ্ত নাম (EN/BN)</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>প্রকার</TableCell>
                <TableCell align="center" sx={{ fontWeight: 600 }}>ভিত্তি ইউনিট</TableCell>
                <TableCell align="center" sx={{ fontWeight: 600 }}>কার্যক্রম</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 4 }}>
                    <CircularProgress />
                    <Typography sx={{ mt: 2 }} color="text.secondary">ইউনিট লোড হচ্ছে...</Typography>
                  </TableCell>
                </TableRow>
              ) : filteredUnits.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 4 }}>
                    <Typography color="text.secondary">
                      {searchTerm ? 'কোন মিল পাওয়া যায়নি' : 'কোন ইউনিট পাওয়া যায়নি'}
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                filteredUnits.map((unit) => (
                  <TableRow key={unit.unit_uuid} hover>
                    <TableCell>
                      <Typography variant="body2" sx={{ fontWeight: 500 }}>{unit.name}</Typography>
                    </TableCell>
                    <TableCell>
                      <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
                        <Chip label={unit.short_name_en} size="small" variant="outlined" />
                        {unit.short_name_bn && unit.short_name_bn !== unit.short_name_en && (
                          <Chip label={unit.short_name_bn} size="small" />
                        )}
                      </Box>
                    </TableCell>
                    <TableCell>{unitTypeLabel(unit.unit_type)}</TableCell>
                    <TableCell align="center">
                      {unit.is_base_unit
                        ? <Chip label="হ্যাঁ" color="success" size="small" />
                        : <Chip label="না" size="small" variant="outlined" />}
                    </TableCell>
                    <TableCell align="center">
                      <Box sx={{ display: 'flex', gap: 1, justifyContent: 'center' }}>
                        <Tooltip title="সম্পাদনা">
                          <IconButton size="small" color="primary" onClick={() => openEdit(unit)}>
                            <EditIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="মুছুন">
                          <IconButton size="small" color="error" onClick={() => handleDelete(unit.unit_uuid)}>
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </Box>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      {/* Add/Edit Dialog */}
      <Dialog open={openDialog} onClose={() => setOpenDialog(false)} maxWidth="sm" fullWidth>
        <DialogTitle>
          {dialogMode === 'add' ? 'নতুন ইউনিট যোগ করুন' : 'ইউনিট সম্পাদনা করুন'}
        </DialogTitle>
        <DialogContent>
          <Box sx={{ pt: 2 }}>
            <TextField
              fullWidth
              label="ইউনিট নাম"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              margin="normal"
              required
              placeholder="যেমন: কিলোগ্রাম"
            />
            <Grid container spacing={2} sx={{ mt: 0 }}>
              <Grid item xs={6}>
                <TextField
                  fullWidth
                  label="সংক্ষিপ্ত নাম (ইংরেজি)"
                  value={formData.short_name_en}
                  onChange={(e) => setFormData({ ...formData, short_name_en: e.target.value })}
                  required
                  placeholder="যেমন: kg"
                  inputProps={{ maxLength: 10 }}
                />
              </Grid>
              <Grid item xs={6}>
                <TextField
                  fullWidth
                  label="সংক্ষিপ্ত নাম (বাংলা)"
                  value={formData.short_name_bn}
                  onChange={(e) => setFormData({ ...formData, short_name_bn: e.target.value })}
                  placeholder="যেমন: কেজি"
                  inputProps={{ maxLength: 10 }}
                />
              </Grid>
            </Grid>
            <FormControl fullWidth margin="normal">
              <InputLabel>ইউনিটের প্রকার</InputLabel>
              <Select
                value={formData.unit_type}
                label="ইউনিটের প্রকার"
                onChange={(e) => setFormData({ ...formData, unit_type: e.target.value })}
              >
                {UNIT_TYPES.map((t) => (
                  <MenuItem key={t.value} value={t.value}>{t.label}</MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl fullWidth margin="normal">
              <InputLabel>ভিত্তি ইউনিট</InputLabel>
              <Select
                value={formData.is_base_unit}
                label="ভিত্তি ইউনিট"
                onChange={(e) => setFormData({ ...formData, is_base_unit: e.target.value })}
              >
                <MenuItem value="true">হ্যাঁ</MenuItem>
                <MenuItem value="false">না</MenuItem>
              </Select>
            </FormControl>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpenDialog(false)} disabled={saving}>বাতিল</Button>
          <Button onClick={handleSave} variant="contained" color="primary" disabled={saving}>
            {saving ? <CircularProgress size={20} /> : 'সংরক্ষণ করুন'}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={() => setSnackbar({ ...snackbar, open: false })}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert onClose={() => setSnackbar({ ...snackbar, open: false })} severity={snackbar.severity}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};

export default UnitsPage;

