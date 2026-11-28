import React, { useState, useEffect } from 'react';
import {
  Alert,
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
  Card,
  CardContent,
  Avatar,
  Tooltip,
  Menu,
  MenuItem,
  ListItemIcon,
  Pagination,
  Select,
  FormControl,
  InputLabel,
  Tabs,
  Tab
} from '@mui/material';
import {
  Search as SearchIcon,
  Add as AddIcon,  Visibility as VisibilityIcon,
  CheckCircle as CheckCircleIcon,
  ShoppingBag as PurchaseIcon,
  MoreVert as MoreVertIcon,
  Download as DownloadIcon,
  Print as PrintIcon,
  Refresh as RefreshIcon,
  AttachMoney as MoneyIcon
} from '@mui/icons-material';
import { purchasingApi } from '../../services/ErpApiService';
import {
  apiMessage, canApprove, canCancel, canEdit, canPay, canReceive, canReturn, normalizePayment, normalizePurchase as normalizeDetail,
  statusColor, statusLabel,
} from '../../purchasing/purchaseData';
import PurchaseReturnDialog from '../../purchasing/PurchaseReturnDialog';
import PurchaseReturnsTab from '../../purchasing/PurchaseReturnsTab';
import SupplierPayablesTab from '../../purchasing/SupplierPayablesTab';
import RequisitionsTab from '../../purchasing/RequisitionsTab';
import GoodsReceiptsTab from '../../purchasing/GoodsReceiptsTab';
import PayPurchaseDialog from '../../purchasing/PayPurchaseDialog';
import ApplyAdvancePanel from '../../purchasing/ApplyAdvancePanel';
import ReceiveGoodsDialog from '../../purchasing/ReceiveGoodsDialog';
import NewPurchaseDialog from '../../purchasing/NewPurchaseDialog';
import DebitNotesTab from '../../purchasing/DebitNotesTab';
import SupplierBillsTab from '../../purchasing/SupplierBillsTab';
import PriceHistoryTab from '../../purchasing/PriceHistoryTab';
import LandedCostPanel from '../../purchasing/LandedCostPanel';
import { approvalNotice } from '../../approvals/approvalData';
import { purchasePrintOptions } from '../../purchasing/purchasePrint';
import { printReportAsPdf } from '../../utils/printReport';
import { downloadCsv } from '../../utils/csvExport';
import useUrlParams from '../../utils/useUrlParams';
import AttachmentsPanel from '../../attachments/AttachmentsPanel';
import { formatDate, formatMoney } from '../../utils/format';

// Tab names the address may carry, in the order the tabs are shown.
const URL_TABS = ['orders', 'returns', 'payables', 'requisitions', 'receipts', 'debit-notes', 'bills', 'prices'];

