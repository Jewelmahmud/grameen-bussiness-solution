import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Alert, Avatar, Box, Button, Chip, CircularProgress, Divider, Grid, IconButton, Paper, Rating, Stack, TextField, Typography,
} from '@mui/material';
import { Add, AddShoppingCart, Remove, Storefront } from '@mui/icons-material';
import StorefrontLayout, { useAddToCartWithToast } from '../components/StorefrontLayout';
import { PLACEHOLDER_IMAGE, formatTaka } from '../components/ProductCard';
import { useProduct } from '../hooks/useMarketplace';
import { useAuth } from '../contexts/AuthContext';
import { convertEnglishToBengali } from '../utils/priceUtils';
import { marketplace } from '../api';

const ProductDetails = ({ product, api }) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [quantity, setQuantity] = useState(1);
  const { add, toast } = useAddToCartWithToast();
  const hasDiscount = product.discountPercent > 0 && product.mrp;
  const maxStock = product.onlineStock;
  const outOfStock = maxStock !== null && maxStock !== undefined && maxStock <= 0;

  const [reviews, setReviews] = useState([]);
  const [avgRating, setAvgRating] = useState(product.averageRating || 0);
  const [reviewCount, setReviewCount] = useState(product.reviewCount || 0);
  const [myRating, setMyRating] = useState(5);
  const [myComment, setMyComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewNotice, setReviewNotice] = useState('');

  useEffect(() => {
    let active = true;
    if (typeof api?.listProductReviews !== 'function') return () => {};
    api.listProductReviews(product.id)
      .then((res) => {
        if (!active || !res) return;
        setReviews(res.items || []);
        setAvgRating(res.average_rating || 0);
        setReviewCount(res.review_count || 0);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [api, product.id]);

  const handleReviewSubmit = async (e) => {
    e.preventDefault();
    setSubmittingReview(true);
    setReviewNotice('');
    try {
      const res = await api.submitProductReview(product.id, { rating: myRating, comment: myComment });
      if (res) {
        setReviews(res.items || []);
        setAvgRating(res.average_rating || 0);
        setReviewCount(res.review_count || 0);
      }
      setMyComment('');
      setReviewNotice('আপনার রিভিউ যুক্ত হয়েছে');
    } catch (_) {
      setReviewNotice('রিভিউ যুক্ত করা যায়নি');
    } finally {
      setSubmittingReview(false);
    }
  };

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
        <Typography variant="h4" component="h1" sx={{ fontWeight: 700, mb: 1 }}>{product.name}</Typography>

        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
          <Rating value={avgRating} precision={0.5} readOnly size="small" />
          <Typography variant="body2" color="text.secondary">
            ({convertEnglishToBengali(reviewCount)}টি রিভিউ)
          </Typography>
        </Stack>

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

        {maxStock !== null && maxStock !== undefined && (
          <Chip
            size="small"
            color={outOfStock ? 'error' : 'success'}
            label={outOfStock ? 'স্টক শেষ' : `স্টকে আছে: ${convertEnglishToBengali(maxStock)}`}
            sx={{ mb: 2 }}
          />
        )}

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 3 }}>
          <IconButton aria-label="পরিমাণ কমান" onClick={() => setQuantity((q) => Math.max(1, q - 1))}><Remove /></IconButton>
          <Typography aria-live="polite" sx={{ minWidth: 32, textAlign: 'center', fontWeight: 600 }}>
            {convertEnglishToBengali(quantity)}
          </Typography>
          <IconButton
            aria-label="পরিমাণ বাড়ান"
            disabled={outOfStock || (maxStock != null && quantity >= maxStock)}
            onClick={() => setQuantity((q) => (maxStock != null ? Math.min(maxStock, q + 1) : q + 1))}
          >
            <Add />
          </IconButton>
        </Box>

        <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mb: 3 }}>
          <Button variant="contained" size="large" disabled={outOfStock} startIcon={<AddShoppingCart />} onClick={() => add(product, quantity)}>
            কার্টে যোগ করুন
          </Button>
          <Button variant="outlined" size="large" disabled={outOfStock} onClick={() => { add(product, quantity); navigate('/cart'); }}>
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

        <Divider sx={{ my: 3 }} />
        <Typography variant="h6" sx={{ mb: 2 }}>ক্রেতাদের রিভিউ ({convertEnglishToBengali(reviewCount)})</Typography>
        {reviewNotice && <Alert severity="info" sx={{ mb: 2 }}>{reviewNotice}</Alert>}
        {user && (
          <Paper component="form" onSubmit={handleReviewSubmit} variant="outlined" sx={{ p: 2, mb: 2 }}>
            <Stack spacing={1.5}>
              <Stack direction="row" spacing={1} alignItems="center">
                <Typography variant="body2">আপনার রেটিং:</Typography>
                <Rating value={myRating} onChange={(_, v) => setMyRating(v || 5)} />
              </Stack>
              <TextField
                size="small"
                label="মন্তব্য (ঐচ্ছিক)"
                value={myComment}
                onChange={(e) => setMyComment(e.target.value)}
                fullWidth
              />
              <Box>
                <Button type="submit" size="small" variant="contained" disabled={submittingReview}>
                  রিভিউ জমা দিন
                </Button>
              </Box>
            </Stack>
          </Paper>
        )}
        {reviews.length === 0 ? (
          <Typography variant="body2" color="text.secondary">এখনো কোনো রিভিউ নেই</Typography>
        ) : (
          <Stack spacing={1.5}>
            {reviews.map((rev, idx) => (
              <Paper key={`${rev.user_uuid || idx}`} variant="outlined" sx={{ p: 1.5 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography variant="subtitle2" fontWeight={700}>{rev.reviewer_name || 'ক্রেতা'}</Typography>
                  <Rating value={rev.rating} readOnly size="small" />
                </Stack>
                {rev.comment && <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>{rev.comment}</Typography>}
              </Paper>
            ))}
          </Stack>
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
  if (loading) return <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress /></Box>;
  if (error) {
    return (
      <Alert severity="error" action={<Button color="inherit" size="small" onClick={retry}>আবার চেষ্টা</Button>}>
        পণ্য লোড করা যায়নি
      </Alert>
    );
  }
  if (notFound) {
    return (
      <Box sx={{ textAlign: 'center', py: 8 }}>
        <Typography variant="h5" sx={{ mb: 2 }}>পণ্যটি পাওয়া যায়নি</Typography>
        <Button component={Link} to="/" variant="contained">হোমপেজে যান</Button>
      </Box>
    );
  }
  return <ProductDetails product={product} api={api} />;
};

export default ProductPage;
