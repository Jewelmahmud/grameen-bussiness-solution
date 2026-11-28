import React, { useCallback, useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Grid,
  Paper,
  TextField,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  IconButton,
  Chip,
  InputAdornment,
  Card,
  CardContent,
  Avatar,
  Tooltip,
  Menu,
  MenuItem,
  ListItemIcon,
  Pagination,
  Tabs,
  Tab
} from '@mui/material';
import {
  Search as SearchIcon,
  Visibility as VisibilityIcon,
  MoreVert as MoreVertIcon,
  AttachMoney as MoneyIcon,
  ShoppingCart as CartIcon,
  LocalShipping as ChallanIcon,
  ReceiptLong as VatIcon
} from '@mui/icons-material';
import { salesApi } from '../../services/ErpApiService';
import QuotationsTab from '../../sales/QuotationsTab';
import DeliveryChallanDialog from '../../sales/DeliveryChallanDialog';
import DeliveriesDialog from '../../sales/DeliveriesDialog';
import ProformaTab from '../../sales/ProformaTab';
import SalesOrdersTab from '../../sales/SalesOrdersTab';
import Mushak63Dialog from '../../vat/Mushak63Dialog';
import InvoiceDialog from '../../sales/InvoiceDialog';
import ListExportButtons from '../../components/ListExportButtons';
import useUrlParams from '../../utils/useUrlParams';
import { formatDate, formatMoney, formatTime } from '../../utils/format';

const URL_TABS = { quotations: 1, proformas: 2, orders: 3 };

