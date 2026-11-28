import React, { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Box, InputAdornment, TextField, Typography } from '@mui/material';
import { Search as SearchIcon } from '@mui/icons-material';
import StorefrontLayout, { useAddToCartWithToast } from '../components/StorefrontLayout';
import ProductGrid from '../components/ProductGrid';
import { useProducts } from '../hooks/useMarketplace';
import { categoryForBazar } from '../config/bazarCategories';
import { getBazarConfig } from '../config/bazarConfig';
import { marketplace } from '../api';

const EXTRA_TITLES = {
  'feed-bazar': 'পশুখাদ্য বাজার',
  'medicine-bazar': 'ঔষধ বাজার',
  'service-bazar': 'সার্ভিস বাজার',
};

/** One bazar (category) of Grameen Bazaar, with products from the marketplace API. */
const BazarPage = ({ api = marketplace }) => {
  const location = useLocation();
  const bazarSlug = location.pathname.split('/').filter(Boolean)[0] || '';
  const config = getBazarConfig(bazarSlug);
  const title = (config && config.title) || EXTRA_TITLES[bazarSlug] || 'গ্রামীণ বাজার';

  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState(undefined);
  const products = useProducts({ category: categoryForBazar(bazarSlug), search }, api);
  const { add, toast } = useAddToCartWithToast();

  const submit = (e) => {
    e.preventDefault();
    setSearch(draft.trim() || undefined);
  };

  return (
    <StorefrontLayout>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center', justifyContent: 'space-between', mb: 3 }}>
        <Typography variant="h4" component="h1" sx={{ fontWeight: 700 }}>{title}</Typography>
        <Box component="form" role="search" onSubmit={submit} sx={{ width: { xs: '100%', sm: 360 } }}>
          <TextField
            fullWidth
            size="small"
            type="search"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={(config && config.searchPlaceholder) || 'পণ্য খুঁজুন...'}
            inputProps={{ 'aria-label': 'এই বাজারে খুঁজুন' }}
            InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment> }}
          />
        </Box>
      </Box>
      <ProductGrid {...products} onAddToCart={add} />
      {toast}
    </StorefrontLayout>
  );
};

export default BazarPage;
