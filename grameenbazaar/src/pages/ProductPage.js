import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Alert, Avatar, Box, Button, Chip, CircularProgress, Divider, Grid, IconButton, Typography,
} from '@mui/material';
import { Add, AddShoppingCart, Remove, Storefront } from '@mui/icons-material';
import StorefrontLayout, { useAddToCartWithToast } from '../components/StorefrontLayout';
import { PLACEHOLDER_IMAGE, formatTaka } from '../components/ProductCard';
import { useProduct } from '../hooks/useMarketplace';
import { convertEnglishToBengali } from '../utils/priceUtils';
import { marketplace } from '../api';

const ProductDetails = ({ product }) => {
  const navigate = useNavigate();
  const [quantity, setQuantity] = useState(1);
  const { add, toast } = useAddToCartWithToast();
  const hasDiscount = product.discountPercent > 0 && product.mrp;

  return (
    <Grid container spacing={4}>
      <Grid item xs={12} md={6}>
        <Box component="img" src={product.image || PLACEHOLDER_IMAGE} alt={product.name}
          sx={{ width: '100%', aspectRatio: '1 / 1', objectFit: 'cover', borderRadius: 2, backgroundColor: 'grey.100' }} />
      </Grid>
      <Grid item xs={12} md={6}>
        {product.category && product.category.name && (
          <Chip label={product.category.name} size="small" sx={{ mb: 1 }} />
        )}
        <Typography variant="h4" component="h1" sx={{ fontWeight: 700, mb: 2 }}>{product.name}</Typography>

        <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1.5, mb: 2 }}>
          <Typography variant="h4" sx={{ fontWeight: 700, color: 'primary.main' }}>{formatTaka(product.price)}</Typography>
          {hasDiscount && (
            <>
              <Typography variant="h6" color="text.secondary" sx={{ textDecoration: 'line-through' }}>{formatTaka(product.mrp)}</Typography>
              <Chip label={`-${convertEnglishToBengali(product.discountPercent)}%`} color="error" size="small" />
            </>
          )}
        </Box>

        {product.seller && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 3 }}>
            <Avatar src={product.seller.logo || undefined} sx={{ width: 36, height: 36 }}><Storefront /></Avatar>
            <Box>
              <Typography variant="caption" color="text.secondary">বিক্রেতা</Typography>
              <Typography variant="body1" sx={{ fontWeight: 600 }}>{product.seller.name}</Typography>
            </Box>
          </Box>
        )}

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 3 }}>
          <IconButton aria-label="পরিমাণ কমান" onClick={() => setQuantity((q) => Math.max(1, q - 1))}><Remove /></IconButton>
          <Typography aria-live="polite" sx={{ minWidth: 32, textAlign: 'center', fontWeight: 600 }}>
            {convertEnglishToBengali(quantity)}
          </Typography>
          <IconButton aria-label="পরিমাণ বাড়ান" onClick={() => setQuantity((q) => q + 1)}><Add /></IconButton>
        </Box>

        <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mb: 3 }}>
          <Button variant="contained" size="large" startIcon={<AddShoppingCart />} onClick={() => add(product, quantity)}>
            কার্টে যোগ করুন
          </Button>
          <Button variant="outlined" size="large" onClick={() => { add(product, quantity); navigate('/cart'); }}>
            এখনই কিনুন
          </Button>
        </Box>

        {product.description && (
          <>
            <Divider sx={{ mb: 2 }} />
            <Typography variant="h6" sx={{ mb: 1 }}>বিবরণ</Typography>
            <Typography variant="body1" color="text.secondary" sx={{ whiteSpace: 'pre-line' }}>{product.description}</Typography>
          </>
        )}
      </Grid>
      {toast}
    </Grid>
  );
};

/** Product page for /products/:id and the older /:bazarSlug/product/:id links. */
const ProductPage = ({ api = marketplace }) => {
  const { id } = useParams();
  const [attempt, setAttempt] = useState(0);
  return (
    <StorefrontLayout>
      <ProductLoader key={`${id}-${attempt}`} id={id} api={api} retry={() => setAttempt((n) => n + 1)} />
    </StorefrontLayout>
  );
};

const ProductLoader = ({ id, api, retry }) => {
  const { product, loading, error, notFound } = useProduct(id, api);

  if (loading) {
    return <Box sx={{ display: 'flex', justifyContent: 'center', py: 10 }}><CircularProgress /></Box>;
  }
  if (error) {
    return (
      <Alert severity="error" sx={{ my: 4 }} action={<Button color="inherit" size="small" onClick={retry}>আবার চেষ্টা করুন</Button>}>
        পণ্য লোড করা যায়নি
      </Alert>
    );
  }
  if (notFound) {
    return (
      <Box sx={{ textAlign: 'center', py: 10 }}>
        <Typography variant="h5" sx={{ mb: 2 }}>পণ্যটি পাওয়া যায়নি</Typography>
        <Typography color="text.secondary" sx={{ mb: 3 }}>পণ্যটি সরিয়ে নেওয়া হয়েছে অথবা এখন বিক্রি হচ্ছে না।</Typography>
        <Button component={Link} to="/" variant="contained">হোমপেজে যান</Button>
      </Box>
    );
  }
  return <ProductDetails product={product} />;
};

export default ProductPage;