const SalesListPage = () => {
  const [activeTab, setActiveTab] = useState(0);
  const [challanOrderUuid, setChallanOrderUuid] = useState(null);
  const [deliveryOrderUuid, setDeliveryOrderUuid] = useState(null);
  const [mushakOrderUuid, setMushakOrderUuid] = useState(null);
  const [sales, setSales] = useState([]);
  const [filteredSales, setFilteredSales] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sourceFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('all');
  const [invoiceUuid, setInvoiceUuid] = useState(null);
  const [anchorEl, setAnchorEl] = useState(null);
  const [selectedRow, setSelectedRow] = useState(null);
  const [page, setPage] = useState(1);
  const [, setLoading] = useState(true);
  const rowsPerPage = 10;

  // From the header search: a tab, a number to look for, or one sale's invoice.
  useUrlParams((params) => {
    const tab = URL_TABS[params.get('tab')];
    const q = params.get('q');
    if (tab !== undefined) setActiveTab(tab);
    if (q !== null) { setSearchTerm(q); if (tab === undefined) setActiveTab(0); }
    if (params.get('invoice')) setInvoiceUuid(params.get('invoice'));
  });

  const normalizeSale = (s) => ({
    id: s.order_uuid,
    order_uuid: s.order_uuid,
    invoiceNumber: s.order_number || s.invoice_number || '',
    customerName: s.customer_name || 'ওয়াক-ইন',
    customerPhone: s.customer_phone || '',
    date: s.order_date || (s.created_at ? s.created_at.slice(0, 10) : ''),
    time: formatTime(s.created_at),
    itemCount: Number(s.item_count ?? (Array.isArray(s.items) ? s.items.length : 0)),
    salesPerson: s.salesperson_name || '—',
    total: Number(s.total_amount ?? 0),
    paymentMethod: s.payment_method || 'cash',
    status: s.status || 'completed',
    source: s.sale_type || 'pos',
  });

  const fetchSales = useCallback(async () => {
    setLoading(true);
    try {
      const data = await salesApi.listSales({ limit: 200 });
      const normalized = (Array.isArray(data) ? data : [])
        .filter((s) => !['quotation', 'proforma', 'sales_order'].includes(s.sale_type))
        .map(normalizeSale);
      setSales(normalized);
      setFilteredSales(normalized);
    } catch (err) {
      console.error('Sales load error:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSales();
  }, [fetchSales]);


  // Filter sales based on search and filters
  useEffect(() => {
    let filtered = [...sales];

    // Search filter
    if (searchTerm) {
      filtered = filtered.filter(sale =>
        sale.invoiceNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
        sale.customerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        sale.customerPhone.includes(searchTerm)
      );
    }

    // Status filter
    if (statusFilter !== 'all') {
      filtered = filtered.filter(sale => sale.status === statusFilter);
    }

    // Date filter
    if (dateFilter !== 'all') {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      
      filtered = filtered.filter(sale => {
        const saleDate = new Date(sale.date);
        saleDate.setHours(0, 0, 0, 0);
        
        switch (dateFilter) {
          case 'today':
            return saleDate.getTime() === today.getTime();
          case 'week':
            const weekAgo = new Date(today);
            weekAgo.setDate(weekAgo.getDate() - 7);
            return saleDate >= weekAgo;
          case 'month':
            const monthAgo = new Date(today);
            monthAgo.setMonth(monthAgo.getMonth() - 1);
            return saleDate >= monthAgo;
          default:
            return true;
        }
      });
    }

    setFilteredSales(filtered);
    setPage(1); // Reset to first page when filters change
  }, [searchTerm, statusFilter, sourceFilter, dateFilter, sales]);

  // Calculate statistics
  const totalSales = filteredSales.length;
  const totalAmount = filteredSales.reduce((sum, sale) => sum + sale.total, 0);
  const completedSales = filteredSales.filter(s => s.status === 'completed').length;
  const pendingSales = filteredSales.filter(s => s.status === 'pending').length;

  // Pagination
  const paginatedSales = filteredSales.slice(
    (page - 1) * rowsPerPage,
    page * rowsPerPage
  );

  const handleView = (sale) => {
    handleMenuClose();
    setInvoiceUuid(sale.order_uuid);
  };

  const handleMenuOpen = (event, sale) => {
    setAnchorEl(event.currentTarget);
    setSelectedRow(sale.id);
  };

  const handleMenuClose = () => {
    setAnchorEl(null);
    setSelectedRow(null);
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'completed':
        return 'success';
      case 'pending':
        return 'warning';
      case 'cancelled':
        return 'error';
      default:
        return 'default';
    }
  };

  const getStatusText = (status) => {
    switch (status) {
      case 'completed':
        return 'সম্পন্ন';
      case 'pending':
        return 'অপেক্ষমাণ';
      case 'cancelled':
        return 'বাতিল';
      default:
        return status;
    }
  };

  const getPaymentMethodText = (method) => {
    switch (method) {
      case 'cash':
        return 'নগদ';
      case 'card':
        return 'কার্ড';
      case 'mobile':
      case 'mobile_banking':
        return 'মোবাইল';
      case 'bank':
      case 'bank_transfer':
        return 'ব্যাংক';
      case 'halkhata':
      case 'credit':
        return 'বাকি';
      case 'split':
        return 'একাধিক';
      default:
        return method;
    }
  };

  const getSourceText = (source) => {
    switch (source) {
      case 'pos':
        return 'POS';
      case 'grameen_bazar':
        return 'গ্রামীণ বাজার';
      case 'website':
        return 'ওয়েবসাইট';
      default:
        return source || 'N/A';
    }
  };

  const getSourceColor = (source) => {
    switch (source) {
      case 'pos':
        return 'primary';
      case 'grameen_bazar':
        return 'success';
      case 'website':
        return 'info';
      default:
        return 'default';
    }
  };

  const exportColumns = [
    { label: 'ইনভয়েস নম্বর', value: (s) => s.invoiceNumber },
    { label: 'গ্রাহক', value: (s) => s.customerName },
    { label: 'ফোন', value: (s) => s.customerPhone },
    { label: 'তারিখ', value: (s) => s.date, text: (s) => formatDate(s.date) },
    { label: 'বিক্রয়কর্মী', value: (s) => s.salesPerson },
    { label: 'মোট', value: (s) => s.total, text: (s) => formatMoney(s.total) },
    { label: 'পেমেন্ট', value: (s) => getPaymentMethodText(s.paymentMethod) },
    { label: 'স্ট্যাটাস', value: (s) => getStatusText(s.status) },
  ];

  return (
    <Box>
      {/* Header Section */}
      <Box sx={{ mb: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
        <Typography variant="h4" sx={{ fontWeight: 600 }}>
          বিক্রয় তালিকা
        </Typography>
      </Box>

      <Tabs
        value={activeTab}
        onChange={(_, v) => setActiveTab(v)}
        sx={{ mb: 3, borderBottom: 1, borderColor: 'divider' }}
      >
        <Tab label="বিক্রয় তালিকা" />
        <Tab label="কোটেশন" />
        <Tab label="প্রোফর্মা" />
        <Tab label="সেলস অর্ডার" />
      </Tabs>

      {activeTab === 1 ? (
        <QuotationsTab onConverted={() => { fetchSales(); setActiveTab(0); }} />
      ) : activeTab === 2 ? (
        <ProformaTab />
      ) : activeTab === 3 ? (
        <SalesOrdersTab onDelivered={fetchSales} />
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
                    মোট বিক্রয়
                  </Typography>
                  <Typography variant="h5" sx={{ fontWeight: 600 }}>
                    {totalSales}
                  </Typography>
                </Box>
                <CartIcon sx={{ fontSize: 40, color: 'primary.main', opacity: 0.7 }} />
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
                    {completedSales}
                  </Typography>
                </Box>
                <Avatar sx={{ bgcolor: 'success.main', opacity: 0.7 }}>
                  ✓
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
                    {pendingSales}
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
              placeholder="ইনভয়েস নম্বর, গ্রাহকের নাম বা ফোন দিয়ে খুঁজুন..."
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
            <TextField
              fullWidth
              select
              label="স্ট্যাটাস"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              SelectProps={{
                native: true,
              }}
            >
              <option value="all">সকল</option>
              <option value="completed">সম্পন্ন</option>
              <option value="pending">অপেক্ষমাণ</option>
              <option value="cancelled">বাতিল</option>
            </TextField>
          </Grid>
          
          <Grid item xs={12} sm={6} md={2}>
            <TextField
              fullWidth
              select
              label="তারিখ"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              SelectProps={{
                native: true,
              }}
            >
              <option value="all">সকল</option>
              <option value="today">আজ</option>
              <option value="week">সপ্তাহ</option>
              <option value="month">মাস</option>
            </TextField>
          </Grid>
          
          <Grid item xs={12} md={4} sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
            <ListExportButtons title="বিক্রয় তালিকা" filename="sales" columns={exportColumns} rows={filteredSales} />
          </Grid>
        </Grid>
      </Paper>

      {/* Sales Table */}
      <TableContainer component={Paper}>
        <Table>
          <TableHead>
            <TableRow>
              <TableCell>ইনভয়েস নম্বর</TableCell>
              <TableCell>গ্রাহক</TableCell>
              <TableCell>তারিখ</TableCell>
              <TableCell>সোর্স</TableCell>
              <TableCell>আইটেম</TableCell>
              <TableCell>বিক্রয়কর্মী</TableCell>
              <TableCell>মোট পরিমাণ</TableCell>
              <TableCell>পেমেন্ট</TableCell>
              <TableCell>স্ট্যাটাস</TableCell>
              <TableCell align="right">কার্যক্রম</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {paginatedSales.length === 0 ? (
              <TableRow>
                <TableCell colSpan={10} align="center" sx={{ py: 4 }}>
                  <Typography variant="body1" color="text.secondary">
                    কোন বিক্রয় পাওয়া যায়নি
                  </Typography>
                </TableCell>
              </TableRow>
            ) : (
              paginatedSales.map((sale) => (
                <TableRow key={sale.id} hover>
                  <TableCell>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {sale.invoiceNumber}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Box>
                      <Typography variant="body2" sx={{ fontWeight: 500 }}>
                        {sale.customerName}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {sale.customerPhone}
                      </Typography>
                    </Box>
                  </TableCell>
                  <TableCell>
                    <Box>
                      <Typography variant="body2">
                        {formatDate(sale.date)}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {sale.time}
                      </Typography>
                    </Box>
                  </TableCell>
                  <TableCell>
                    <Chip
                      label={getSourceText(sale.source)}
                      color={getSourceColor(sale.source)}
                      size="small"
                      variant="outlined"
                    />
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">
                      {sale.itemCount} টি আইটেম
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">{sale.salesPerson}</Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {formatMoney(sale.total)}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Chip
                      label={getPaymentMethodText(sale.paymentMethod)}
                      size="small"
                      variant="outlined"
                    />
                  </TableCell>
                  <TableCell>
                    <Chip
                      label={getStatusText(sale.status)}
                      color={getStatusColor(sale.status)}
                      size="small"
                    />
                  </TableCell>
                  <TableCell align="right">
                    <Tooltip title="ইনভয়েস">
                      <IconButton
                        size="small"
                        aria-label={`ইনভয়েস: ${sale.invoiceNumber}`}
                        onClick={() => handleView(sale)}
                        color="primary"
                      >
                        <VisibilityIcon />
                      </IconButton>
                    </Tooltip>
                    <IconButton
                      size="small"
                      onClick={(e) => handleMenuOpen(e, sale)}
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
      {filteredSales.length > rowsPerPage && (
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 3 }}>
          <Pagination
            count={Math.ceil(filteredSales.length / rowsPerPage)}
            page={page}
            onChange={(event, value) => setPage(value)}
            color="primary"
          />
        </Box>
      )}

      {/* Action Menu */}
      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={handleMenuClose}
      >
        <MenuItem onClick={() => {
          const sale = sales.find(s => s.id === selectedRow);
          if (sale) handleView(sale);
        }}>
          <ListItemIcon>
            <VisibilityIcon fontSize="small" />
          </ListItemIcon>
          ইনভয়েস, প্রিন্ট ও শেয়ার
        </MenuItem>
        <MenuItem onClick={() => {
          const sale = sales.find(s => s.id === selectedRow);
          handleMenuClose();
          if (sale) setDeliveryOrderUuid(sale.order_uuid);
        }}>
          <ListItemIcon>
            <ChallanIcon fontSize="small" />
          </ListItemIcon>
          চালান ও আংশিক ডেলিভারি
        </MenuItem>
        <MenuItem onClick={() => {
          const sale = sales.find(s => s.id === selectedRow);
          handleMenuClose();
          if (sale) setMushakOrderUuid(sale.order_uuid);
        }}>
          <ListItemIcon>
            <VatIcon fontSize="small" />
          </ListItemIcon>
          মূসক-৬.৩ (VAT)
        </MenuItem>
      </Menu>

        </>
      )}

      <DeliveriesDialog
        open={Boolean(deliveryOrderUuid)}
        orderUuid={deliveryOrderUuid}
        onClose={() => setDeliveryOrderUuid(null)}
        onFullChallan={(uuid) => { setDeliveryOrderUuid(null); setChallanOrderUuid(uuid); }}
      />
      <DeliveryChallanDialog
        open={Boolean(challanOrderUuid)}
        orderUuid={challanOrderUuid}
        onClose={() => setChallanOrderUuid(null)}
      />
      <InvoiceDialog orderUuid={invoiceUuid} onClose={() => setInvoiceUuid(null)} />
      <Mushak63Dialog
        open={Boolean(mushakOrderUuid)}
        orderUuid={mushakOrderUuid}
        onClose={() => setMushakOrderUuid(null)}
      />
    </Box>
  );
};

export default SalesListPage;

