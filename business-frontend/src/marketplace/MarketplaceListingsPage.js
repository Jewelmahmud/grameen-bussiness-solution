import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  Grid,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import StorefrontIcon from '@mui/icons-material/Storefront';
import { marketplaceSellerApi } from '../services/ErpApiService';
import VendorKycTab from './VendorKycTab';
import VendorOrdersTab from './VendorOrdersTab';
import VendorWalletTab from './VendorWalletTab';
import {
  buildListingUpdatePayload,
  normalizeSellerProduct,
  statusColor,
  statusLabel,
  STOCK_MODE_LABELS,
  summarizeSellerProducts,
} from './marketplaceData';

const STATUS_TABS = [
  { value: 'all', label: 'সব পণ্য' },
  { value: 'approved', label: 'লাইভ' },
  { value: 'pending_review', label: 'পর্যালোচনাধীন' },
  { value: 'paused', label: 'বিরতিতে' },
  { value: 'rejected', label: 'প্রত্যাখ্যাত' },
  { value: 'unpublished', label: 'অপ্রকাশিত' },
];

export default function MarketplaceListingsPage({ api = marketplaceSellerApi }) {
  const [sectionTab, setSectionTab] = useState(0);
  const [businessEnabled, setBusinessEnabled] = useState(true);
  const [businessName, setBusinessName] = useState('');
  const [statusTab, setStatusTab] = useState('all');
  const [search, setSearch] = useState('');
  const [items, setItems] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editTarget, setEditTarget] = useState(null);
  const [form, setForm] = useState({
    online_price: '',
    online_description: '',
    stock_mode: 'live',
    stock_buffer: 0,
    fixed_stock: 0,
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [statusData, listData] = await Promise.all([
        api.getStatus(),
        api.listProducts({ status: statusTab, search: search.trim() || undefined, limit: 100 }),
      ]);
      setBusinessEnabled(Boolean(statusData?.is_marketplace_enabled));
      setBusinessName(statusData?.business_name || '');
      const normalized = (listData?.items || []).map(normalizeSellerProduct);
      setItems(normalized);
      setSelectedIds([]);
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'মার্কেটপ্লেস তথ্য লোড করা যায়নি');
    } finally {
      setLoading(false);
    }
  }, [api, statusTab, search]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleToggleBusiness = async (e) => {
    const next = e.target.checked;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await api.updateStatus(next);
      setBusinessEnabled(Boolean(res?.is_marketplace_enabled));
      setNotice(next ? 'Grameen Bazaar-এ বিক্রি চালু হয়েছে' : 'Grameen Bazaar-এ বিক্রি সাময়িক বন্ধ হয়েছে');
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'স্ট্যাটাস পরিবর্তন করা যায়নি');
    } finally {
      setSaving(false);
    }
  };

  const openEditDialog = (item) => {
    setEditTarget(item);
    setForm({
      online_price: item.online_price != null ? String(item.online_price) : '',
      online_description: item.online_description || '',
      stock_mode: item.stock_mode || 'live',
      stock_buffer: item.stock_buffer ?? 0,
      fixed_stock: item.fixed_stock ?? 0,
    });
  };

  const handleSaveListing = async (action) => {
    if (!editTarget) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const payload = buildListingUpdatePayload(form, action);
      await api.updateProductListing(editTarget.product_uuid, payload);
      setEditTarget(null);
      setNotice('লিস্টিং আপডেট হয়েছে');
      await loadAll();
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'লিস্টিং সেভ করা যায়নি');
    } finally {
      setSaving(false);
    }
  };

  const handleBulkAction = async (action) => {
    if (selectedIds.length === 0) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await api.bulkUpdate({ product_uuids: selectedIds, action });
      setNotice(`${res?.updatedCount ?? selectedIds.length}টি পণ্য আপডেট হয়েছে`);
      await loadAll();
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'বাল্ক আপডেট ব্যর্থ হয়েছে');
    } finally {
      setSaving(false);
    }
  };

  const toggleSelectAll = (checked) => {
    setSelectedIds(checked ? items.map((i) => i.product_uuid) : []);
  };

  const toggleSelectOne = (uuid) => {
    setSelectedIds((prev) => (prev.includes(uuid) ? prev.filter((id) => id !== uuid) : [...prev, uuid]));
  };

  const stats = summarizeSellerProducts(items);

  return (
    <Box sx={{ p: { xs: 1.5, md: 3 } }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2} sx={{ mb: 2.5 }}>
        <Stack direction="row" spacing={1.5} alignItems="center">
          <StorefrontIcon color="primary" fontSize="large" />
          <Box>
            <Typography variant="h5" fontWeight={700}>
              Grameen Bazaar মার্কেটপ্লেস
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {businessName ? `${businessName} — ` : ''}অনলাইন পণ্য প্রকাশ, মূল্য ও স্টক নিয়ন্ত্রণ
            </Typography>
          </Box>
        </Stack>

        <Paper variant="outlined" sx={{ px: 2, py: 1 }}>
          <FormControlLabel
            control={<Switch checked={businessEnabled} onChange={handleToggleBusiness} disabled={saving} />}
            label="Grameen Bazaar-এ বিক্রি করুন"
          />
        </Paper>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }}>{notice}</Alert>}
      {!businessEnabled && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          এই ব্যবসার জন্য মার্কেটপ্লেস বিক্রি বন্ধ আছে। ক্রেতাদের কাছে পণ্য দেখাতে উপরের সুইচ চালু করুন।
        </Alert>
      )}

      <Paper variant="outlined" sx={{ mb: 2 }}>
        <Tabs value={sectionTab} onChange={(_, v) => setSectionTab(v)} variant="scrollable" scrollButtons="auto">
          <Tab label="পণ্য তালিকা" />
          <Tab label="অর্ডারসমূহ" />
          <Tab label="ওয়ালেট ও পেআউট" />
          <Tab label="ভেন্ডর KYC ও পেআউট" />
        </Tabs>
      </Paper>

      {sectionTab === 1 ? (
        <VendorOrdersTab api={api} />
      ) : sectionTab === 2 ? (
        <VendorWalletTab api={api} />
      ) : sectionTab === 3 ? (
        <VendorKycTab api={api} />
      ) : (
        <>

      <Grid container spacing={2} sx={{ mb: 2.5 }}>
        <Grid item xs={6} sm={3}>
          <Card variant="outlined"><CardContent>
            <Typography variant="caption" color="text.secondary">মোট পণ্য</Typography>
            <Typography variant="h6" fontWeight={700}>{stats.total}</Typography>
          </CardContent></Card>
        </Grid>
        <Grid item xs={6} sm={3}>
          <Card variant="outlined"><CardContent>
            <Typography variant="caption" color="text.secondary">লাইভ তালিকা</Typography>
            <Typography variant="h6" fontWeight={700} color="success.main">{stats.live}</Typography>
          </CardContent></Card>
        </Grid>
        <Grid item xs={6} sm={3}>
          <Card variant="outlined"><CardContent>
            <Typography variant="caption" color="text.secondary">পর্যালোচনাধীন</Typography>
            <Typography variant="h6" fontWeight={700} color="warning.main">{stats.pending}</Typography>
          </CardContent></Card>
        </Grid>
        <Grid item xs={6} sm={3}>
          <Card variant="outlined"><CardContent>
            <Typography variant="caption" color="text.secondary">ড্রাফট / অপ্রকাশিত</Typography>
            <Typography variant="h6" fontWeight={700}>{stats.draft}</Typography>
          </CardContent></Card>
        </Grid>
      </Grid>

      <Paper variant="outlined" sx={{ mb: 2 }}>
        <Tabs value={statusTab} onChange={(_, v) => setStatusTab(v)} variant="scrollable" scrollButtons="auto">
          {STATUS_TABS.map((t) => <Tab key={t.value} value={t.value} label={t.label} />)}
        </Tabs>
      </Paper>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} justifyContent="space-between" sx={{ mb: 2 }}>
        <TextField
          size="small"
          placeholder="পণ্যের নাম বা SKU দিয়ে খুঁজুন..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ minWidth: 260 }}
        />
        <Stack direction="row" spacing={1}>
          <Button
            variant="contained"
            size="small"
            disabled={selectedIds.length === 0 || saving}
            onClick={() => handleBulkAction('submit')}
          >
            প্রকাশের জন্য পাঠান ({selectedIds.length})
          </Button>
          <Button
            variant="outlined"
            size="small"
            disabled={selectedIds.length === 0 || saving}
            onClick={() => handleBulkAction('pause')}
          >
            বিরতি দিন
          </Button>
          <Button
            variant="outlined"
            color="error"
            size="small"
            disabled={selectedIds.length === 0 || saving}
            onClick={() => handleBulkAction('unpublish')}
          >
            অপ্রকাশিত করুন
          </Button>
        </Stack>
      </Stack>

      <TableContainer component={Paper} variant="outlined">
        {loading ? (
          <Box sx={{ p: 4, textAlign: 'center' }}><CircularProgress size={28} /></Box>
        ) : (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell padding="checkbox">
                  <Checkbox
                    checked={items.length > 0 && selectedIds.length === items.length}
                    indeterminate={selectedIds.length > 0 && selectedIds.length < items.length}
                    onChange={(e) => toggleSelectAll(e.target.checked)}
                  />
                </TableCell>
                <TableCell>পণ্য</TableCell>
                <TableCell align="right">দোকান মূল্য</TableCell>
                <TableCell align="right">অনলাইন মূল্য</TableCell>
                <TableCell align="right">অনলাইন স্টক</TableCell>
                <TableCell>স্ট্যাটাস</TableCell>
                <TableCell align="right">অ্যাকশন</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                    কোনো পণ্য পাওয়া যায়নি
                  </TableCell>
                </TableRow>
              ) : items.map((item) => (
                <TableRow key={item.product_uuid} hover>
                  <TableCell padding="checkbox">
                    <Checkbox
                      checked={selectedIds.includes(item.product_uuid)}
                      onChange={() => toggleSelectOne(item.product_uuid)}
                    />
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" fontWeight={600}>{item.name}</Typography>
                    {item.sku && <Typography variant="caption" color="text.secondary">SKU: {item.sku}</Typography>}
                    {item.rejection_reason && (
                      <Typography variant="caption" color="error" display="block">
                        কারণ: {item.rejection_reason}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell align="right">৳{item.selling_price.toLocaleString('bn-BD')}</TableCell>
                  <TableCell align="right">
                    {item.online_price != null ? `৳${item.online_price.toLocaleString('bn-BD')}` : 'দোকান মূল্য'}
                  </TableCell>
                  <TableCell align="right">
                    {item.stock_mode === 'unlimited' ? 'সীমাহীন' : item.online_stock}
                    <Typography variant="caption" color="text.secondary" display="block">
                      {STOCK_MODE_LABELS[item.stock_mode] || item.stock_mode}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={item.is_marketplace_enabled ? statusLabel(item.marketplace_status) : 'অপ্রকাশিত'}
                      color={item.is_marketplace_enabled ? statusColor(item.marketplace_status) : 'default'}
                    />
                  </TableCell>
                  <TableCell align="right">
                    <Button size="small" variant="outlined" onClick={() => openEditDialog(item)}>
                      সেটিংস ও প্রকাশ
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </TableContainer>

      <Dialog open={Boolean(editTarget)} onClose={() => setEditTarget(null)} maxWidth="sm" fullWidth>
        <DialogTitle>মার্কেটপ্লেস লিস্টিং: {editTarget?.name}</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2} sx={{ mt: 0.5 }}>
            <TextField
              label="অনলাইন মূল্য (খালি রাখলে দোকান মূল্য ব্যবহৃত হবে)"
              type="number"
              value={form.online_price}
              onChange={(e) => setForm((f) => ({ ...f, online_price: e.target.value }))}
              fullWidth
            />
            <FormControl fullWidth>
              <InputLabel>স্টক মোড</InputLabel>
              <Select
                label="স্টক মোড"
                value={form.stock_mode}
                onChange={(e) => setForm((f) => ({ ...f, stock_mode: e.target.value }))}
              >
                <MenuItem value="live">লাইভ স্টক (বাফার সহ)</MenuItem>
                <MenuItem value="fixed">নির্দিষ্ট অনলাইন স্টক</MenuItem>
                <MenuItem value="unlimited">সীমাহীন</MenuItem>
              </Select>
            </FormControl>
            {form.stock_mode === 'live' && (
              <TextField
                label="স্টক বাফার (দোকানের জন্য সংরক্ষিত)"
                type="number"
                value={form.stock_buffer}
                onChange={(e) => setForm((f) => ({ ...f, stock_buffer: e.target.value }))}
                fullWidth
              />
            )}
            {form.stock_mode === 'fixed' && (
              <TextField
                label="নির্দিষ্ট অনলাইন স্টক সংখ্যা"
                type="number"
                value={form.fixed_stock}
                onChange={(e) => setForm((f) => ({ ...f, fixed_stock: e.target.value }))}
                fullWidth
              />
            )}
            <TextField
              label="অনলাইন বিবরণ"
              multiline
              rows={3}
              value={form.online_description}
              onChange={(e) => setForm((f) => ({ ...f, online_description: e.target.value }))}
              fullWidth
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditTarget(null)}>বাতিল</Button>
          <Button onClick={() => handleSaveListing('pause')} disabled={saving}>বিরতি দিন</Button>
          <Button onClick={() => handleSaveListing('save_draft')} disabled={saving}>ড্রাফট সেভ</Button>
          <Button variant="contained" onClick={() => handleSaveListing('submit')} disabled={saving}>
            প্রকাশের জন্য পাঠান
          </Button>
        </DialogActions>
      </Dialog>
        </>
      )}
    </Box>
  );
}
