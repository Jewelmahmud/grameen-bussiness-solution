import React, { useState, useEffect } from 'react';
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
  Card,
  CardContent,
  Avatar,
  Tooltip,
  Menu,
  MenuItem,
  ListItemIcon,
  Pagination,
  Alert,
  CircularProgress
} from '@mui/material';
import { useReturns } from '../../returns/useReturns';
import NewReturnDialog from '../../returns/NewReturnDialog';
import {
  Search as SearchIcon,
  Visibility as VisibilityIcon,
  Print as PrintIcon,
  MoreVert as MoreVertIcon,
  AssignmentReturn as ReturnsIcon,
  AttachMoney as MoneyIcon,
  Add as AddIcon
} from '@mui/icons-material';
import { formatDate, formatMoney } from '../../utils/format';
import ListExportButtons from '../../components/ListExportButtons';
import { printReportAsPdf } from '../../utils/printReport';

const ReturnsPage = () => {
  // Returns from the Grameen Business API (GET /sales/returns)
  const { returns, loading, error, reload, approve, reject } = useReturns();
  const [newReturnOpen, setNewReturnOpen] = useState(false);
  const [actionMessage, setActionMessage] = useState(null);
  const [filteredReturns, setFilteredReturns] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all', 'approved', 'pending', 'rejected'
  const [dateFilter, setDateFilter] = useState('all'); // 'all', 'today', 'week', 'month', 'custom'
  const [selectedReturn, setSelectedReturn] = useState(null);
  const [openDialog, setOpenDialog] = useState(false);
  const [anchorEl, setAnchorEl] = useState(null);
  const [selectedRow, setSelectedRow] = useState(null);
  const [page, setPage] = useState(1);
  const rowsPerPage = 10;


  // Filter returns based on search and filters
  useEffect(() => {
    let filtered = [...returns];

    // Search filter
    if (searchTerm) {
      filtered = filtered.filter(returnItem =>
        returnItem.returnNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
        returnItem.originalInvoice.toLowerCase().includes(searchTerm.toLowerCase()) ||
        returnItem.customerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        returnItem.customerPhone.includes(searchTerm)
      );
    }

    // Status filter
    if (statusFilter !== 'all') {
      filtered = filtered.filter(returnItem => returnItem.status === statusFilter);
    }

    // Date filter
    if (dateFilter !== 'all') {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      
      filtered = filtered.filter(returnItem => {
        const returnDate = new Date(returnItem.date);
        returnDate.setHours(0, 0, 0, 0);
        
        switch (dateFilter) {
          case 'today':
            return returnDate.getTime() === today.getTime();
          case 'week':
            const weekAgo = new Date(today);
            weekAgo.setDate(weekAgo.getDate() - 7);
            return returnDate >= weekAgo;
          case 'month':
            const monthAgo = new Date(today);
            monthAgo.setMonth(monthAgo.getMonth() - 1);
            return returnDate >= monthAgo;
          default:
            return true;
        }
      });
    }

    setFilteredReturns(filtered);
    setPage(1); // Reset to first page when filters change
  }, [searchTerm, statusFilter, dateFilter, returns]);

  // Calculate statistics
  const totalReturns = filteredReturns.length;
  const totalRefundAmount = filteredReturns.reduce((sum, returnItem) => sum + returnItem.refundAmount, 0);
  const approvedReturns = filteredReturns.filter(r => r.status === 'approved').length;
  const pendingReturns = filteredReturns.filter(r => r.status === 'pending').length;

  // Pagination
  const paginatedReturns = filteredReturns.slice(
    (page - 1) * rowsPerPage,
    page * rowsPerPage
  );

  const handleView = (returnItem) => {
    setSelectedReturn(returnItem);
    setOpenDialog(true);
    setAnchorEl(null);
  };

  const handleMenuOpen = (event, returnItem) => {
    setAnchorEl(event.currentTarget);
    setSelectedRow(returnItem.id);
  };

  const handleMenuClose = () => {
    setAnchorEl(null);
    setSelectedRow(null);
  };

  /** One return on its own page. */
  const handlePrint = (returnItem) => {
    handleMenuClose();
    printReportAsPdf({
      title: `বিক্রয় ফেরত ${returnItem.returnNumber}`,
      subtitle: [`তারিখ: ${formatDate(returnItem.date)}`, `ইনভয়েস: ${returnItem.originalInvoice}`, returnItem.reason && `কারণ: ${returnItem.reason}`]
        .filter(Boolean).join(' · '),
      headers: ['পণ্য', 'পরিমাণ', 'দর', 'মোট'],
      rows: [
        ...returnItem.items.map((i) => [i.name, i.returnedQuantity, formatMoney(i.price), formatMoney(i.total)]),
        ['মোট ফেরত', '', '', formatMoney(returnItem.refundAmount)],
      ],
    });
  };

  const decide = async (action, returnItem, okMessage) => {
    handleMenuClose();
    try {
      await action(returnItem.id);
      setActionMessage({ severity: 'success', text: okMessage });
    } catch (e) {
      setActionMessage({ severity: 'error', text: (e && e.response && e.response.data && e.response.data.message) || 'ফেরত আপডেট করা যায়নি' });
    }
  };

  const handleApprove = (returnItem) => decide(approve, returnItem, `${returnItem.returnNumber} অনুমোদিত হয়েছে, পণ্য স্টকে ফিরেছে`);

  const handleReject = (returnItem) => decide(reject, returnItem, `${returnItem.returnNumber} বাতিল হয়েছে`);

  const getStatusColor = (status) => {
    switch (status) {
      case 'approved':
        return 'success';
      case 'pending':
        return 'warning';
      case 'rejected':
        return 'error';
      default:
        return 'default';
    }
  };

  const getStatusText = (status) => {
    switch (status) {
      case 'approved':
        return 'অনুমোদিত';
      case 'pending':
        return 'অপেক্ষমাণ';
      case 'rejected':
        return 'প্রত্যাখ্যাত';
      default:
        return status;
    }
  };

  const getReasonText = (reason) => {
    const reasons = {
      'পণ্য ত্রুটিপূর্ণ': 'ত্রুটিপূর্ণ',
      'গ্রাহক সন্তুষ্ট নন': 'অসন্তুষ্ট',
      'ভুল পণ্য': 'ভুল পণ্য',
      'পণ্য ক্ষতিগ্রস্ত': 'ক্ষতিগ্রস্ত'
    };
    return reasons[reason] || reason;
  };

  return (
    <Box>
      {/* Header Section */}
      <Box sx={{ mb: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
        <Typography variant="h4" sx={{ fontWeight: 600 }}>
          ফেরত তালিকা
        </Typography>
        <Button
          variant="contained"
          onClick={() => setNewReturnOpen(true)}
          startIcon={<AddIcon />}
          sx={{
            background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
            '&:hover': {
              background: 'linear-gradient(135deg, #5568d3 0%, #6a4190 100%)',
            },
          }}
        >
          নতুন ফেরত
        </Button>
      </Box>

      {actionMessage && (
        <Alert severity={actionMessage.severity} sx={{ mb: 2 }} onClose={() => setActionMessage(null)}>{actionMessage.text}</Alert>
      )}
      {error && (
        <Alert severity="error" sx={{ mb: 2 }} action={<Button color="inherit" size="small" onClick={reload}>আবার চেষ্টা করুন</Button>}>
          ফেরত তালিকা লোড করা যায়নি
        </Alert>
      )}
      {loading && <Box sx={{ display: 'flex', justifyContent: 'center', py: 2 }}><CircularProgress size={28} /></Box>}

      <NewReturnDialog
        open={newReturnOpen}
        onClose={() => setNewReturnOpen(false)}
        onCreated={() => { setNewReturnOpen(false); setActionMessage({ severity: 'success', text: 'ফেরত অনুরোধ তৈরি হয়েছে (অনুমোদনের অপেক্ষায়)' }); reload(); }}
      />

      {/* Statistics Cards */}
      <Grid container spacing={3} sx={{ mb: 3 }}>
        <Grid item xs={12} sm={6} md={3}>
          <Card>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Box>
                  <Typography variant="body2" color="text.secondary">
                    মোট ফেরত
                  </Typography>
                  <Typography variant="h5" sx={{ fontWeight: 600 }}>
                    {totalReturns}
                  </Typography>
                </Box>
                <ReturnsIcon sx={{ fontSize: 40, color: 'primary.main', opacity: 0.7 }} />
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
                    মোট ফেরত পরিমাণ
                  </Typography>
                  <Typography variant="h5" sx={{ fontWeight: 600 }}>
                    {formatMoney(totalRefundAmount)}
                  </Typography>
                </Box>
                <MoneyIcon sx={{ fontSize: 40, color: 'error.main', opacity: 0.7 }} />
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
                    অনুমোদিত
                  </Typography>
                  <Typography variant="h5" sx={{ fontWeight: 600, color: 'success.main' }}>
                    {approvedReturns}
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
                    {pendingReturns}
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
              placeholder="ফেরত নম্বর, ইনভয়েস নম্বর, গ্রাহকের নাম বা ফোন দিয়ে খুঁজুন..."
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
              <option value="approved">অনুমোদিত</option>
              <option value="pending">অপেক্ষমাণ</option>
              <option value="rejected">প্রত্যাখ্যাত</option>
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
            <ListExportButtons title="বিক্রয় ফেরত" filename="sales-returns" columns={[
              { label: 'ফেরত নম্বর', value: (r) => r.returnNumber },
              { label: 'মূল ইনভয়েস', value: (r) => r.originalInvoice },
              { label: 'তারিখ', value: (r) => r.date, text: (r) => formatDate(r.date) },
              { label: 'কারণ', value: (r) => r.reason },
              { label: 'আইটেম', value: (r) => r.items.length },
              { label: 'ফেরত পরিমাণ', value: (r) => r.refundAmount, text: (r) => formatMoney(r.refundAmount) },
              { label: 'স্ট্যাটাস', value: (r) => getStatusText(r.status) },
            ]} rows={filteredReturns} />
          </Grid>
        </Grid>
      </Paper>

      {/* Returns Table */}
      <TableContainer component={Paper}>
        <Table>
          <TableHead>
            <TableRow>
              <TableCell>ফেরত নম্বর</TableCell>
              <TableCell>মূল ইনভয়েস</TableCell>
              <TableCell>গ্রাহক</TableCell>
              <TableCell>তারিখ</TableCell>
              <TableCell>কারণ</TableCell>
              <TableCell>আইটেম</TableCell>
              <TableCell>ফেরত পরিমাণ</TableCell>
              <TableCell>স্ট্যাটাস</TableCell>
              <TableCell align="right">কার্যক্রম</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {paginatedReturns.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} align="center" sx={{ py: 4 }}>
                  <Typography variant="body1" color="text.secondary">
                    কোন ফেরত পাওয়া যায়নি
                  </Typography>
                </TableCell>
              </TableRow>
            ) : (
              paginatedReturns.map((returnItem) => (
                <TableRow key={returnItem.id} hover>
                  <TableCell>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {returnItem.returnNumber}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" color="text.secondary">
                      {returnItem.originalInvoice}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Box>
                      <Typography variant="body2" sx={{ fontWeight: 500 }}>
                        {returnItem.customerName}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {returnItem.customerPhone}
                      </Typography>
                    </Box>
                  </TableCell>
                  <TableCell>
                    <Box>
                      <Typography variant="body2">
                        {formatDate(returnItem.date)}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {returnItem.time}
                      </Typography>
                    </Box>
                  </TableCell>
                  <TableCell>
                    <Chip
                      label={getReasonText(returnItem.reason)}
                      size="small"
                      variant="outlined"
                      color="default"
                    />
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">
                      {returnItem.items.length} টি আইটেম
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" sx={{ fontWeight: 600, color: 'error.main' }}>
                      {formatMoney(returnItem.refundAmount)}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Chip
                      label={getStatusText(returnItem.status)}
                      color={getStatusColor(returnItem.status)}
                      size="small"
                    />
                  </TableCell>
                  <TableCell align="right">
                    <Tooltip title="দেখুন">
                      <IconButton
                        size="small"
                        onClick={() => handleView(returnItem)}
                        color="primary"
                      >
                        <VisibilityIcon />
                      </IconButton>
                    </Tooltip>
                    <IconButton
                      size="small"
                      onClick={(e) => handleMenuOpen(e, returnItem)}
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
      {filteredReturns.length > rowsPerPage && (
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 3 }}>
          <Pagination
            count={Math.ceil(filteredReturns.length / rowsPerPage)}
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
          const returnItem = returns.find(r => r.id === selectedRow);
          if (returnItem) handleView(returnItem);
        }}>
          <ListItemIcon>
            <VisibilityIcon fontSize="small" />
          </ListItemIcon>
          দেখুন
        </MenuItem>
        {(() => {
          const returnItem = returns.find(r => r.id === selectedRow);
          if (returnItem && returnItem.status === 'pending') {
            return (
              <>
                <MenuItem onClick={() => {
                  if (returnItem) handleApprove(returnItem);
                }}>
                  <ListItemIcon>
                    <ReturnsIcon fontSize="small" />
                  </ListItemIcon>
                  অনুমোদন করুন
                </MenuItem>
                <MenuItem onClick={() => {
                  if (returnItem) handleReject(returnItem);
                }}>
                  <ListItemIcon>
                    <ReturnsIcon fontSize="small" />
                  </ListItemIcon>
                  প্রত্যাখ্যান করুন
                </MenuItem>
              </>
            );
          }
          return null;
        })()}
        <MenuItem onClick={() => {
          const returnItem = returns.find(r => r.id === selectedRow);
          if (returnItem) handlePrint(returnItem);
        }}>
          <ListItemIcon>
            <PrintIcon fontSize="small" />
          </ListItemIcon>
          প্রিন্ট করুন
        </MenuItem>
      </Menu>

      {/* View Return Details Dialog */}
      <Dialog
        open={openDialog}
        onClose={() => setOpenDialog(false)}
        maxWidth="sm"
        fullWidth
        disableScrollLock={true}
      >
        <DialogTitle sx={{ 
          background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
          color: 'white',
          py: 2
        }}>
          <Box display="flex" alignItems="center" justifyContent="space-between">
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <ReturnsIcon />
              <Typography variant="h6" sx={{ fontWeight: 700 }}>
                ফেরত বিবরণ
              </Typography>
            </Box>
          </Box>
        </DialogTitle>
        <DialogContent sx={{ p: 0 }}>
          {selectedReturn && (
            <Box
              sx={{
                px: 3,
                py: 2,
                '@media print': {
                  '@page': {
                    size: 'auto',
                    margin: '0mm',
                  },
                  body: {
                    margin: 0,
                    padding: '0 10mm',
                  },
                  '#return-to-print': {
                    padding: '0 15px',
                  },
                },
              }}
              id="return-to-print"
            >
              {/* Return Header */}
              <Box
                sx={{
                  textAlign: 'center',
                  borderBottom: '2px solid',
                  borderColor: 'error.main',
                  pb: 2,
                  mb: 2,
                }}
              >
                <Typography variant="h5" sx={{ fontWeight: 700, mb: 1, color: 'error.main' }}>
                  ফেরত নোটিশ
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  হাবিব ট্রেডার্স
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  ধানমন্ডি, ঢাকা-১২০৫, বাংলাদেশ
                </Typography>
              </Box>

              {/* Return Details */}
              <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 2, pb: 2, borderBottom: '1px dashed', borderColor: 'divider' }}>
                <Box>
                  <Typography variant="body2" color="text.secondary">
                    ফেরত নম্বর
                  </Typography>
                  <Typography variant="body1" sx={{ fontWeight: 600 }}>
                    {selectedReturn.returnNumber}
                  </Typography>
                </Box>
                <Box sx={{ textAlign: 'right' }}>
                  <Typography variant="body2" color="text.secondary">
                    মূল ইনভয়েস
                  </Typography>
                  <Typography variant="body1" sx={{ fontWeight: 600 }}>
                    {selectedReturn.originalInvoice}
                  </Typography>
                </Box>
              </Box>

              <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 2, pb: 2, borderBottom: '1px dashed', borderColor: 'divider' }}>
                <Box>
                  <Typography variant="body2" color="text.secondary">
                    তারিখ ও সময়
                  </Typography>
                  <Typography variant="body1" sx={{ fontWeight: 600 }}>
                    {formatDate(selectedReturn.date)} {selectedReturn.time}
                  </Typography>
                </Box>
                <Box sx={{ textAlign: 'right' }}>
                  <Typography variant="body2" color="text.secondary">
                    স্ট্যাটাস
                  </Typography>
                  <Chip
                    label={getStatusText(selectedReturn.status)}
                    color={getStatusColor(selectedReturn.status)}
                    size="small"
                  />
                </Box>
              </Box>

              {/* Customer Information */}
              <Box sx={{ mb: 2, pb: 2, borderBottom: '1px dashed', borderColor: 'divider' }}>
                <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                  গ্রাহকের নাম:
                </Typography>
                <Typography variant="body1" sx={{ fontWeight: 600, mb: 0.5 }}>
                  {selectedReturn.customerName}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {selectedReturn.customerPhone}
                </Typography>
              </Box>

              {/* Return Reason */}
              <Box sx={{ mb: 2, pb: 2, borderBottom: '1px dashed', borderColor: 'divider' }}>
                <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                  ফেরতের কারণ:
                </Typography>
                <Typography variant="body1" sx={{ fontWeight: 600 }}>
                  {selectedReturn.reason}
                </Typography>
              </Box>

              {/* Items Table */}
              <TableContainer>
                <Table size="small" sx={{ border: '1px solid', borderColor: 'divider' }}>
                  <TableHead>
                    <TableRow sx={{ bgcolor: 'grey.100' }}>
                      <TableCell sx={{ fontWeight: 600, py: 1 }}>পণ্যের নাম</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 600, py: 1 }}>ফেরত পরিমাণ</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 600, py: 1 }}>দর</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 600, py: 1 }}>মোট</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {selectedReturn.items.map((item, index) => (
                      <TableRow key={index}>
                        <TableCell sx={{ py: 1 }}>{item.name}</TableCell>
                        <TableCell align="right" sx={{ py: 1 }}>
                          {item.returnedQuantity} {item.unit}
                        </TableCell>
                        <TableCell align="right" sx={{ py: 1 }}>{formatMoney(item.price)}</TableCell>
                        <TableCell align="right" sx={{ py: 1, fontWeight: 500 }}>{formatMoney((item.price * item.returnedQuantity))}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>

              {/* Summary Section */}
              <Box sx={{ mt: 2, border: '1px solid', borderColor: 'divider', borderTop: 'none', p: 2 }}>
                <Box
                  sx={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    mt: 2,
                    pt: 2,
                    borderTop: '2px solid',
                    borderColor: 'error.main',
                  }}
                >
                  <Typography variant="h6" sx={{ fontWeight: 700 }}>
                    ফেরত পরিমাণ:
                  </Typography>
                  <Typography variant="h6" sx={{ fontWeight: 700, color: 'error.main' }}>
                    {formatMoney(selectedReturn.refundAmount)}
                  </Typography>
                </Box>
              </Box>

              {/* Approval Information */}
              {selectedReturn.status === 'approved' && selectedReturn.approvedBy && (
                <Box sx={{ mt: 2, p: 2, bgcolor: 'success.light', borderRadius: 1, opacity: 0.8 }}>
                  <Typography variant="body2" color="text.secondary">
                    অনুমোদন করেছেন:
                  </Typography>
                  <Typography variant="body1" sx={{ fontWeight: 600 }}>
                    {selectedReturn.approvedBy}
                  </Typography>
                  {selectedReturn.approvedDate && (
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                      তারিখ: {formatDate(selectedReturn.approvedDate)}
                    </Typography>
                  )}
                </Box>
              )}

              {selectedReturn.status === 'rejected' && selectedReturn.approvedBy && (
                <Box sx={{ mt: 2, p: 2, bgcolor: 'error.light', borderRadius: 1, opacity: 0.8 }}>
                  <Typography variant="body2" color="text.secondary">
                    প্রত্যাখ্যান করেছেন:
                  </Typography>
                  <Typography variant="body1" sx={{ fontWeight: 600 }}>
                    {selectedReturn.approvedBy}
                  </Typography>
                  {selectedReturn.approvedDate && (
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                      তারিখ: {formatDate(selectedReturn.approvedDate)}
                    </Typography>
                  )}
                </Box>
              )}

              {/* Notes */}
              {selectedReturn.notes && (
                <Box sx={{ mt: 2, pt: 2, borderTop: '1px dashed', borderColor: 'divider' }}>
                  <Typography variant="body2" color="text.secondary" gutterBottom>
                    মন্তব্য:
                  </Typography>
                  <Typography variant="body2">
                    {selectedReturn.notes}
                  </Typography>
                </Box>
              )}

              {/* Footer */}
              <Box
                sx={{
                  mt: 3,
                  pt: 2,
                  borderTop: '2px solid',
                  borderColor: 'error.main',
                  textAlign: 'center',
                }}
              >
                <Typography variant="body1" sx={{ fontWeight: 600, mb: 1 }}>
                  ফেরত প্রক্রিয়াকরণে ধন্যবাদ
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  www.habibtraders.com
                </Typography>
              </Box>
            </Box>
          )}
        </DialogContent>
        <DialogActions sx={{ borderTop: '1px solid', borderColor: 'divider', p: 2 }}>
          <Button onClick={() => setOpenDialog(false)}>বন্ধ করুন</Button>
          {selectedReturn && selectedReturn.status === 'pending' && (
            <>
              <Button
                variant="outlined"
                color="error"
                onClick={() => handleReject(selectedReturn)}
              >
                প্রত্যাখ্যান
              </Button>
              <Button
                variant="contained"
                color="success"
                onClick={() => handleApprove(selectedReturn)}
                sx={{
                  background: 'linear-gradient(135deg, #4caf50 0%, #2e7d32 100%)',
                  '&:hover': {
                    background: 'linear-gradient(135deg, #43a047 0%, #1b5e20 100%)',
                  },
                }}
              >
                অনুমোদন করুন
              </Button>
            </>
          )}
          <Button
            variant="contained"
            startIcon={<PrintIcon />}
            onClick={() => {
              const printContent = document.getElementById('return-to-print');
              const printWindow = window.open('', '_blank');
              printWindow.document.write(`
                <html>
                  <head>
                    <title>Return - ${selectedReturn?.returnNumber}</title>
                    <style>
                      @media print {
                        @page {
                          size: 80mm auto;
                          margin: 5mm;
                        }
                        body {
                          margin: 0;
                          padding: 0;
                          font-family: 'Kalpurush', 'SolaimanLipi', Arial, sans-serif;
                        }
                      }
                      body {
                        font-family: 'Kalpurush', 'SolaimanLipi', Arial, sans-serif;
                        padding: 10px 15px;
                        max-width: 80mm;
                        margin: 0 auto;
                      }
                      #return-to-print {
                        padding: 0 15px;
                      }
                      table {
                        width: 100%;
                        border-collapse: collapse;
                        font-size: 12px;
                      }
                      th, td {
                        padding: 5px;
                        text-align: left;
                        border-bottom: 1px solid #ddd;
                      }
                      th {
                        background-color: #f5f5f5;
                        font-weight: bold;
                      }
                      .text-right {
                        text-align: right;
                      }
                      .text-center {
                        text-align: center;
                      }
                    </style>
                  </head>
                  <body>
                    ${printContent.innerHTML}
                  </body>
                </html>
              `);
              printWindow.document.close();
              printWindow.focus();
              setTimeout(() => {
                printWindow.print();
                printWindow.close();
              }, 250);
            }}
            sx={{
              background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
              '&:hover': {
                background: 'linear-gradient(135deg, #5568d3 0%, #6a4190 100%)',
              },
            }}
          >
            প্রিন্ট করুন
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default ReturnsPage;

