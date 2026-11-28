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
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  CircularProgress,
} from '@mui/material';
import {
  Search as SearchIcon,
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  SubdirectoryArrowRight as SubCategoryIcon,
  Folder as FolderIcon,
} from '@mui/icons-material';
import { catalogApi } from '../../services/ErpApiService';

const CategoriesPage = () => {
  const [categories, setCategories] = useState([]);
  const [filteredCategories, setFilteredCategories] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [openDialog, setOpenDialog] = useState(false);
  const [dialogMode, setDialogMode] = useState('add');
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [formData, setFormData] = useState({ name: '', description: '', color: '#4CAF50', parent_uuid: '' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });

  const showSnackbar = (message, severity = 'success') =>
    setSnackbar({ open: true, message, severity });

  const normalizeCategory = (c) => ({
    id: c.category_uuid,
    category_uuid: c.category_uuid,
    name: c.name || '',
    description: c.description || '',
    color: c.color || '#4CAF50',
    parentId: c.parent_uuid || null,
    parent_uuid: c.parent_uuid || null,
    productCount: c.product_count || 0,
    is_active: c.is_active !== false,
  });

  const fetchCategories = useCallback(async () => {
    setLoading(true);
    try {
      const data = await catalogApi.listCategories();
      const normalized = (Array.isArray(data) ? data : []).map(normalizeCategory);
      setCategories(normalized);
      setFilteredCategories(normalized);
    } catch (err) {
      showSnackbar(err.response?.data?.message || 'বিভাগ লোড করতে সমস্যা হয়েছে', 'error');
    } finally {
      setLoading(false);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { fetchCategories(); }, [fetchCategories]);

  useEffect(() => {
    let filtered = categories.filter(cat =>
      cat.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      cat.description.toLowerCase().includes(searchTerm.toLowerCase())
    );
    if (categoryFilter === 'main') filtered = filtered.filter(cat => !cat.parentId);
    else if (categoryFilter === 'sub') filtered = filtered.filter(cat => !!cat.parentId);
    setFilteredCategories(filtered);
  }, [searchTerm, categories, categoryFilter]);

  const getParentName = (parentId) => {
    if (!parentId) return null;
    const parent = categories.find(cat => cat.category_uuid === parentId);
    return parent ? parent.name : null;
  };

  const hasSubCategories = (categoryUuid) =>
    categories.some(cat => cat.parentId === categoryUuid);

  const getMainCategories = () => categories.filter(cat => !cat.parentId);

  const handleAdd = () => {
    setSelectedCategory(null);
    setFormData({ name: '', description: '', color: '#4CAF50', parent_uuid: '' });
    setDialogMode('add');
    setOpenDialog(true);
  };

  const handleEdit = (category) => {
    setSelectedCategory(category);
    setFormData({
      name: category.name,
      description: category.description,
      color: category.color,
      parent_uuid: category.parent_uuid || '',
    });
    setDialogMode('edit');
    setOpenDialog(true);
  };

  const handleDelete = async (categoryUuid) => {
    if (hasSubCategories(categoryUuid)) {
      showSnackbar('এই বিভাগের উপ-বিভাগ আছে। প্রথমে উপ-বিভাগগুলো মুছুন।', 'error');
      return;
    }
    if (!window.confirm('আপনি কি এই বিভাগটি মুছে ফেলতে চান?')) return;
    try {
      await catalogApi.deleteCategory(categoryUuid);
      setCategories(prev => prev.filter(cat => cat.category_uuid !== categoryUuid));
      showSnackbar('বিভাগ সফলভাবে মুছে ফেলা হয়েছে');
    } catch (err) {
      showSnackbar(err.response?.data?.message || 'বিভাগ মুছতে সমস্যা হয়েছে', 'error');
    }
  };

  const handleSave = async () => {
    if (!formData.name.trim()) {
      showSnackbar('বিভাগের নাম প্রয়োজন', 'error');
      return;
    }
    if (dialogMode === 'edit' && formData.parent_uuid && formData.parent_uuid === selectedCategory.category_uuid) {
      showSnackbar('বিভাগ নিজেই নিজের মাতৃ-বিভাগ হতে পারে না', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: formData.name,
        description: formData.description,
        parent_uuid: formData.parent_uuid || undefined,
      };
      if (dialogMode === 'add') {
        const created = await catalogApi.createCategory(payload);
        setCategories(prev => [normalizeCategory(created), ...prev]);
        showSnackbar('নতুন বিভাগ যোগ করা হয়েছে');
      } else {
        const updated = await catalogApi.updateCategory(selectedCategory.category_uuid, payload);
        setCategories(prev =>
          prev.map(c => c.category_uuid === selectedCategory.category_uuid ? normalizeCategory(updated) : c)
        );
        showSnackbar('বিভাগ আপডেট করা হয়েছে');
      }
      setOpenDialog(false);
    } catch (err) {
      showSnackbar(err.response?.data?.message || 'বিভাগ সংরক্ষণ করতে সমস্যা হয়েছে', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box>
      <Box sx={{ mb: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
        <Typography variant="h4" sx={{ fontWeight: 600 }}>
          পন্য ক্যাটাগরি
        </Typography>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={handleAdd}
          sx={{
            background: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
            '&:hover': {
              background: 'linear-gradient(135deg, #e084ea 0%, #e5475c 100%)',
            },
          }}
        >
          নতুন বিভাগ যোগ করুন
        </Button>
      </Box>

      <Paper sx={{ p: 2, mb: 3 }}>
        <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
          <TextField
            fullWidth
            placeholder="বিভাগের নাম বা বর্ণনা দিয়ে খুঁজুন..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon />
                </InputAdornment>
              ),
            }}
            sx={{ flex: 1, minWidth: 200 }}
          />
          <FormControl sx={{ minWidth: 180 }}>
            <InputLabel>ফিল্টার</InputLabel>
            <Select
              value={categoryFilter}
              label="ফিল্টার"
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <MenuItem value="all">সকল বিভাগ</MenuItem>
              <MenuItem value="main">মূল বিভাগ</MenuItem>
              <MenuItem value="sub">উপ-বিভাগ</MenuItem>
            </Select>
          </FormControl>
        </Box>
      </Paper>

      <Paper>
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow sx={{ bgcolor: 'grey.100' }}>
                <TableCell sx={{ fontWeight: 600 }}>বিভাগের নাম</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>ধরন</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>মাতৃ-বিভাগ</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>বর্ণনা</TableCell>
                <TableCell align="center" sx={{ fontWeight: 600 }}>পণ্য সংখ্যা</TableCell>
                <TableCell align="center" sx={{ fontWeight: 600 }}>রঙ</TableCell>
                <TableCell align="center" sx={{ fontWeight: 600 }}>কার্যক্রম</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                    <CircularProgress size={28} />
                  </TableCell>
                </TableRow>
              ) : filteredCategories.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                    <Typography color="text.secondary">কোন বিভাগ পাওয়া যায়নি</Typography>
                  </TableCell>
                </TableRow>
              ) : (
                filteredCategories.map((category) => {
                  const isSubCategory = category.parentId !== null;
                  const parentName = getParentName(category.parentId);
                  
                  return (
                    <TableRow key={category.id} hover>
                      <TableCell>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, pl: isSubCategory ? 3 : 0 }}>
                          {isSubCategory && (
                            <SubCategoryIcon sx={{ color: 'text.secondary', fontSize: 18 }} />
                          )}
                          <Box
                            sx={{
                              width: 24,
                              height: 24,
                              borderRadius: '4px',
                              backgroundColor: category.color,
                            }}
                          />
                          <Typography variant="body2" sx={{ fontWeight: 500 }}>
                            {category.name}
                          </Typography>
                        </Box>
                      </TableCell>
                      <TableCell>
                        <Chip
                          icon={isSubCategory ? <SubCategoryIcon /> : <FolderIcon />}
                          label={isSubCategory ? 'উপ-বিভাগ' : 'মূল বিভাগ'}
                          size="small"
                          color={isSubCategory ? 'secondary' : 'primary'}
                          variant={isSubCategory ? 'outlined' : 'filled'}
                        />
                      </TableCell>
                      <TableCell>
                        {parentName ? (
                          <Chip label={parentName} size="small" variant="outlined" />
                        ) : (
                          <Typography variant="body2" color="text.secondary">
                            -
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell>{category.description}</TableCell>
                      <TableCell align="center">
                        <Chip label={category.productCount} size="small" />
                      </TableCell>
                      <TableCell align="center">
                        <Box
                          sx={{
                            width: 40,
                            height: 40,
                            borderRadius: '4px',
                            backgroundColor: category.color,
                            margin: '0 auto',
                            border: '1px solid #ddd',
                          }}
                        />
                      </TableCell>
                      <TableCell align="center">
                        <Box sx={{ display: 'flex', gap: 1, justifyContent: 'center' }}>
                          <Tooltip title="সম্পাদনা">
                            <IconButton
                              size="small"
                              color="primary"
                              onClick={() => handleEdit(category)}
                            >
                              <EditIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="মুছুন">
                            <IconButton
                              size="small"
                              color="error"
                              onClick={() => handleDelete(category.category_uuid)}
                            >
                              <DeleteIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </Box>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      {/* Add/Edit Dialog */}
      <Dialog open={openDialog} onClose={() => setOpenDialog(false)} maxWidth="sm" fullWidth>
        <DialogTitle>
          {dialogMode === 'add' ? 'নতুন বিভাগ যোগ করুন' : 'বিভাগ সম্পাদনা করুন'}
        </DialogTitle>
        <DialogContent>
          <Box sx={{ pt: 2 }}>
            <TextField
              fullWidth
              label="বিভাগের নাম"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              margin="normal"
              required
            />
            <FormControl fullWidth margin="normal">
              <InputLabel>মাতৃ-বিভাগ (ঐচ্ছিক)</InputLabel>
              <Select
                value={formData.parent_uuid || ''}
                label="মাতৃ-বিভাগ (ঐচ্ছিক)"
                onChange={(e) => setFormData({ ...formData, parent_uuid: e.target.value })}
              >
                <MenuItem value="">মূল বিভাগ (কোনো মাতৃ-বিভাগ নেই)</MenuItem>
                {getMainCategories()
                  .filter(cat => !selectedCategory || cat.category_uuid !== selectedCategory.category_uuid)
                  .map((cat) => (
                    <MenuItem key={cat.category_uuid} value={cat.category_uuid}>
                      {cat.name}
                    </MenuItem>
                  ))}
              </Select>
            </FormControl>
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
              label="রঙ"
              type="color"
              value={formData.color}
              onChange={(e) => setFormData({ ...formData, color: e.target.value })}
              margin="normal"
              InputLabelProps={{ shrink: true }}
            />
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpenDialog(false)} disabled={saving}>বাতিল</Button>
          <Button onClick={handleSave} variant="contained" color="primary" disabled={saving}>
            {saving ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}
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

export default CategoriesPage;

