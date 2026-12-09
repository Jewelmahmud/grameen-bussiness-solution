import React, { useContext, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Box, Chip, InputAdornment, TextField, Typography } from '@mui/material';
import { LocationOn, Search as SearchIcon } from '@mui/icons-material';
import StorefrontLayout, { useAddToCartWithToast } from '../components/StorefrontLayout';
import ProductGrid from '../components/ProductGrid';
import { useProducts } from '../hooks/useMarketplace';
import { usePreferredLanguage } from '../hooks/usePreferredLanguage';
import LocationContext from '../contexts/LocationContext';
import { categoryForBazar } from '../config/bazarCategories';
import { getBazarConfig } from '../config/bazarConfig';
import { marketplace } from '../api';

const EXTRA_TITLES = {
  'feed-bazar': { bn: 'পশুখাদ্য বাজার', en: 'Feed Bazar' },
  'medicine-bazar': { bn: 'ঔষধ বাজার', en: 'Medicine Bazar' },
  'service-bazar': { bn: 'সার্ভিস বাজার', en: 'Service Bazar' },
};

/** One bazar (category) of Grameen Bazaar, with products from the marketplace API. */
const BazarPage = ({ api = marketplace }) => {
  const routerLocation = useLocation();
  const lang = usePreferredLanguage();
  const en = lang === 'en';
  const locCtx = useContext(LocationContext);
  const bazarSlug = routerLocation.pathname.split('/').filter(Boolean)[0] || '';
  const config = getBazarConfig(bazarSlug);
  const extra = EXTRA_TITLES[bazarSlug];
  const title = (en && extra?.en) || (config && config.title) || extra?.bn || (en ? 'Grameen Bazaar' : 'গ্রামীণ বাজার');

  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState(undefined);
  const activeLocation = locCtx?.userLocation?.district || undefined;
  const products = useProducts({ category: categoryForBazar(bazarSlug), search, location: activeLocation }, api);
  const { add, toast } = useAddToCartWithToast();

  const submit = (e) => {
    e.preventDefault();
    setSearch(draft.trim() || undefined);
  };

  return (
    <StorefrontLayout>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
        <Typography variant="h4" component="h1" sx={{ fontWeight: 700 }}>{title}</Typography>
        <Box component="form" role="search" onSubmit={submit} sx={{ width: { xs: '100%', sm: 360 } }}>
          <TextField
            fullWidth
            size="small"
            type="search"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={en ? 'Search products...' : ((config && config.searchPlaceholder) || 'পণ্য খুঁজুন...')}
            inputProps={{ 'aria-label': en ? 'Search in this bazar' : 'এই বাজারে খুঁজুন' }}
            InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment> }}
          />
        </Box>
      </Box>
      {activeLocation && (
        <Box sx={{ mb: 2 }}>
          <Chip
            icon={<LocationOn />}
            size="small"
            color="primary"
            variant="outlined"
            label={en ? `Location: ${activeLocation}` : `অবস্থান: ${activeLocation}`}
            onDelete={locCtx?.clearLocation}
          />
        </Box>
      )}
      <ProductGrid {...products} onAddToCart={add} />
      {toast}
    </StorefrontLayout>
  );
};

export default BazarPage;
