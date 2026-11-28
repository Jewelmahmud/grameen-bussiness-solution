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
  Avatar,
  CircularProgress,
} from '@mui/material';
import {
  Search as SearchIcon,
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  Label as BrandIcon,
} from '@mui/icons-material';
import { catalogApi } from '../../services/ErpApiService';

const BrandsPage = () => {
  const [brands, setBrands] = useState([]);
  const [filteredBrands, setFilteredBrands] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [openDialog, setOpenDialog] = useState(false);
  const [dialogMode, setDialogMode] = useState('add');
  const [selectedBrand, setSelectedBrand] = useState(null);
  const [formData, setFormData] = useState({ name: '', description: '', logo_url: '' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });

  const showSnackbar = (message, severity = 'success') =>
    setSnackbar({ open: true, message, severity });

  const normalizeBrand = (b) => ({
    brand_uuid: b.brand_uuid,
    name: b.name || '',
    description: b.description || '',
    logo_url: b.logo_url || null,
    productCount: b.product_count || 0,
    is_active: b.is_active !== false,
  });

  const fetchBrands = useCallback(async () => {
    setLoading(true);
    try {
      const data = await catalogApi.listBrands();
      const normalized = (Array.isArray(data) ? data : []).map(normalizeBrand);
      setBrands(normalized);
      setFilteredBrands(normalized);
    } catch (err) {
      showSnackbar(err.response?.data?.message || 'ব্র্যান্ড লোড করতে সমস্যা হয়েছে', 'error');
    } finally {
      setLoading(false);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { fetchBrands(); }, [fetchBrands]);

  useEffect(() => {
    const filtered = brands.filter(brand =>
      brand.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      brand.description.toLowerCase().includes(searchTerm.toLowerCase())
    );
    setFilteredBrands(filtered);
  }, [searchTerm, brands]);

  const handleAdd = () => {
    setSelectedBrand(null);
    setFormData({ name: '', description: '', logo_url: '' });
    setDialogMode('add');
    setOpenDialog(true);
  };

  const handleEdit = (brand) => {
    setSelectedBrand(brand);
    setFormData({ name: brand.name, description: brand.description, logo_url: brand.logo_url || '' });
    setDialogMode('edit');
    setOpenDialog(true);
  };

  const handleDelete = async (brandUuid) => {
    if (!window.confirm('আপনি কি এই ব্র্যান্ডটি মুছে ফেলতে চান?')) return;
    try {
      await catalogApi.deleteBrand(brandUuid);
      setBrands(prev => prev.filter(b => b.brand_uuid !== brandUuid));
      showSnackbar('ব্র্যান্ড সফলভাবে মুছে ফেলা হয়েছে');
    } catch (err) {
      showSnackbar(err.response?.data?.message || 'ব্র্যান্ড মুছতে সমস্যা হয়েছে', 'error');
    }
  };

  const handleSave = async () => {
    if (!formData.name.trim()) {
      showSnackbar('ব্র্যান্ডের নাম প্রয়োজন', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: formData.name,
        description: formData.description,
        logo_url: formData.logo_url || undefined,
      };
      if (dialogMode === 'add') {
        const created = await catalogApi.createBrand(payload);
        setBrands(prev => [normalizeBrand(created), ...prev]);
        showSnackbar('নতুন ব্র্যান্ড যোগ করা হয়েছে');
      } else {
        const updated = await catalogApi.updateBrand(selectedBrand.brand_uuid, payload);
        setBrands(prev =>
          prev.map(b => b.brand_uuid === selectedBrand.brand_uuid ? normalizeBrand(updated) : b)
        );
        showSnackbar('ব্র্যান্ড আপডেট করা হয়েছে');
      }
      setOpenDialog(false);
    } catch (err) {
      showSnackbar(err.response?.data?.message || 'ব্র্যান্ড সংরক্ষণ করতে সমস্যা হয়েছে', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box>
      <Box sx={{ mb: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
        <Typography variant="h4" sx={{ fontWeight: 600 }}>
          ব্র্যান্ড
        </Typography>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={handleAdd}
          sx={{
            background: 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
            '&:hover': { background: 'linear-gradient(135deg, #3e9bee 0%, #00d2ee 100%)' },
          }}
        >
          নতুন ব্র্যান্ড যোগ করুন
        </Button>
      </Box>

      <Paper sx={{ p: 2, mb: 3 }}>
        <TextField
          fullWidth
          placeholder="ব্র্যান্ডের নাম বা বর্ণনা দিয়ে খুঁজুন..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon />
              </InputAdornment>
            ),
          }}
        />
      </Paper>

      <Paper>
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow sx={{ bgcolor: 'grey.100' }}>
                <TableCell sx={{ fontWeight: 600 }}>লোগো</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>ব্র্যান্ডের নাম</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>বর্ণনা</TableCell>
                <TableCell align="center" sx={{ fontWeight: 600 }}>পণ্য সংখ্যা</TableCell>
                <TableCell align="center" sx={{ fontWeight: 600 }}>কার্যক্রম</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 4 }}>
                    <CircularProgress size={28} />
                  </TableCell>
                </TableRow>
              ) : filteredBrands.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 4 }}>
                    <Typography color="text.secondary">কোন ব্র্যান্ড পাওয়া যায়নি</Typography>
                  </TableCell>
                </TableRow>
              ) : (
                filteredBrands.map((brand) => (
                  <TableRow key={brand.brand_uuid} hover>
                    <TableCell>
                      <Avatar sx={{ bgcolor: 'primary.main' }}>
                        {brand.logo_url ? (
                          <img src={brand.logo_url} alt={brand.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          <BrandIcon />
                        )}
                      </Avatar>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" sx={{ fontWeight: 500 }}>
                        {brand.name}
                      </Typography>
                    </TableCell>
                    <TableCell>{brand.description}</TableCell>
                    <TableCell align="center">
                      <Chip label={brand.productCount} size="small" />
                    </TableCell>
                    <TableCell align="center">
                      <Box sx={{ display: 'flex', gap: 1, justifyContent: 'center' }}>
                        <Tooltip title="সম্পাদনা">
                          <IconButton size="small" color="primary" onClick={() => handleEdit(brand)}>
                            <EditIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="মুছুন">
                          <IconButton size="small" color="error" onClick={() => handleDelete(brand.brand_uuid)}>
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

      <Dialog open={openDialog} onClose={() => setOpenDialog(false)} maxWidth="sm" fullWidth>
        <DialogTitle>
          {dialogMode === 'add' ? 'নতুন ব্র্যান্ড যোগ করুন' : 'ব্র্যান্ড সম্পাদনা করুন'}
        </DialogTitle>
        <DialogContent>
          <Box sx={{ pt: 2 }}>
            <TextField
              fullWidth
              label="ব্র্যান্ডের নাম"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              margin="normal"
              required
            />
            <TextField
              fullWidth
              label="বর্ণনা"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              margin="normal"
              multiline
              rows={3}
            />
            <TextField
              fullWidth
              label="লোগো URL"
              value={formData.logo_url}
              onChange={(e) => setFormData({ ...formData, logo_url: e.target.value })}
              margin="normal"
              placeholder="https://example.com/logo.png"
            />
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpenDialog(false)}>বাতিল</Button>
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

export default BrandsPage;
