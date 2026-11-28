import React from 'react';
import { Link } from 'react-router-dom';
import { Alert, Box, Button, Divider, Paper, Typography } from '@mui/material';
import StorefrontLayout from '../components/StorefrontLayout';
import { formatTaka } from '../components/ProductCard';
import { useCart } from '../contexts/CartContext';
import { convertEnglishToBengali } from '../utils/priceUtils';

const groupBySeller = (items) => {
  const groups = new Map();
  items.forEach((item) => {
    const key = item.sellerId || 'unknown';
    if (!groups.has(key)) groups.set(key, { name: item.sellerName || 'বিক্রেতা', items: [] });
    groups.get(key).items.push(item);
  });
  return [...groups.values()];
};

/**
 * Order summary. Placing orders needs the Grameen Business order API (sprint S10),
 * so the order button stays disabled until then.
 */
const CheckoutPage = () => {
  const { cartItems, isLoading, getCartTotal } = useCart();

  if (isLoading) return <StorefrontLayout maxWidth="md">{null}</StorefrontLayout>;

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

  return (
    <StorefrontLayout maxWidth="md">
      <Typography variant="h4" component="h1" sx={{ fontWeight: 700, mb: 3 }}>চেকআউট</Typography>
      <Alert severity="info" sx={{ mb: 3 }}>
        অনলাইন অর্ডার শীঘ্রই চালু হচ্ছে। আপনার কার্ট সংরক্ষিত থাকবে।
      </Alert>

      {groupBySeller(cartItems).map((group) => (
        <Paper key={group.name} variant="outlined" sx={{ p: 2, mb: 2 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1 }}>{group.name}</Typography>
          {group.items.map((item) => (
            <Box key={item.id} sx={{ display: 'flex', justifyContent: 'space-between', py: 0.5 }}>
              <Typography>{item.name} × {convertEnglishToBengali(item.quantity)}</Typography>
              <Typography>{formatTaka(item.price * item.quantity)}</Typography>
            </Box>
          ))}
        </Paper>
      ))}

      <Divider sx={{ my: 2 }} />
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
        <Typography variant="h6">মোট</Typography>
        <Typography variant="h5" sx={{ fontWeight: 700 }}>{formatTaka(getCartTotal())}</Typography>
      </Box>
      <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
        <Button variant="contained" size="large" disabled>অর্ডার করুন</Button>
        <Button component={Link} to="/cart" variant="outlined" size="large">কার্টে ফিরে যান</Button>
      </Box>
    </StorefrontLayout>
  );
};

export default CheckoutPage;
