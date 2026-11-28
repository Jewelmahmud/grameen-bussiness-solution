import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import StorefrontLayout from '../../components/StorefrontLayout';
import { formatTaka } from '../../components/ProductCard';
import { useAuth } from '../../contexts/AuthContext';
import { marketplace } from '../../api';
import { convertEnglishToBengali } from '../../utils/priceUtils';

const FULFILLMENT_LABELS = {
  placed: 'অর্ডার গৃহীত',
  packed: 'প্যাক করা হয়েছে',
  shipped: 'পাঠানো হয়েছে',
  delivered: 'ডেলিভারি সম্পন্ন',
  cancelled: 'বাতিল',
};

const RETURN_LABELS = {
  requested: 'রিটার্ন প্রক্রিয়াধীন',
  approved: 'রিটার্ন অনুমোদিত',
  rejected: 'রিটার্ন প্রত্যাখ্যাত',
};

const CustomerDashboard = ({ api = marketplace }) => {
  const { user } = useAuth();
  const name = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || user?.name || '';
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [returnTarget, setReturnTarget] = useState(null);
  const [returnReason, setReturnReason] = useState('');
  const [submittingReturn, setSubmittingReturn] = useState(false);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listBuyerOrders({ limit: 20 });
      setOrders(res?.items || []);
    } catch (err) {
      setError(err?.response?.data?.message || 'অর্ডার তালিকা লোড করা যায়নি');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const handleReturnSubmit = async (e) => {
    e.preventDefault();
    if (!returnTarget) return;
    setSubmittingReturn(true);
    setError('');
    setNotice('');
    try {
      await api.requestReturn(returnTarget.order_uuid, returnReason);
      setReturnTarget(null);
      setReturnReason('');
      setNotice('রিটার্ন অনুরোধ পাঠানো হয়েছে');
      await loadOrders();
    } catch (err) {
      setError(err?.response?.data?.message || 'রিটার্ন অনুরোধ পাঠানো যায়নি');
    } finally {
      setSubmittingReturn(false);
    }
  };

  return (
    <StorefrontLayout>
      <Typography variant="h4" component="h1" sx={{ fontWeight: 700, mb: 3 }}>আমার অ্যাকাউন্ট</Typography>
      <Card variant="outlined" sx={{ maxWidth: 480, mb: 3 }}>
        <CardContent>
          {name && <Typography variant="h6">{name}</Typography>}
          {user?.phone && <Typography>{user.phone}</Typography>}
          {user?.email && <Typography color="text.secondary">{user.email}</Typography>}
        </CardContent>
      </Card>

      <Typography variant="h5" sx={{ fontWeight: 700, mb: 2 }}>আমার অর্ডারসমূহ</Typography>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }}>{notice}</Alert>}
      {loading ? (
        <Box sx={{ py: 3 }}><CircularProgress size={24} /></Box>
      ) : orders.length === 0 ? (
        <Alert severity="info" sx={{ maxWidth: 480, mb: 3 }}>
          আপনি এখনো কোনো অর্ডার করেননি।
        </Alert>
      ) : (
        <Stack spacing={1.5} sx={{ maxWidth: 640, mb: 3 }}>
          {orders.map((ord) => {
            const canReturn = ord.fulfillment_status === 'delivered'
              && (!ord.return_status || ord.return_status === 'none' || ord.return_status === 'rejected');
            return (
              <Paper key={ord.order_uuid} variant="outlined" sx={{ p: 2 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.5 }}>
                  <Typography fontWeight={700}>{ord.order_number}</Typography>
                  <Stack direction="row" spacing={1}>
                    <Chip
                      size="small"
                      color={ord.fulfillment_status === 'delivered' ? 'success' : 'primary'}
                      label={FULFILLMENT_LABELS[ord.fulfillment_status] || ord.fulfillment_status}
                    />
                    {ord.return_status && ord.return_status !== 'none' && (
                      <Chip
                        size="small"
                        variant="outlined"
                        color={ord.return_status === 'approved' ? 'success' : 'warning'}
                        label={RETURN_LABELS[ord.return_status] || ord.return_status}
                      />
                    )}
                  </Stack>
                </Stack>
                <Typography variant="body2" color="text.secondary">
                  {ord.business_name} • {ord.order_date} • {convertEnglishToBengali(ord.item_count)}টি পণ্য
                </Typography>
                {ord.tracking_number && (
                  <Typography variant="body2" color="primary" sx={{ mt: 0.5 }}>
                    কুরিয়ার: {ord.courier_name || 'কুরিয়ার'} • ট্র্যাকিং: {ord.tracking_number}
                  </Typography>
                )}
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 1 }}>
                  <Typography variant="subtitle1" fontWeight={700}>
                    {formatTaka(ord.total_amount)}
                  </Typography>
                  {canReturn && (
                    <Button size="small" variant="outlined" onClick={() => setReturnTarget(ord)}>
                      রিটার্ন অনুরোধ
                    </Button>
                  )}
                </Stack>
              </Paper>
            );
          })}
        </Stack>
      )}

      <Box><Button component={Link} to="/cart" variant="contained">কার্ট দেখুন</Button></Box>

      <Dialog open={Boolean(returnTarget)} onClose={() => setReturnTarget(null)} maxWidth="xs" fullWidth>
        <Box component="form" onSubmit={handleReturnSubmit}>
          <DialogTitle>রিটার্ন অনুরোধ: {returnTarget?.order_number}</DialogTitle>
          <DialogContent dividers>
            <TextField
              label="রিটার্নের কারণ"
              multiline
              rows={3}
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value)}
              required
              fullWidth
            />
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setReturnTarget(null)}>বাতিল</Button>
            <Button type="submit" variant="contained" disabled={submittingReturn}>
              অনুরোধ পাঠান
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </StorefrontLayout>
  );
};

export default CustomerDashboard;
