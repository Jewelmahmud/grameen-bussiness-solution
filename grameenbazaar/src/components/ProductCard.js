import React from 'react';
import { Link } from 'react-router-dom';
import { Box, Button, Card, CardContent, CardMedia, Chip, Link as MuiLink, Typography } from '@mui/material';
import { AddShoppingCart } from '@mui/icons-material';
import { convertEnglishToBengali } from '../utils/priceUtils';
import { formatDigits, formatTakaLang, usePreferredLanguage } from '../hooks/usePreferredLanguage';

export const PLACEHOLDER_IMAGE = '/images/product-placeholder.svg';

export const formatTaka = (amount) => `৳${convertEnglishToBengali(Math.round(Number(amount) || 0))}`;

/** One marketplace product in a grid. */
const ProductCard = ({ product, onAddToCart }) => {
  const lang = usePreferredLanguage();
  const hasDiscount = product.discountPercent > 0 && product.mrp;
  return (
    <Card sx={{ height: '100%', display: 'flex', flexDirection: 'column', borderRadius: 2 }} variant="outlined">
      <Box component={Link} to={`/products/${product.id}`} aria-label={product.name}
        sx={{ color: 'inherit', textDecoration: 'none', position: 'relative', display: 'block' }}>
        <CardMedia
          component="img"
          image={product.image || PLACEHOLDER_IMAGE}
          alt={product.name}
          loading="lazy"
          sx={{ aspectRatio: '1 / 1', objectFit: 'cover', backgroundColor: 'grey.100' }}
          onError={(e) => { if (!e.currentTarget.src.endsWith(PLACEHOLDER_IMAGE)) e.currentTarget.src = PLACEHOLDER_IMAGE; }}
        />
        {hasDiscount && (
          <Chip label={`-${formatDigits(product.discountPercent, lang)}%`} color="error" size="small"
            sx={{ position: 'absolute', top: 8, left: 8, fontWeight: 700 }} />
        )}
        <CardContent sx={{ pb: 0.5 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 600, lineHeight: 1.3, mb: 0.25,
            display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
            {product.name}
          </Typography>
        </CardContent>
      </Box>
      {product.seller && product.seller.name && (
        <Box sx={{ px: 2, pb: 1 }}>
          {product.seller.id ? (
            <MuiLink
              component={Link}
              to={`/stores/${product.seller.id}`}
              variant="body2"
              color="text.secondary"
              underline="hover"
              noWrap
              sx={{ display: 'block' }}
            >
              {product.seller.name}
            </MuiLink>
          ) : (
            <Typography variant="body2" color="text.secondary" noWrap>{product.seller.name}</Typography>
          )}
        </Box>
      )}
      <Box sx={{ px: 2, pb: 2, mt: 'auto' }}>
        <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, mb: 1 }}>
          <Typography variant="h6" sx={{ fontWeight: 700, color: 'primary.main' }}>
            {formatTakaLang(product.price, lang)}
          </Typography>
          {hasDiscount && (
            <Typography variant="body2" color="text.secondary" sx={{ textDecoration: 'line-through' }}>
              {formatTakaLang(product.mrp, lang)}
            </Typography>
          )}
        </Box>
        <Button fullWidth variant="contained" size="small" startIcon={<AddShoppingCart />}
          onClick={() => onAddToCart(product)}>
          {lang === 'en' ? 'Add to cart' : 'কার্টে যোগ করুন'}
        </Button>
      </Box>
    </Card>
  );
};

export default ProductCard;
