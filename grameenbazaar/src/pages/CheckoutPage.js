import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Divider,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import StorefrontLayout from '../components/StorefrontLayout';
import { formatTaka } from '../components/ProductCard';
import { useCart } from '../contexts/CartContext';
import { useAuth } from '../contexts/AuthContext';
import { useAuthPopup } from '../contexts/AuthPopupContext';
import { marketplace } from '../api';
import { convertEnglishToBengali } from '../utils/priceUtils';
import { DELIVERY_FEE_PER_SELLER, deliveryCharge, groupBySeller } from '../utils/orderTotals';

const CheckoutPage = ({ api = marketplace }) => {
  const { cartItems, isLoading, getCartTotal, clearCart } = useCart();
  const { user } = useAuth();
  const { openAuthPopup } = useAuthPopup();

  const [shipping, setShipping] = useState({
    name: [user?.firstName, user?.lastName].filter(Boolean).join(' ') || user?.name || '',
    phone: user?.phone || '',
    address: '',
    city: '',
    notes: '',
  });
  const [paymentMethod, setPaymentMethod] = useState('cod');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [placedResult, setPlacedResult] = useState(null);

  if (isLoading) return <StorefrontLayout maxWidth="md">{null}</StorefrontLayout>;

  if (placedResult) {
    return (
      <StorefrontLayout maxWidth="md">
        <Paper variant="outlined" sx={{ p: 4, textAlign: 'center' }}>
          <Typography variant="h4" sx={{ fontWeight: 700, mb: 1.5, color: 'success.main' }}>
            অর্ডার সফলভাবে সম্পন্ন হয়েছে!
          </Typography>
          <Typography color="text.secondary" sx={{ mb: 3 }}>
            মোট {convertEnglishToBengali(placedResult.order_count)}টি অর্ডার তৈরি হয়েছে (মোট {formatTaka(placedResult.grand_total)})
          </Typography>
          <Stack spacing={1} sx={{ mb: 3, maxWidth: 420, mx: 'auto' }}>
            {(placedResult.orders || []).map((ord) => (
              <Paper key={ord.order_uuid || ord.order_number} variant="outlined" sx={{ p: 1.5, display: 'flex', justifyContent: 'space-between' }}>
                <Typography fontWeight={600}>{ord.order_number}</Typography>
                <Typography>{formatTaka(ord.total_amount)}</Typography>
              </Paper>
            ))}
          </Stack>
          <Stack direction="row" spacing={2} justifyContent="center">
            <Button component={Link} to="/customer/dashboard" variant="contained">আমার অর্ডার দেখুন</Button>
            <Button component={Link} to="/" variant="outlined">কেনাকাটা চালিয়ে যান</Button>
          </Stack>
        </Paper>
      </StorefrontLayout>
    );
  }

  if (!cartItems.length) {
    return (
      <StorefrontLayout maxWidth="md">
        <Box sx={{ textAlign: 'center', py: 10 }}>
          <Typography variant="h5" sx={{ mb: 2 }}>আপনার কার্ট খালি</Typography>
          <Button component={Link} to="/" variant="contained">কেনাকাটা শুরু করুন</Button>
        </Box>
      </StorefrontLayout>
    );
  }

  const groups = groupBySeller(cartItems);
  const subtotal = getCartTotal();
  const grandTotal = subtotal + deliveryCharge(cartItems);

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (!user) {
      openAuthPopup('login');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const result = await api.placeOrder({
        items: cartItems.map((i) => ({ product_uuid: i.id, quantity: i.quantity })),
        shipping_address: shipping,
        payment_method: paymentMethod,
      });
      await clearCart();
      setPlacedResult(result);
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'অর্ডার সম্পন্ন করা যায়নি');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <StorefrontLayout maxWidth="md">
      <Typography variant="h4" component="h1" sx={{ fontWeight: 700, mb: 3 }}>চেকআউট</Typography>

      {error && <Alert severity="error" sx={{ mb: 3 }}>{error}</Alert>}
      {!user && (
        <Alert severity="info" sx={{ mb: 3 }} action={
          <Button color="inherit" size="small" onClick={() => openAuthPopup('login')}>লগইন করুন</Button>
        }>
          অর্ডার করতে আপনার অ্যাকাউন্টে লগইন করুন।
        </Alert>
      )}

      <Box component="form" onSubmit={handlePlaceOrder}>
        <Paper variant="outlined" sx={{ p: 2.5, mb: 3 }}>
          <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>ডেলিভারি ঠিকানা</Typography>
          <Grid container spacing={2}>
            <Grid item xs={12} sm={6}>
              <TextField
                label="প্রাপকের নাম"
                value={shipping.name}
                onChange={(e) => setShipping((s) => ({ ...s, name: e.target.value }))}
                required
                fullWidth
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                label="মোবাইল নম্বর"
                value={shipping.phone}
                onChange={(e) => setShipping((s) => ({ ...s, phone: e.target.value }))}
                placeholder="01XXXXXXXXX"
                required
                fullWidth
              />
            </Grid>
            <Grid item xs={12} sm={8}>
              <TextField
                label="বিস্তারিত ঠিকানা"
                value={shipping.address}
                onChange={(e) => setShipping((s) => ({ ...s, address: e.target.value }))}
                required
                fullWidth
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField
                label="শহর / জেলা"
                value={shipping.city}
                onChange={(e) => setShipping((s) => ({ ...s, city: e.target.value }))}
                fullWidth
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControl fullWidth>
                <InputLabel>পেমেন্ট মাধ্যম</InputLabel>
                <Select
                  label="পেমেন্ট মাধ্যম"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                >
                  <MenuItem value="cod">ক্যাশ অন ডেলিভারি (COD)</MenuItem>
                  <MenuItem value="bkash">বিকাশ (bKash)</MenuItem>
                  <MenuItem value="nagad">নগদ (Nagad)</MenuItem>
                  <MenuItem value="card">কার্ড</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                label="নির্দেশনা (ঐচ্ছিক)"
                value={shipping.notes}
                onChange={(e) => setShipping((s) => ({ ...s, notes: e.target.value }))}
                fullWidth
              />
            </Grid>
          </Grid>
        </Paper>

        {groups.map((group) => (
          <Paper key={group.name} variant="outlined" sx={{ p: 2, mb: 2 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1 }}>{group.name}</Typography>
            {group.items.map((item) => (
              <Box key={item.id} sx={{ display: 'flex', justifyContent: 'space-between', py: 0.5 }}>
                <Typography>{item.name} × {convertEnglishToBengali(item.quantity)}</Typography>
                <Typography>{formatTaka(item.price * item.quantity)}</Typography>
              </Box>
            ))}
            <Box sx={{ display: 'flex', justifyContent: 'space-between', pt: 0.5, color: 'text.secondary' }}>
              <Typography variant="body2">ডেলিভারি চার্জ</Typography>
              <Typography variant="body2">{formatTaka(DELIVERY_FEE_PER_SELLER)}</Typography>
            </Box>
          </Paper>
        ))}

        <Divider sx={{ my: 2 }} />
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
          <Typography variant="h6">সর্বমোট (ডেলিভারি সহ)</Typography>
          <Typography variant="h5" sx={{ fontWeight: 700 }}>{formatTaka(grandTotal)}</Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
          <Button type="submit" variant="contained" size="large" disabled={submitting}>
            {submitting ? 'অর্ডার হচ্ছে...' : (user ? 'অর্ডার করুন' : 'লগইন করে অর্ডার করুন')}
          </Button>
          <Button component={Link} to="/cart" variant="outlined" size="large">কার্টে ফিরে যান</Button>
        </Box>
      </Box>
    </StorefrontLayout>
  );
};

export default CheckoutPage;
