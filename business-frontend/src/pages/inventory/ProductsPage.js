import React, { useState, useEffect, useCallback } from 'react';
import {
  Box,
  Typography,
  Grid,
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
  Chip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  InputAdornment,
  MenuItem,
  Select,
  FormControl,
  InputLabel,
  Snackbar,
  Alert,
  Tooltip,
  Card,
  CardContent,
  Avatar,
  CircularProgress,
} from '@mui/material';
import {
  Search as SearchIcon,
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  Visibility as VisibilityIcon,
  Inventory as InventoryIcon,
  Category as CategoryIcon,
  Warning as WarningIcon,
  Refresh as RefreshIcon,
} from '@mui/icons-material';
import { catalogApi } from '../../services/ErpApiService';
import ProductWarrantyFields from '../../warranty/ProductWarrantyFields';
import { warrantyFormFromProduct, warrantyPayload } from '../../warranty/productWarranty';
import { formatMoney } from '../../utils/format';
import ListExportButtons from '../../components/ListExportButtons';
import useUrlParams from '../../utils/useUrlParams';
import { listAllProducts } from '../../utils/allProducts';

const ProductsPage = () => {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [units, setUnits] = useState([]);
  const [filteredProducts, setFilteredProducts] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [openDialog, setOpenDialog] = useState(false);
  const [dialogMode, setDialogMode] = useState('add');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });

  const showSnackbar = (message, severity = 'success') =>
    setSnackbar({ open: true, message, severity });

  useUrlParams((params) => {
    if (params.get('q') !== null) { setSearchTerm(params.get('q')); setCategoryFilter('all'); setStatusFilter('all'); }
  });

  const getStockStatus = (product) => {
    const qty = Number(product.stock_quantity ?? product.stockLevel ?? 0);
    const alert = Number(product.alert_quantity ?? product.reorderPoint ?? 0);
    if (qty === 0) return 'out_of_stock';
    if (qty <= alert) return 'low_stock';
    return 'in_stock';
  };

  const normalizeProduct = (p) => ({
    id: p.product_uuid || p.id,
    product_uuid: p.product_uuid,
    name: p.name || '',
    sku: p.sku || '',
    barcode: p.barcode || '',
    category: p.category_name || p.category || '',
    category_uuid: p.category_uuid || '',
    unit: p.unit_name || p.unit || '',
    unit_uuid: p.unit_uuid || '',
    price: Number(p.selling_price || p.price || 0),
    cost_price: Number(p.cost_price || 0),
    stockLevel: Number(p.stock_quantity ?? p.available_quantity ?? p.stockLevel ?? 0),
    reorderPoint: Number(p.alert_quantity || p.reorderPoint || 0),
    status: getStockStatus(p),
    is_active: p.is_active !== false,
    description: p.description || '',
    primary_image_url: p.primary_image_url || '',
    has_warranty: p.has_warranty === true,
    warranty_period: p.warranty_period || null,
    warranty_type: p.warranty_type || null,
    requires_serial: p.requires_serial === true,
  });

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [productsData, categoriesData, unitsData] = await Promise.all([
        listAllProducts(catalogApi),
        catalogApi.listCategories(),
        catalogApi.listUnits().catch(() => []),
      ]);
      const normalized = (Array.isArray(productsData) ? productsData : []).map(normalizeProduct);
      setProducts(normalized);
      setFilteredProducts(normalized);
      setCategories(Array.isArray(categoriesData) ? categoriesData : []);
      setUnits(Array.isArray(unitsData) ? unitsData : []);
    } catch (err) {
      showSnackbar(err.response?.data?.message || 'পণ্য লোড করতে সমস্যা হয়েছে', 'error');
    } finally {
      setLoading(false);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { fetchData(); }, [fetchData]);

  useEffect(() => {
    let filtered = products.filter((p) => {
      const matchSearch =
        p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        p.sku.toLowerCase().includes(searchTerm.toLowerCase());
      const matchCategory = categoryFilter === 'all' || p.category_uuid === categoryFilter;
      const matchStatus = statusFilter === 'all' || p.status === statusFilter;
      return matchSearch && matchCategory && matchStatus;
    });
    setFilteredProducts(filtered);
  }, [searchTerm, categoryFilter, statusFilter, products]);

  const getStatusColor = (s) =>
    s === 'in_stock' ? 'success' : s === 'low_stock' ? 'warning' : 'error';
  const getStatusText = (s) =>
    s === 'in_stock' ? 'স্টকে আছে' : s === 'low_stock' ? 'কম স্টক' : 'স্টক নেই';

  const handleAddProduct = () => {
    setSelectedProduct(null);
    setDialogMode('add');
    setOpenDialog(true);
  };
  const handleEditProduct = (p) => { setSelectedProduct(p); setDialogMode('edit'); setOpenDialog(true); };
  const handleViewProduct = (p) => { setSelectedProduct(p); setDialogMode('view'); setOpenDialog(true); };

  const handleDeleteProduct = async (productUuid) => {
    if (!window.confirm('আপনি কি এই পণ্যটি মুছে ফেলতে চান?')) return;
    try {
      await catalogApi.deleteProduct(productUuid);
      setProducts((prev) => prev.filter((p) => p.product_uuid !== productUuid));
      showSnackbar('পণ্য সফলভাবে মুছে ফেলা হয়েছে');
    } catch (err) {
      showSnackbar(err.response?.data?.message || 'পণ্য মুছতে সমস্যা হয়েছে', 'error');
    }
  };

  const handleSaveProduct = async (formData) => {
    setSaving(true);
    try {
      if (dialogMode === 'add') {
        const created = await catalogApi.createProduct(formData);
        const normalized = normalizeProduct(created);
        setProducts((prev) => [normalized, ...prev]);
        showSnackbar('নতুন পণ্য সফলভাবে যোগ করা হয়েছে');
      } else {
        const updated = await catalogApi.updateProduct(selectedProduct.product_uuid, formData);
        const normalized = normalizeProduct(updated);
        setProducts((prev) =>
          prev.map((p) => (p.product_uuid === selectedProduct.product_uuid ? normalized : p))
        );
        showSnackbar('পণ্য সফলভাবে আপডেট করা হয়েছে');
      }
      setOpenDialog(false);
    } catch (err) {
      showSnackbar(err.response?.data?.message || 'পণ্য সংরক্ষণ করতে সমস্যা হয়েছে', 'error');
    } finally {
      setSaving(false);
    }
  };

  const stats = {
    total: products.length,
    inStock: products.filter((p) => p.status === 'in_stock').length,
    lowStock: products.filter((p) => p.status === 'low_stock').length,
    outOfStock: products.filter((p) => p.status === 'out_of_stock').length,
  };

  return (
    <Box>
      <Box sx={{ mb: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
        <Typography variant="h4" sx={{ fontWeight: 600 }}>পণ্য ব্যবস্থাপনা</Typography>
        <Box sx={{ display: 'flex', gap: 1 }}>
          <ListExportButtons title="পণ্য তালিকা" filename="products" columns={[
            { label: 'নাম', value: (r) => r.name },
            { label: 'SKU', value: (r) => r.sku },
            { label: 'ক্যাটাগরি', value: (r) => r.category },
            { label: 'ক্রয়মূল্য', value: (r) => r.cost_price, text: (r) => formatMoney(r.cost_price) },
            { label: 'বিক্রয়মূল্য', value: (r) => r.price, text: (r) => formatMoney(r.price) },
            { label: 'স্টক', value: (r) => r.stockLevel },
            { label: 'অবস্থা', value: (r) => getStatusText(r.status) },
          ]} rows={filteredProducts} />
          <Tooltip title="রিফ্রেশ">
            <IconButton onClick={fetchData} disabled={loading}>
              <RefreshIcon />
            </IconButton>
          </Tooltip>
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={handleAddProduct}
            sx={{
              background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
              '&:hover': { background: 'linear-gradient(135deg, #5568d3 0%, #6a4190 100%)' },
            }}
          >
            নতুন পণ্য যোগ করুন
          </Button>
        </Box>
      </Box>

      {/* Stats */}
      <Grid container spacing={3} sx={{ mb: 3 }}>
        {[
          { label: 'মোট পণ্য', value: stats.total, icon: <InventoryIcon />, color: 'primary' },
          { label: 'স্টকে আছে', value: stats.inStock, icon: <CategoryIcon />, color: 'success' },
          { label: 'কম স্টক', value: stats.lowStock, icon: <WarningIcon />, color: 'warning' },
          { label: 'স্টক নেই', value: stats.outOfStock, icon: <WarningIcon />, color: 'error' },
        ].map(({ label, value, icon, color }) => (
          <Grid item xs={12} sm={6} md={3} key={label}>
            <Card>
              <CardContent>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Box>
                    <Typography color="text.secondary" variant="body2">{label}</Typography>
                    <Typography variant="h4" sx={{ fontWeight: 600, color: `${color}.main` }}>
                      {loading ? <CircularProgress size={24} /> : value}
                    </Typography>
                  </Box>
                  <Avatar sx={{ bgcolor: `${color}.light`, width: 56, height: 56 }}>{icon}</Avatar>
                </Box>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      {/* Filters */}
      <Paper sx={{ p: 2, mb: 3 }}>
        <Grid container spacing={2} alignItems="center">
          <Grid item xs={12} md={4}>
            <TextField
              fullWidth
              placeholder="পণ্যের নাম বা SKU দিয়ে খুঁজুন..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment> }}
            />
          </Grid>
          <Grid item xs={12} sm={6} md={3}>
            <FormControl fullWidth>
              <InputLabel>বিভাগ</InputLabel>
              <Select value={categoryFilter} label="বিভাগ" onChange={(e) => setCategoryFilter(e.target.value)}>
                <MenuItem value="all">সব বিভাগ</MenuItem>
                {categories.map((c) => (
                  <MenuItem key={c.category_uuid} value={c.category_uuid}>{c.name}</MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} sm={6} md={3}>
            <FormControl fullWidth>
              <InputLabel>স্টক অবস্থা</InputLabel>
              <Select value={statusFilter} label="স্টক অবস্থা" onChange={(e) => setStatusFilter(e.target.value)}>
                <MenuItem value="all">সব অবস্থা</MenuItem>
                <MenuItem value="in_stock">স্টকে আছে</MenuItem>
                <MenuItem value="low_stock">কম স্টক</MenuItem>
                <MenuItem value="out_of_stock">স্টক নেই</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} md={2}>
            <Button fullWidth variant="outlined" onClick={() => { setSearchTerm(''); setCategoryFilter('all'); setStatusFilter('all'); }}>
              রিসেট
            </Button>
          </Grid>
        </Grid>
      </Paper>

      {/* Table */}
      <Paper>
        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress /></Box>
        ) : (
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow sx={{ bgcolor: 'grey.100' }}>
                  <TableCell sx={{ fontWeight: 600 }}>পণ্যের নাম</TableCell>
                  <TableCell sx={{ fontWeight: 600 }}>SKU</TableCell>
                  <TableCell sx={{ fontWeight: 600 }}>বিভাগ</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 600 }}>মূল্য</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 600 }}>স্টক</TableCell>
                  <TableCell align="center" sx={{ fontWeight: 600 }}>অবস্থা</TableCell>
                  <TableCell align="center" sx={{ fontWeight: 600 }}>কার্যক্রম</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredProducts.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                      <Typography color="text.secondary">কোন পণ্য পাওয়া যায়নি</Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredProducts.map((product) => (
                    <TableRow key={product.id} hover>
                      <TableCell>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                          <Avatar
                            src={product.primary_image_url}
                            alt={product.name}
                            variant="rounded"
                            sx={{ width: 40, height: 40, bgcolor: 'grey.200' }}
                          >
                            <InventoryIcon sx={{ fontSize: 22 }} color="action" />
                          </Avatar>
                          <Box>
                            <Typography variant="body2" sx={{ fontWeight: 500 }}>{product.name}</Typography>
                            <Typography variant="caption" color="text.secondary">{product.unit}</Typography>
                          </Box>
                        </Box>
                      </TableCell>
                      <TableCell>{product.sku}</TableCell>
                      <TableCell>{product.category}</TableCell>
                      <TableCell align="right">
                        <Typography sx={{ fontWeight: 500 }}>{formatMoney(product.price)}</Typography>
                      </TableCell>
                      <TableCell align="right">
                        {product.stockLevel} {product.unit}
                      </TableCell>
                      <TableCell align="center">
                        <Chip label={getStatusText(product.status)} color={getStatusColor(product.status)} size="small" />
                      </TableCell>
                      <TableCell align="center">
                        <Box sx={{ display: 'flex', gap: 1, justifyContent: 'center' }}>
                          <Tooltip title="দেখুন">
                            <IconButton size="small" color="primary" onClick={() => handleViewProduct(product)}>
                              <VisibilityIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="সম্পাদনা">
                            <IconButton size="small" color="primary" onClick={() => handleEditProduct(product)}>
                              <EditIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="মুছুন">
                            <IconButton size="small" color="error" onClick={() => handleDeleteProduct(product.product_uuid)}>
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
        )}
      </Paper>

      {/* Dialog */}
      <Dialog open={openDialog} onClose={() => setOpenDialog(false)} maxWidth="md" fullWidth>
        <DialogTitle>
          {dialogMode === 'add' ? 'নতুন পণ্য যোগ করুন' :
           dialogMode === 'edit' ? 'পণ্য সম্পাদনা করুন' : 'পণ্য বিস্তারিত'}
        </DialogTitle>
        <DialogContent>
          {dialogMode === 'view' && selectedProduct ? (
            <Box sx={{ mt: 2 }}>
              <Grid container spacing={2}>
                {[
                  ['পণ্যের নাম', selectedProduct.name],
                  ['SKU', selectedProduct.sku],
                  ['বিভাগ', selectedProduct.category],
                  ['ইউনিট', selectedProduct.unit],
                  ['বিক্রয় মূল্য', `৳${selectedProduct.price}`],
                  ['ক্রয় মূল্য', `৳${selectedProduct.cost_price}`],
                  ['স্টক', `${selectedProduct.stockLevel} ${selectedProduct.unit}`],
                  ['সতর্কতা পয়েন্ট', `${selectedProduct.reorderPoint} ${selectedProduct.unit}`],
                ].map(([label, value]) => (
                  <Grid item xs={12} sm={6} key={label}>
                    <Typography variant="body2" color="text.secondary">{label}</Typography>
                    <Typography variant="body1" sx={{ fontWeight: 500, mb: 1 }}>{value}</Typography>
                  </Grid>
                ))}
                <Grid item xs={12}>
                  <Typography variant="body2" color="text.secondary">অবস্থা</Typography>
                  <Chip label={getStatusText(selectedProduct.status)} color={getStatusColor(selectedProduct.status)} sx={{ mt: 1 }} />
                </Grid>
              </Grid>
            </Box>
          ) : (
            <ProductForm
              product={selectedProduct}
              categories={categories}
              units={units}
              onSave={handleSaveProduct}
              onCancel={() => setOpenDialog(false)}
              saving={saving}
            />
          )}
        </DialogContent>
        {dialogMode === 'view' && (
          <DialogActions>
            <Button onClick={() => setOpenDialog(false)}>বন্ধ করুন</Button>
            <Button variant="contained" onClick={() => setDialogMode('edit')}>সম্পাদনা করুন</Button>
          </DialogActions>
        )}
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

const ProductForm = ({ product, categories, units, onSave, onCancel, saving }) => {
  const [formData, setFormData] = useState({
    name: product?.name || '',
    sku: product?.sku || '',
    barcode: product?.barcode || '',
    category_uuid: product?.category_uuid || '',
    unit_uuid: product?.unit_uuid || '',
    selling_price: product?.price || '',
    cost_price: product?.cost_price || '',
    alert_quantity: product?.reorderPoint || '',
    description: product?.description || '',
    is_active: product?.is_active !== false ? 'true' : 'false',
  });
  const [warranty, setWarranty] = useState(() => warrantyFormFromProduct(product || {}));
  const [warrantyError, setWarrantyError] = useState('');

  const handleChange = (e) =>
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  const handleSubmit = (e) => {
    e.preventDefault();
    const { error, ...warrantyFields } = warrantyPayload(warranty);
    if (error) {
      setWarrantyError(error);
      return;
    }
    setWarrantyError('');
    onSave({
      ...formData,
      selling_price: Number(formData.selling_price),
      cost_price: Number(formData.cost_price),
      alert_quantity: Number(formData.alert_quantity),
      ...warrantyFields,
    });
  };

  return (
    <Box component="form" onSubmit={handleSubmit} sx={{ mt: 2 }}>
      <Grid container spacing={2}>
        <Grid item xs={12} sm={6}>
          <TextField fullWidth label="পণ্যের নাম" name="name" value={formData.name} onChange={handleChange} required />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField fullWidth label="SKU" name="sku" value={formData.sku} onChange={handleChange} required />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField fullWidth label="বারকোড" name="barcode" value={formData.barcode} onChange={handleChange} />
        </Grid>
        <Grid item xs={12} sm={6}>
          <FormControl fullWidth>
            <InputLabel>বিভাগ</InputLabel>
            <Select name="category_uuid" value={formData.category_uuid} label="বিভাগ" onChange={handleChange}>
              <MenuItem value="">— নির্বাচন করুন —</MenuItem>
              {categories.map((c) => (
                <MenuItem key={c.category_uuid} value={c.category_uuid}>{c.name}</MenuItem>
              ))}
            </Select>
          </FormControl>
        </Grid>
        <Grid item xs={12} sm={6}>
          <FormControl fullWidth>
            <InputLabel>ইউনিট</InputLabel>
            <Select name="unit_uuid" value={formData.unit_uuid} label="ইউনিট" onChange={handleChange}>
              <MenuItem value="">— নির্বাচন করুন —</MenuItem>
              {units.map((u) => (
                <MenuItem key={u.unit_uuid || u.id} value={u.unit_uuid || u.id}>{u.name}</MenuItem>
              ))}
            </Select>
          </FormControl>
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField fullWidth label="বিক্রয় মূল্য (৳)" name="selling_price" type="number" value={formData.selling_price} onChange={handleChange} required inputProps={{ min: 0, step: '0.01' }} />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField fullWidth label="ক্রয় মূল্য (৳)" name="cost_price" type="number" value={formData.cost_price} onChange={handleChange} inputProps={{ min: 0, step: '0.01' }} />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField fullWidth label="কম স্টক সতর্কতা পরিমাণ" name="alert_quantity" type="number" value={formData.alert_quantity} onChange={handleChange} inputProps={{ min: 0 }} />
        </Grid>
        <Grid item xs={12}>
          <TextField fullWidth label="বিবরণ" name="description" value={formData.description} onChange={handleChange} multiline rows={2} />
        </Grid>
        <Grid item xs={12}>
          <ProductWarrantyFields value={warranty} onChange={setWarranty} />
          {warrantyError && <Alert severity="error" sx={{ mt: 1 }}>{warrantyError}</Alert>}
        </Grid>
      </Grid>
      <DialogActions sx={{ mt: 2, px: 0 }}>
        <Button onClick={onCancel} disabled={saving}>বাতিল</Button>
        <Button type="submit" variant="contained" color="primary" disabled={saving}>
          {saving ? <CircularProgress size={20} /> : 'সংরক্ষণ করুন'}
        </Button>
      </DialogActions>
    </Box>
  );
};

export default ProductsPage;
