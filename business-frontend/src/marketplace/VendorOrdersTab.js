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
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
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
import { marketplaceSellerApi } from '../services/ErpApiService';
import {
  FULFILLMENT_COLORS,
  FULFILLMENT_LABELS,
  NEXT_FULFILLMENT_ACTION,
} from './marketplaceData';

const ORDER_TABS = [
  { value: 'all', label: 'সব অর্ডার' },
  { value: 'placed', label: 'নতুন অর্ডার' },
  { value: 'packed', label: 'প্যাক করা' },
  { value: 'shipped', label: 'পথে আছে' },
  { value: 'delivered', label: 'সম্পন্ন' },
  { value: 'cancelled', label: 'বাতিল' },
];

const RETURN_LABELS = {
  requested: 'রিটার্ন অনুরোধ',
  approved: 'রিটার্ন অনুমোদিত',
  rejected: 'রিটার্ন প্রত্যাখ্যাত',
};

export default function VendorOrdersTab({ api = marketplaceSellerApi }) {
  const [statusTab, setStatusTab] = useState('all');
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [shipTarget, setShipTarget] = useState(null);
  const [shipForm, setShipForm] = useState({ courier_name: 'pathao', tracking_number: '' });

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.listOrders({ status: statusTab, limit: 50 });
      setOrders(data?.items || []);
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'অর্ডার লোড করা যায়নি');
    } finally {
      setLoading(false);
    }
  }, [api, statusTab]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const handleTransition = async (orderUuid, nextStatus, extra = {}) => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await api.updateOrderFulfillment(orderUuid, { fulfillment_status: nextStatus, ...extra });
      setNotice(`অর্ডার স্ট্যাটাস "${FULFILLMENT_LABELS[nextStatus] || nextStatus}"-এ আপডেট হয়েছে`);
      setShipTarget(null);
      await loadOrders();
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'স্ট্যাটাস পরিবর্তন করা যায়নি');
    } finally {
      setSaving(false);
    }
  };

  const handleReturnDecision = async (orderUuid, action) => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const reason = action === 'reject' ? 'বিক্রেতা কর্তৃক প্রত্যাখ্যাত' : undefined;
      await api.decideOrderReturn(orderUuid, { action, reason });
      setNotice(action === 'approve' ? 'রিটার্ন অনুমোদিত হয়েছে' : 'রিটার্ন প্রত্যাখ্যান করা হয়েছে');
      await loadOrders();
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'রিটার্ন সিদ্ধান্ত নেওয়া যায়নি');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }}>{notice}</Alert>}

      <Paper variant="outlined" sx={{ mb: 2 }}>
        <Tabs value={statusTab} onChange={(_, v) => setStatusTab(v)} variant="scrollable" scrollButtons="auto">
          {ORDER_TABS.map((t) => <Tab key={t.value} value={t.value} label={t.label} />)}
        </Tabs>
      </Paper>

      <TableContainer component={Paper} variant="outlined">
        {loading ? (
          <Box sx={{ p: 4, textAlign: 'center' }}><CircularProgress size={28} /></Box>
        ) : (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>অর্ডার নম্বর</TableCell>
                <TableCell>ক্রেতা ও ঠিকানা</TableCell>
                <TableCell align="right">বিক্রয় মূল্য</TableCell>
                <TableCell align="right">কমিশন (৫%)</TableCell>
                <TableCell align="right">আপনার প্রাপ্য</TableCell>
                <TableCell>স্ট্যাটাস</TableCell>
                <TableCell align="right">অ্যাকশন</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {orders.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                    এখনো কোনো মার্কেটপ্লেস অর্ডার নেই
                  </TableCell>
                </TableRow>
              ) : orders.map((ord) => {
                const nextAction = NEXT_FULFILLMENT_ACTION[ord.fulfillment_status];
                const canCancel = ord.fulfillment_status === 'placed' || ord.fulfillment_status === 'packed';
                return (
                  <TableRow key={ord.order_uuid} hover>
                    <TableCell>
                      <Typography variant="body2" fontWeight={700}>{ord.order_number}</Typography>
                      <Typography variant="caption" color="text.secondary">{ord.order_date}</Typography>
                      {ord.tracking_number && (
                        <Typography variant="caption" color="primary" display="block">
                          {ord.courier_name || 'কুরিয়ার'}: {ord.tracking_number}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">{ord.shipping_address?.name || 'ক্রেতা'}</Typography>
                      <Typography variant="caption" color="text.secondary" display="block">
                        {ord.shipping_address?.phone || ''} {ord.shipping_address?.address ? `• ${ord.shipping_address.address}` : ''}
                      </Typography>
                      {ord.return_reason && (
                        <Typography variant="caption" color="warning.main" display="block">
                          রিটার্ন কারণ: {ord.return_reason}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell align="right">৳{Number(ord.subtotal || 0).toLocaleString('bn-BD')}</TableCell>
                    <TableCell align="right">৳{Number(ord.commission_amount || 0).toLocaleString('bn-BD')}</TableCell>
                    <TableCell align="right">
                      <Typography variant="body2" fontWeight={700}>
                        ৳{Number(ord.vendor_payout_amount || 0).toLocaleString('bn-BD')}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Stack spacing={0.5} alignItems="flex-start">
                        <Chip
                          size="small"
                          label={FULFILLMENT_LABELS[ord.fulfillment_status] || ord.fulfillment_status}
                          color={FULFILLMENT_COLORS[ord.fulfillment_status] || 'default'}
                        />
                        {ord.return_status && ord.return_status !== 'none' && (
                          <Chip
                            size="small"
                            variant="outlined"
                            color={ord.return_status === 'approved' ? 'success' : ord.return_status === 'rejected' ? 'error' : 'warning'}
                            label={RETURN_LABELS[ord.return_status] || ord.return_status}
                          />
                        )}
                      </Stack>
                    </TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={1} justifyContent="flex-end" flexWrap="wrap">
                        {nextAction && (
                          <Button
                            size="small"
                            variant="contained"
                            disabled={saving}
                            onClick={() => {
                              if (nextAction.next === 'shipped') {
                                setShipTarget(ord);
                                setShipForm({ courier_name: 'pathao', tracking_number: '' });
                              } else {
                                handleTransition(ord.order_uuid, nextAction.next);
                              }
                            }}
                          >
                            {nextAction.label}
                          </Button>
                        )}
                        {canCancel && (
                          <Button
                            size="small"
                            variant="outlined"
                            color="error"
                            disabled={saving}
                            onClick={() => handleTransition(ord.order_uuid, 'cancelled')}
                          >
                            বাতিল
                          </Button>
                        )}
                        {ord.return_status === 'requested' && (
                          <>
                            <Button
                              size="small"
                              variant="outlined"
                              color="success"
                              disabled={saving}
                              onClick={() => handleReturnDecision(ord.order_uuid, 'approve')}
                            >
                              রিটার্ন অনুমোদন
                            </Button>
                            <Button
                              size="small"
                              variant="outlined"
                              color="error"
                              disabled={saving}
                              onClick={() => handleReturnDecision(ord.order_uuid, 'reject')}
                            >
                              প্রত্যাখ্যান
                            </Button>
                          </>
                        )}
                      </Stack>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </TableContainer>

      <Dialog open={Boolean(shipTarget)} onClose={() => setShipTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle>কুরিয়ার ডিসপ্যাচ: {shipTarget?.order_number}</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2} sx={{ mt: 0.5 }}>
            <FormControl fullWidth>
              <InputLabel>কুরিয়ার</InputLabel>
              <Select
                label="কুরিয়ার"
                value={shipForm.courier_name}
                onChange={(e) => setShipForm((f) => ({ ...f, courier_name: e.target.value }))}
              >
                <MenuItem value="pathao">Pathao</MenuItem>
                <MenuItem value="steadfast">Steadfast</MenuItem>
                <MenuItem value="redx">RedX</MenuItem>
                <MenuItem value="sundarban">Sundarban</MenuItem>
                <MenuItem value="self">নিজস্ব ডেলিভারি</MenuItem>
              </Select>
            </FormControl>
            <TextField
              label="ট্র্যাকিং নম্বর (ঐচ্ছিক)"
              value={shipForm.tracking_number}
              onChange={(e) => setShipForm((f) => ({ ...f, tracking_number: e.target.value }))}
              fullWidth
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setShipTarget(null)}>বাতিল</Button>
          <Button
            variant="contained"
            disabled={saving}
            onClick={() => handleTransition(shipTarget.order_uuid, 'shipped', shipForm)}
          >
            শিপ নিশ্চিত করুন
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
