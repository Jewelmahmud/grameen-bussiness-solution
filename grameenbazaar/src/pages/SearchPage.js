import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Box,
  Button,
  FormControl,
  InputAdornment,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { Search as SearchIcon } from '@mui/icons-material';
import StorefrontLayout, { useAddToCartWithToast } from '../components/StorefrontLayout';
import ProductGrid from '../components/ProductGrid';
import { useProducts } from '../hooks/useMarketplace';
import { marketplace } from '../api';

const Results = ({ query, filters, api }) => {
  const products = useProducts({ search: query || undefined, ...filters }, api);
  const { add, toast } = useAddToCartWithToast();
  return (
    <>
      <Typography variant="h5" component="h1" sx={{ fontWeight: 700, mb: 2 }}>
        {query ? `"${query}" এর ফলাফল` : 'সকল পণ্য'}
      </Typography>
      <ProductGrid
        {...products}
        onAddToCart={add}
        emptyText={query ? `"${query}" এর জন্য কোনো পণ্য পাওয়া যায়নি` : 'কোনো পণ্য পাওয়া যায়নি'}
      />
      {toast}
    </>
  );
};

/** Marketplace-wide search. Accepts ?q= and the header's ?query=. */
const SearchPage = ({ api = marketplace }) => {
  const params = new URLSearchParams(useLocation().search);
  const query = (params.get('q') || params.get('query') || '').trim();
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [sort, setSort] = useState('featured');
  const [applied, setApplied] = useState({ minPrice: '', maxPrice: '', sort: 'featured' });
  const navigate = useNavigate();
  const [draft, setDraft] = useState(query);

  // Follow the address, for example after the browser's back button.
  useEffect(() => setDraft(query), [query]);

  const hasActiveFilter = Boolean(applied.minPrice || applied.maxPrice || (applied.sort && applied.sort !== 'featured'));

  const handleApply = (e) => {
    e.preventDefault();
    setApplied({ minPrice, maxPrice, sort });
    const words = draft.trim();
    if (words !== query) navigate(words ? `/search?q=${encodeURIComponent(words)}` : '/search');
  };

  const handleSortChange = (nextSort) => {
    setSort(nextSort);
    setApplied((prev) => ({ ...prev, sort: nextSort }));
  };

  return (
    <StorefrontLayout>
      <Paper component="form" role="search" onSubmit={handleApply} variant="outlined" sx={{ p: 2, mb: 3 }}>
        <TextField
          fullWidth
          size="small"
          type="search"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="পণ্য খুঁজুন..."
          inputProps={{ 'aria-label': 'পণ্য খুঁজুন' }}
          InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment> }}
          sx={{ mb: 1.5 }}
        />
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
          <TextField
            size="small"
            type="number"
            label="সর্বনিম্ন মূল্য (৳)"
            value={minPrice}
            onChange={(e) => setMinPrice(e.target.value)}
            sx={{ width: { xs: '100%', sm: 160 } }}
          />
          <TextField
            size="small"
            type="number"
            label="সর্বোচ্চ মূল্য (৳)"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            sx={{ width: { xs: '100%', sm: 160 } }}
          />
          <FormControl size="small" sx={{ minWidth: 190 }}>
            <InputLabel>সাজান</InputLabel>
            <Select label="সাজান" value={sort} onChange={(e) => handleSortChange(e.target.value)}>
              <MenuItem value="featured">জনপ্রিয়</MenuItem>
              <MenuItem value="newest">নতুন পণ্য</MenuItem>
              <MenuItem value="price_asc">দাম: কম থেকে বেশি</MenuItem>
              <MenuItem value="price_desc">দাম: বেশি থেকে কম</MenuItem>
            </Select>
          </FormControl>
          <Box>
            <Button type="submit" variant="contained" size="medium">ফিল্টার করুন</Button>
          </Box>
        </Stack>
      </Paper>

      {(query || hasActiveFilter) ? (
        <Results query={query} filters={applied} api={api} />
      ) : (
        <Typography color="text.secondary" sx={{ textAlign: 'center', py: 8 }}>
          কী খুঁজছেন লিখুন অথবা ফিল্টার ব্যবহার করুন
        </Typography>
      )}
    </StorefrontLayout>
  );
};

export default SearchPage;