const PurchasePage = () => {
  const [purchases, setPurchases] = useState([]);
  const [filteredPurchases, setFilteredPurchases] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [supplierFilter, setSupplierFilter] = useState('all');
  const [selectedPurchase, setSelectedPurchase] = useState(null);
  const [openDialog, setOpenDialog] = useState(false);
  const [anchorEl, setAnchorEl] = useState(null);
  const [selectedRow, setSelectedRow] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [newOpen, setNewOpen] = useState(false);
  const [editPo, setEditPo] = useState(null);
  const [receivePo, setReceivePo] = useState(null);
  const [returnPo, setReturnPo] = useState(null);
  const [payPo, setPayPo] = useState(null);
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [activeTab, setActiveTab] = useState(0);
  const [returnsVersion, setReturnsVersion] = useState(0);
  const rowsPerPage = 10;
  useUrlParams((params) => {
    const tab = URL_TABS.indexOf(params.get('tab'));
    if (tab >= 0) setActiveTab(tab);
  });

  // List rows come from GET /purchasing/purchase-orders (no items); the detail dialog loads them.
  const normalizePurchase = (p) => ({
    id: p.po_uuid,
    po_uuid: p.po_uuid,
    purchaseNumber: p.po_number || '',
    supplierName: p.supplier_name || '',
    supplierPhone: p.supplier_phone || '',
    warehouseName: p.warehouse_name || '',
    date: p.purchase_date ? String(p.purchase_date).slice(0, 10) : '',
    time: '',
    items: [],
    subtotal: Number(p.total_amount ?? 0),
    discount: 0,
    tax: 0,
    total: Number(p.total_amount ?? 0),
    paid: Number(p.paid_amount ?? 0),
    due: Number(p.due_amount ?? 0),
    payable: Number(p.payable ?? p.due_amount ?? 0),
    status: p.status || 'pending',
    deliveryDate: p.expected_delivery_date || null,
    dueDate: p.due_date || null,
    notes: p.notes || '',
  });

  const fetchPurchases = async () => {
    setLoading(true);
    try {
      const data = await purchasingApi.listPurchaseOrders();
      const normalized = (Array.isArray(data) ? data : []).map(normalizePurchase);
      setPurchases(normalized);
      setFilteredPurchases(normalized);
    } catch (err) {
      console.error('Purchase load error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPurchases();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Filter purchases based on search and filters
  useEffect(() => {
    let filtered = [...purchases];

    // Search filter
    if (searchTerm) {
      filtered = filtered.filter(purchase =>
        purchase.purchaseNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
        purchase.supplierName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        purchase.supplierPhone.includes(searchTerm)
      );
    }

    // Status filter
    if (statusFilter !== 'all') {
      filtered = filtered.filter(purchase => purchase.status === statusFilter);
    }

    // Supplier filter
    if (supplierFilter !== 'all') {
      filtered = filtered.filter(purchase => purchase.supplierName === supplierFilter);
    }

    setFilteredPurchases(filtered);
    setPage(1); // Reset to first page when filters change
  }, [searchTerm, statusFilter, supplierFilter, purchases]);

  // Get unique suppliers
  const suppliers = [...new Set(purchases.map(purchase => purchase.supplierName))];

  // Calculate statistics
  const totalPurchases = filteredPurchases.length;
  const totalAmount = filteredPurchases.reduce((sum, purchase) => sum + purchase.total, 0);
  const pendingPurchases = filteredPurchases.filter(p => p.status === 'pending').length;
  const completedPurchases = filteredPurchases.filter(p => p.status === 'received').length;
  // Pagination
  const paginatedPurchases = filteredPurchases.slice(
    (page - 1) * rowsPerPage,
    page * rowsPerPage
  );

  const handleView = async (purchase) => {
    setSelectedPurchase({ ...purchase, detail: null });
    setActionError('');
    setOpenDialog(true);
    setAnchorEl(null);
    try {
      const [full, paid] = await Promise.all([
        purchasingApi.getPurchaseOrder(purchase.id),
        purchasingApi.listPurchasePayments(purchase.id).catch(() => []),
      ]);
      const detail = normalizeDetail(full);
      setSelectedPurchase({ ...purchase, paid: detail.paid, payable: detail.payable, detail, payments: (Array.isArray(paid) ? paid : []).map(normalizePayment) });
    } catch (err) {
      console.error('Purchase detail load error:', err);
    }
  };

  const handlePaid = (result) => {
    setPayPo(null);
    setOpenDialog(false);
    setNotice(approvalNotice(result) || 'পেমেন্ট সংরক্ষিত হয়েছে');
    fetchPurchases();
  };

  const handleAdvanceApplied = () => {
    setOpenDialog(false);
    setNotice('অগ্রিম থেকে সমন্বয় হয়েছে');
    fetchPurchases();
  };

  const handleReturned = () => {
    setReturnPo(null);
    setOpenDialog(false);
    setNotice('ফেরত হয়েছে, স্টক কমেছে');
    setReturnsVersion((v) => v + 1);
    fetchPurchases();
  };

  // Approve or cancel; the server decides whether the change is allowed and says why not.
  const changeStatus = async (purchase, status, doneNotice) => {
    setActionError('');
    try {
      await purchasingApi.updatePurchaseOrderStatus(purchase.id, { status });
      setOpenDialog(false);
      setNotice(doneNotice);
      fetchPurchases();
    } catch (err) {
      setActionError(apiMessage(err, 'স্ট্যাটাস বদলানো যায়নি'));
    }
  };

  const handleReceived = (result) => {
    setReceivePo(null);
    setOpenDialog(false);
    setNotice(`পণ্য গ্রহণ লেখা হয়েছে${result?.grn_number ? `; গ্রহণ রশিদ ${result.grn_number}` : ''}`);
    fetchPurchases();
  };

  const handleMenuOpen = (event, purchase) => {
    setAnchorEl(event.currentTarget);
    setSelectedRow(purchase.id);
  };

  const handleMenuClose = () => {
    setAnchorEl(null);
    setSelectedRow(null);
  };

  /** Print one order as the server has it (the browser's print dialog also saves it as a PDF). */
  const handlePrint = async (purchase) => {
    handleMenuClose();
    if (!purchase) return;
    try {
      const detail = purchase.detail || normalizeDetail(await purchasingApi.getPurchaseOrder(purchase.id));
      if (!printReportAsPdf(purchasePrintOptions(detail))) {
        setActionError('প্রিন্ট উইন্ডো খোলা যায়নি। ব্রাউজারে পপ-আপ চালু করুন।');
      }
    } catch (err) {
      setActionError(apiMessage(err, 'ক্রয় আদেশ প্রিন্ট করা যায়নি'));
    }
  };

  const getStatusColor = statusColor;
  const getStatusText = statusLabel;

  return (
    <Box>
      {/* Header Section */}
      <Box sx={{ mb: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
        <Typography variant="h4" sx={{ fontWeight: 600 }}>
          ক্রয় তালিকা
        </Typography>
        <Box sx={{ display: 'flex', gap: 2 }}>
          <Button
            variant="outlined"
            startIcon={<RefreshIcon />}
            onClick={fetchPurchases}
          >
            রিফ্রেশ করুন
          </Button>
          <Button
            variant="outlined"
            startIcon={<DownloadIcon />}
            disabled={activeTab !== 0 || filteredPurchases.length === 0}
            onClick={() => downloadCsv({
              filename: 'purchase-orders',
              columns: [
                { label: 'ক্রয় নম্বর', key: 'purchaseNumber' },
                { label: 'তারিখ', key: 'date' },
                { label: 'সরবরাহকারী', key: 'supplierName' },
                { label: 'ফোন', key: 'supplierPhone' },
                { label: 'গুদাম', key: 'warehouseName' },
                { label: 'মোট', value: (r) => r.total.toFixed(2) },
                { label: 'পরিশোধিত', value: (r) => r.paid.toFixed(2) },
                { label: 'বাকি', value: (r) => r.payable.toFixed(2) },
                { label: 'অবস্থা', value: (r) => statusLabel(r.status) },
              ],
              rows: filteredPurchases,
            })}
          >
            এক্সপোর্ট
          </Button>
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={() => setNewOpen(true)}
            sx={{
              background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
              '&:hover': {
                background: 'linear-gradient(135deg, #5568d3 0%, #6a4190 100%)',
              },
            }}
          >
            নতুন ক্রয়
          </Button>
        </Box>
      </Box>

      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}

      <Tabs
        value={activeTab}
        onChange={(_, v) => setActiveTab(v)}
        variant="scrollable"
        scrollButtons="auto"
        sx={{ mb: 3, borderBottom: 1, borderColor: 'divider' }}
      >
        <Tab label="ক্রয় আদেশ" />
        <Tab label="ক্রয় ফেরত" />
        <Tab label="সরবরাহকারী দেনা ও বকেয়া" />
        <Tab label="চাহিদাপত্র" />
        <Tab label="গ্রহণ রশিদ" />
        <Tab label="ডেবিট নোট" />
        <Tab label="সরবরাহকারীর বিল" />
        <Tab label="দামের ইতিহাস" />
      </Tabs>

      {activeTab === 7 ? (
        <PriceHistoryTab />
      ) : activeTab === 6 ? (
        <SupplierBillsTab />
      ) : activeTab === 5 ? (
        <DebitNotesTab onChanged={() => { setReturnsVersion((v) => v + 1); fetchPurchases(); }} />
      ) : activeTab === 4 ? (
        <GoodsReceiptsTab />
      ) : activeTab === 3 ? (
        <RequisitionsTab onOrdered={fetchPurchases} />
      ) : activeTab === 2 ? (
        <SupplierPayablesTab refreshKey={returnsVersion} />
      ) : activeTab === 1 ? (
        <PurchaseReturnsTab refreshKey={returnsVersion} />
      ) : (
      <>
      {/* Statistics Cards */}
      <Grid container spacing={3} sx={{ mb: 3 }}>
        <Grid item xs={12} sm={6} md={3}>
          <Card>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Box>
                  <Typography variant="body2" color="text.secondary">
                    মোট ক্রয়
                  </Typography>
                  <Typography variant="h5" sx={{ fontWeight: 600 }}>
                    {totalPurchases}
                  </Typography>
                </Box>
                <PurchaseIcon sx={{ fontSize: 40, color: 'primary.main', opacity: 0.7 }} />
              </Box>
            </CardContent>
          </Card>
        </Grid>
        
        <Grid item xs={12} sm={6} md={3}>
          <Card>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Box>
                  <Typography variant="body2" color="text.secondary">
                    মোট পরিমাণ
                  </Typography>
                  <Typography variant="h5" sx={{ fontWeight: 600 }}>
                    {formatMoney(totalAmount)}
                  </Typography>
                </Box>
                <MoneyIcon sx={{ fontSize: 40, color: 'success.main', opacity: 0.7 }} />
              </Box>
            </CardContent>
          </Card>
        </Grid>
        
        <Grid item xs={12} sm={6} md={3}>
          <Card>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Box>
                  <Typography variant="body2" color="text.secondary">
                    সম্পন্ন
                  </Typography>
                  <Typography variant="h5" sx={{ fontWeight: 600, color: 'success.main' }}>
                    {completedPurchases}
                  </Typography>
                </Box>
                <Avatar sx={{ bgcolor: 'success.main', opacity: 0.7 }}>
                  <CheckCircleIcon />
                </Avatar>
              </Box>
            </CardContent>
          </Card>
        </Grid>
        
        <Grid item xs={12} sm={6} md={3}>
          <Card>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Box>
                  <Typography variant="body2" color="text.secondary">
                    অপেক্ষমাণ
                  </Typography>
                  <Typography variant="h5" sx={{ fontWeight: 600, color: 'warning.main' }}>
                    {pendingPurchases}
                  </Typography>
                </Box>
                <Avatar sx={{ bgcolor: 'warning.main', opacity: 0.7 }}>
                  ⏱
                </Avatar>
              </Box>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Search and Filter Section */}
      <Paper sx={{ p: 2, mb: 3 }}>
        <Grid container spacing={2} alignItems="center">
          <Grid item xs={12} md={4}>
            <TextField
              fullWidth
              placeholder="ক্রয় নম্বর, সরবরাহকারীর নাম বা ফোন দিয়ে খুঁজুন..."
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
          </Grid>
          
          <Grid item xs={12} sm={6} md={2}>
            <FormControl fullWidth>
              <InputLabel>স্ট্যাটাস</InputLabel>
              <Select
                value={statusFilter}
                label="স্ট্যাটাস"
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <MenuItem value="all">সকল</MenuItem>
                <MenuItem value="pending">অপেক্ষমাণ</MenuItem>
                <MenuItem value="approved">অনুমোদিত</MenuItem>
                <MenuItem value="partial">আংশিক গৃহীত</MenuItem>
                <MenuItem value="received">গৃহীত</MenuItem>
                <MenuItem value="cancelled">বাতিল</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          
          <Grid item xs={12} sm={6} md={3}>
            <FormControl fullWidth>
              <InputLabel>সরবরাহকারী</InputLabel>
              <Select
                value={supplierFilter}
                label="সরবরাহকারী"
                onChange={(e) => setSupplierFilter(e.target.value)}
              >
                <MenuItem value="all">সকল</MenuItem>
                {suppliers.map(supplier => (
                  <MenuItem key={supplier} value={supplier}>{supplier}</MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>
          
        </Grid>
      </Paper>

      {/* Purchases Table */}
      <TableContainer component={Paper}>
        <Table>
          <TableHead>
            <TableRow>
              <TableCell>ক্রয় নম্বর</TableCell>
              <TableCell>সরবরাহকারী</TableCell>
              <TableCell>তারিখ</TableCell>
              <TableCell>গুদাম</TableCell>
              <TableCell>মোট পরিমাণ</TableCell>
              <TableCell>বাকি</TableCell>
              <TableCell>স্ট্যাটাস</TableCell>
              <TableCell align="right">কার্যক্রম</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {paginatedPurchases.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} align="center" sx={{ py: 4 }}>
                  <Typography variant="body1" color="text.secondary">
                    {loading ? 'লোড হচ্ছে...' : 'কোন ক্রয় পাওয়া যায়নি'}
                  </Typography>
                </TableCell>
              </TableRow>
            ) : (
              paginatedPurchases.map((purchase) => (
                <TableRow key={purchase.id} hover>
                  <TableCell>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {purchase.purchaseNumber}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Box>
                      <Typography variant="body2" sx={{ fontWeight: 500 }}>
                        {purchase.supplierName}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {purchase.supplierPhone}
                      </Typography>
                    </Box>
                  </TableCell>
                  <TableCell>
                    <Box>
                      <Typography variant="body2">
                        {formatDate(purchase.date)}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {purchase.time}
                      </Typography>
                    </Box>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">
                      {purchase.warehouseName || '—'}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {formatMoney(purchase.total)}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">
                      {formatMoney(purchase.payable)}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Chip
                      label={getStatusText(purchase.status)}
                      color={getStatusColor(purchase.status)}
                      size="small"
                    />
                  </TableCell>
                  <TableCell align="right">
                    <Tooltip title="দেখুন">
                      <IconButton
                        size="small"
                        onClick={() => handleView(purchase)}
                        color="primary"
                      >
                        <VisibilityIcon />
                      </IconButton>
                    </Tooltip>
                    <IconButton
                      size="small"
                      onClick={(e) => handleMenuOpen(e, purchase)}
                    >
                      <MoreVertIcon />
                    </IconButton>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>

      {/* Pagination */}
      {filteredPurchases.length > rowsPerPage && (
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 3 }}>
          <Pagination
            count={Math.ceil(filteredPurchases.length / rowsPerPage)}
            page={page}
            onChange={(event, value) => setPage(value)}
            color="primary"
          />
        </Box>
      )}
      </>
      )}

      {/* Action Menu */}
      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={handleMenuClose}
      >
        <MenuItem onClick={() => {
          const purchase = purchases.find(p => p.id === selectedRow);
          if (purchase) handleView(purchase);
        }}>
          <ListItemIcon>
            <VisibilityIcon fontSize="small" />
          </ListItemIcon>
          দেখুন
        </MenuItem>
        <MenuItem onClick={() => handlePrint(purchases.find(p => p.id === selectedRow))}>
          <ListItemIcon>
            <PrintIcon fontSize="small" />
          </ListItemIcon>
          প্রিন্ট করুন
        </MenuItem>
      </Menu>

      {/* View Purchase Details Dialog */}
      <Dialog
        open={openDialog}
        onClose={() => setOpenDialog(false)}
        maxWidth="md"
        fullWidth
        disableScrollLock={true}
      >
        <DialogTitle>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Typography variant="h6">
              ক্রয় বিবরণ - {selectedPurchase?.purchaseNumber}
            </Typography>
            <Box sx={{ display: 'flex', gap: 1 }}>
              <Button
                size="small"
                startIcon={<PrintIcon />}
                onClick={() => handlePrint(selectedPurchase)}
              >
                প্রিন্ট
              </Button>
            </Box>
          </Box>
        </DialogTitle>
        <DialogContent>
          {selectedPurchase && (
            <Box>
              {/* Supplier Information */}
              <Grid container spacing={2} sx={{ mb: 3 }}>
                <Grid item xs={12} md={6}>
                  <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                    সরবরাহকারীর তথ্য
                  </Typography>
                  <Typography variant="body1" sx={{ fontWeight: 600 }}>
                    {selectedPurchase.supplierName}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {selectedPurchase.supplierPhone}
                  </Typography>
                </Grid>
                <Grid item xs={12} md={6}>
                  <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                    ক্রয় তথ্য
                  </Typography>
                  <Typography variant="body2">
                    তারিখ: {formatDate(selectedPurchase.date)} {selectedPurchase.time}
                  </Typography>
                  {selectedPurchase.deliveryDate && (
                    <Typography variant="body2">
                      ডেলিভারি তারিখ: {formatDate(selectedPurchase.deliveryDate)}
                    </Typography>
                  )}
                  {selectedPurchase.dueDate && (
                    <Typography variant="body2">
                      পরিশোধের তারিখ: {formatDate(selectedPurchase.dueDate)}
                    </Typography>
                  )}
                </Grid>
              </Grid>

              {/* Items Table */}
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>পণ্যের নাম</TableCell>
                      <TableCell align="right">অর্ডার</TableCell>
                      <TableCell align="right">গৃহীত</TableCell>
                      <TableCell align="right">দর</TableCell>
                      <TableCell align="right">মোট</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {!selectedPurchase.detail && (
                      <TableRow><TableCell colSpan={5}>লোড হচ্ছে...</TableCell></TableRow>
                    )}
                    {(selectedPurchase.detail?.items || []).map((item, index) => (
                      <TableRow key={index}>
                        <TableCell>{item.name}</TableCell>
                        <TableCell align="right">{item.ordered}</TableCell>
                        <TableCell align="right">{item.received}</TableCell>
                        <TableCell align="right">{formatMoney(item.unitCost)}</TableCell>
                        <TableCell align="right">{formatMoney(item.total)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableBody>
                    <TableRow>
                      <TableCell colSpan={4} align="right" sx={{ fontWeight: 600, fontSize: '1.1rem' }}>
                        মোট:
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 600, fontSize: '1.1rem' }}>
                        {formatMoney(selectedPurchase.total)}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </TableContainer>

              {/* Goods received notes of this order */}
              <Box sx={{ mt: 3 }}>
                <Typography variant="subtitle2" gutterBottom>পণ্য গ্রহণ রশিদ</Typography>
                <GoodsReceiptsTab poId={selectedPurchase.id} />
              </Box>

              {/* Landed cost: money paid to bring the goods in */}
              {selectedPurchase.detail && (
                <Box sx={{ mt: 3 }}>
                  <LandedCostPanel order={selectedPurchase.detail} onSaved={fetchPurchases} />
                </Box>
              )}

              {/* Payment Information */}
              <Box sx={{ mt: 3, p: 2, bgcolor: 'grey.50', borderRadius: 1 }}>
                <Typography variant="subtitle2" gutterBottom>
                  পেমেন্ট তথ্য
                </Typography>
                <Typography variant="body2">
                  মোট: {formatMoney(selectedPurchase.total)} · পরিশোধ: {formatMoney(selectedPurchase.paid)} · বাকি: {formatMoney(selectedPurchase.payable)}
                </Typography>
                {(selectedPurchase.payments || []).length > 0 && (
                  <Table size="small" sx={{ mt: 1 }}>
                    <TableBody>
                      {selectedPurchase.payments.map((pay) => (
                        <TableRow key={pay.id}>
                          <TableCell>{pay.number}</TableCell>
                          <TableCell>{pay.date ? formatDate(pay.date) : ''}</TableCell>
                          <TableCell>{pay.methodName}{pay.reference ? ` · ${pay.reference}` : ''}</TableCell>
                          <TableCell align="right">{formatMoney(pay.amount)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
                <Typography variant="body2" component="div">
                  স্ট্যাটাস: <Chip label={getStatusText(selectedPurchase.status)} color={getStatusColor(selectedPurchase.status)} size="small" sx={{ ml: 1 }} />
                </Typography>
                {selectedPurchase.notes && (
                  <Typography variant="body2" sx={{ mt: 1 }}>
                    নোট: {selectedPurchase.notes}
                  </Typography>
                )}
                {selectedPurchase.detail && selectedPurchase.status !== 'cancelled' && (
                  <ApplyAdvancePanel order={selectedPurchase.detail} onApplied={handleAdvanceApplied} />
                )}
                <AttachmentsPanel entityType="purchase_order" entityUuid={selectedPurchase.id} />
              </Box>
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          {actionError && <Alert severity="error" sx={{ mr: 'auto' }}>{actionError}</Alert>}
          {selectedPurchase?.detail && canPay(selectedPurchase.detail) && (
            <Button onClick={() => setPayPo(selectedPurchase.detail)}>
              সরবরাহকারীকে পেমেন্ট
            </Button>
          )}
          {selectedPurchase?.detail && canEdit(selectedPurchase.detail) && (
            <Button onClick={() => { setEditPo(selectedPurchase.detail); setOpenDialog(false); }}>
              সম্পাদনা করুন
            </Button>
          )}
          {selectedPurchase?.detail && canApprove(selectedPurchase.status) && (
            <Button onClick={() => changeStatus(selectedPurchase, 'approved', 'ক্রয় আদেশ অনুমোদিত হয়েছে')}>
              অনুমোদন করুন
            </Button>
          )}
          {selectedPurchase?.detail && canCancel(selectedPurchase.detail) && (
            <Button color="error" onClick={() => changeStatus(selectedPurchase, 'cancelled', 'ক্রয় আদেশ বাতিল হয়েছে')}>
              ক্রয় আদেশ বাতিল করুন
            </Button>
          )}
          {selectedPurchase?.detail && canReturn(selectedPurchase.detail) && (
            <Button onClick={() => setReturnPo(selectedPurchase.detail)}>
              সরবরাহকারীকে ফেরত
            </Button>
          )}
          {selectedPurchase?.detail && canReceive(selectedPurchase.status) && (
            <Button variant="contained" onClick={() => setReceivePo(selectedPurchase.detail)}>
              পণ্য গ্রহণ করুন
            </Button>
          )}
          <Button onClick={() => setOpenDialog(false)}>বন্ধ করুন</Button>
        </DialogActions>
      </Dialog>

      <NewPurchaseDialog
        open={newOpen}
        onClose={() => setNewOpen(false)}
        onCreated={(order) => { setNewOpen(false); setNotice(approvalNotice(order) || 'ক্রয় তৈরি হয়েছে'); fetchPurchases(); }}
      />
      {editPo && (
        <NewPurchaseDialog
          open
          order={editPo}
          onClose={() => setEditPo(null)}
          onCreated={(order) => { setEditPo(null); setNotice(approvalNotice(order) || 'ক্রয় আদেশ বদলানো হয়েছে'); fetchPurchases(); }}
        />
      )}
      <PayPurchaseDialog
        open={Boolean(payPo)}
        po={payPo}
        onClose={() => setPayPo(null)}
        onPaid={handlePaid}
      />
      <PurchaseReturnDialog
        open={Boolean(returnPo)}
        po={returnPo}
        onClose={() => setReturnPo(null)}
        onReturned={handleReturned}
      />
      <ReceiveGoodsDialog
        open={Boolean(receivePo)}
        po={receivePo}
        onClose={() => setReceivePo(null)}
        onReceived={handleReceived}
      />
    </Box>
  );
};

export default PurchasePage;

