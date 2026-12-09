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
  Divider,
  Link as MuiLink,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import StorefrontLayout from '../../components/StorefrontLayout';
import { useAuth } from '../../contexts/AuthContext';
import { marketplace } from '../../api';
import { formatDigits, formatTakaLang, usePreferredLanguage } from '../../hooks/usePreferredLanguage';

const FULFILLMENT_LABELS = {
  bn: {
    placed: 'অর্ডার গৃহীত',
    packed: 'প্যাক করা হয়েছে',
    shipped: 'পাঠানো হয়েছে',
    delivered: 'ডেলিভারি সম্পন্ন',
    cancelled: 'বাতিল',
  },
  en: {
    placed: 'Order Placed',
    packed: 'Packed',
    shipped: 'Shipped',
    delivered: 'Delivered',
    cancelled: 'Cancelled',
  },
};

const RETURN_LABELS = {
  bn: {
    requested: 'রিটার্ন প্রক্রিয়াধীন',
    approved: 'রিটার্ন অনুমোদিত',
    rejected: 'রিটার্ন প্রত্যাখ্যাত',
  },
  en: {
    requested: 'Return Requested',
    approved: 'Return Approved',
    rejected: 'Return Rejected',
  },
};

const CustomerDashboard = ({ api = marketplace }) => {
  const { user } = useAuth();
  const lang = usePreferredLanguage();
  const en = lang === 'en';
  const name = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || user?.name || '';
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [returnTarget, setReturnTarget] = useState(null);
  const [returnReason, setReturnReason] = useState('');
  const [submittingReturn, setSubmittingReturn] = useState(false);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [orderDetail, setOrderDetail] = useState(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listBuyerOrders({ limit: 20 });
      setOrders(res?.items || []);
    } catch (err) {
      setError(err?.response?.data?.message || (en ? 'Could not load orders' : 'অর্ডার তালিকা লোড করা যায়নি'));
    } finally {
      setLoading(false);
    }
  }, [api, en]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const handleOpenDetail = async (orderUuid) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailError('');
    setOrderDetail(null);
    try {
      const res = await api.getBuyerOrder(orderUuid);
      setOrderDetail(res);
    } catch (err) {
      setDetailError(err?.response?.data?.message || (en ? 'Could not load order details' : 'অর্ডারের বিস্তারিত লোড করা যায়নি'));
    } finally {
      setDetailLoading(false);
    }
  };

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
      setNotice(en ? 'Return request submitted' : 'রিটার্ন অনুরোধ পাঠানো হয়েছে');
      await loadOrders();
    } catch (err) {
      setError(err?.response?.data?.message || (en ? 'Could not submit return request' : 'রিটার্ন অনুরোধ পাঠানো যায়নি'));
    } finally {
      setSubmittingReturn(false);
    }
  };

  const fulfillmentMap = FULFILLMENT_LABELS[lang] || FULFILLMENT_LABELS.bn;
  const returnMap = RETURN_LABELS[lang] || RETURN_LABELS.bn;

  const formatShipping = (addr) => {
    if (!addr) return '';
    if (typeof addr === 'string') return addr;
    return [addr.address, addr.city].filter(Boolean).join(', ');
  };

  return (
    <StorefrontLayout>
      <Typography variant="h4" component="h1" sx={{ fontWeight: 700, mb: 3 }}>
        {en ? 'My Account' : 'আমার অ্যাকাউন্ট'}
      </Typography>
      <Card variant="outlined" sx={{ maxWidth: 480, mb: 3 }}>
        <CardContent>
          {name && <Typography variant="h6">{name}</Typography>}
          {user?.phone && <Typography>{user.phone}</Typography>}
          {user?.email && <Typography color="text.secondary">{user.email}</Typography>}
        </CardContent>
      </Card>

      <Typography variant="h5" sx={{ fontWeight: 700, mb: 2 }}>
        {en ? 'My Orders' : 'আমার অর্ডারসমূহ'}
      </Typography>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }}>{notice}</Alert>}
      {loading ? (
        <Box sx={{ py: 3 }}><CircularProgress size={24} /></Box>
      ) : orders.length === 0 ? (
        <Alert severity="info" sx={{ maxWidth: 480, mb: 3 }}>
          {en ? 'You have not placed any orders yet.' : 'আপনি এখনো কোনো অর্ডার করেননি।'}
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
                      label={fulfillmentMap[ord.fulfillment_status] || ord.fulfillment_status}
                    />
                    {ord.return_status && ord.return_status !== 'none' && (
                      <Chip
                        size="small"
                        variant="outlined"
                        color={ord.return_status === 'approved' ? 'success' : 'warning'}
                        label={returnMap[ord.return_status] || ord.return_status}
                      />
                    )}
                  </Stack>
                </Stack>
                <Typography variant="body2" color="text.secondary">
                  {ord.business_uuid ? (
                    <MuiLink component={Link} to={`/stores/${ord.business_uuid}`} underline="hover" color="inherit" sx={{ fontWeight: 600 }}>
                      {ord.business_name}
                    </MuiLink>
                  ) : ord.business_name}
                  {' • '}
                  {ord.order_date}
                  {' • '}
                  {en ? `${ord.item_count} items` : `${formatDigits(ord.item_count, lang)}টি পণ্য`}
                </Typography>
                {ord.tracking_number && (
                  <Typography variant="body2" color="primary" sx={{ mt: 0.5 }}>
                    {en ? 'Courier' : 'কুরিয়ার'}: {ord.courier_name || (en ? 'Courier' : 'কুরিয়ার')} • {en ? 'Tracking' : 'ট্র্যাকিং'}: {ord.tracking_number}
                  </Typography>
                )}
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 1 }}>
                  <Typography variant="subtitle1" fontWeight={700}>
                    {formatTakaLang(ord.total_amount, lang)}
                  </Typography>
                  <Stack direction="row" spacing={1}>
                    {typeof api?.getBuyerOrder === 'function' && (
                      <Button size="small" variant="text" onClick={() => handleOpenDetail(ord.order_uuid)}>
                        {en ? 'Details' : 'বিস্তারিত'}
                      </Button>
                    )}
                    {canReturn && (
                      <Button size="small" variant="outlined" onClick={() => setReturnTarget(ord)}>
                        {en ? 'Request Return' : 'রিটার্ন অনুরোধ'}
                      </Button>
                    )}
                  </Stack>
                </Stack>
              </Paper>
            );
          })}
        </Stack>
      )}

      <Box>
        <Button component={Link} to="/cart" variant="contained">
          {en ? 'View Cart' : 'কার্ট দেখুন'}
        </Button>
      </Box>

      <Dialog open={detailOpen} onClose={() => setDetailOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>
          {en ? 'Order Details' : 'অর্ডারের বিস্তারিত'}
          {orderDetail?.order_number ? `: ${orderDetail.order_number}` : ''}
        </DialogTitle>
        <DialogContent dividers>
          {detailLoading && <Box sx={{ display: 'flex', justifyContent: 'center', py: 3 }}><CircularProgress size={24} /></Box>}
          {detailError && <Alert severity="error">{detailError}</Alert>}
          {!detailLoading && orderDetail && (
            <Stack spacing={2}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Box>
                  <Typography variant="body2" color="text.secondary">{orderDetail.order_date}</Typography>
                  {orderDetail.business_uuid ? (
                    <MuiLink component={Link} to={`/stores/${orderDetail.business_uuid}`} underline="hover" fontWeight={600}>
                      {orderDetail.business_name}
                    </MuiLink>
                  ) : (
                    <Typography fontWeight={600}>{orderDetail.business_name}</Typography>
                  )}
                </Box>
                <Chip
                  size="small"
                  color={orderDetail.fulfillment_status === 'delivered' ? 'success' : 'primary'}
                  label={fulfillmentMap[orderDetail.fulfillment_status] || orderDetail.fulfillment_status}
                />
              </Stack>

              {orderDetail.shipping_address && (
                <Box>
                  <Typography variant="subtitle2" fontWeight={700}>
                    {en ? 'Delivery Address' : 'ডেলিভারি ঠিকানা'}
                  </Typography>
                  {orderDetail.shipping_address.name && (
                    <Typography variant="body2">
                      {orderDetail.shipping_address.name}
                      {orderDetail.shipping_address.phone ? ` (${orderDetail.shipping_address.phone})` : ''}
                    </Typography>
                  )}
                  <Typography variant="body2" color="text.secondary">
                    {formatShipping(orderDetail.shipping_address)}
                  </Typography>
                </Box>
              )}

              <Divider />
              <Stack spacing={1}>
                {(orderDetail.items || []).map((item, idx) => (
                  <Stack key={`${item.product_uuid || idx}`} direction="row" justifyContent="space-between" alignItems="center">
                    <Box>
                      <MuiLink component={Link} to={`/products/${item.product_uuid}`} underline="hover" fontWeight={600}>
                        {item.product_name}
                      </MuiLink>
                      <Typography variant="caption" color="text.secondary" display="block">
                        {formatTakaLang(item.unit_price, lang)} × {formatDigits(item.quantity, lang)}
                      </Typography>
                    </Box>
                    <Typography fontWeight={600}>{formatTakaLang(item.total, lang)}</Typography>
                  </Stack>
                ))}
              </Stack>
              <Divider />

              <Stack spacing={0.5}>
                <Stack direction="row" justifyContent="space-between">
                  <Typography variant="body2" color="text.secondary">{en ? 'Subtotal' : 'সাবটোটাল'}</Typography>
                  <Typography variant="body2">{formatTakaLang(orderDetail.subtotal, lang)}</Typography>
                </Stack>
                <Stack direction="row" justifyContent="space-between">
                  <Typography variant="body2" color="text.secondary">{en ? 'Delivery Charge' : 'ডেলিভারি চার্জ'}</Typography>
                  <Typography variant="body2">{formatTakaLang(orderDetail.shipping_cost, lang)}</Typography>
                </Stack>
                <Stack direction="row" justifyContent="space-between">
                  <Typography variant="subtitle1" fontWeight={700}>{en ? 'Total' : 'সর্বমোট'}</Typography>
                  <Typography variant="subtitle1" fontWeight={700}>{formatTakaLang(orderDetail.total_amount, lang)}</Typography>
                </Stack>
              </Stack>
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDetailOpen(false)}>{en ? 'Close' : 'বন্ধ করুন'}</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(returnTarget)} onClose={() => setReturnTarget(null)} maxWidth="xs" fullWidth>
        <Box component="form" onSubmit={handleReturnSubmit}>
          <DialogTitle>
            {en ? 'Return Request' : 'রিটার্ন অনুরোধ'}: {returnTarget?.order_number}
          </DialogTitle>
          <DialogContent dividers>
            <TextField
              label={en ? 'Reason for return' : 'রিটার্নের কারণ'}
              multiline
              rows={3}
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value)}
              required
              fullWidth
            />
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setReturnTarget(null)}>{en ? 'Cancel' : 'বাতিল'}</Button>
            <Button type="submit" variant="contained" disabled={submittingReturn}>
              {en ? 'Submit Request' : 'অনুরোধ পাঠান'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </StorefrontLayout>
  );
};

export default CustomerDashboard;
