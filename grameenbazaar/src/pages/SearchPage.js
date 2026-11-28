import React from 'react';
import { useLocation } from 'react-router-dom';
import { Typography } from '@mui/material';
import StorefrontLayout, { useAddToCartWithToast } from '../components/StorefrontLayout';
import ProductGrid from '../components/ProductGrid';
import { useProducts } from '../hooks/useMarketplace';
import { marketplace } from '../api';

const Results = ({ query, api }) => {
  const products = useProducts({ search: query }, api);
  const { add, toast } = useAddToCartWithToast();
  return (
    <>
      <Typography variant="h5" component="h1" sx={{ fontWeight: 700, mb: 3 }}>
        "{query}" এর ফলাফল
      </Typography>
      <ProductGrid {...products} onAddToCart={add} emptyText={`"${query}" এর জন্য কোনো পণ্য পাওয়া যায়নি`} />
      {toast}
    </>
  );
};

/** Marketplace-wide search. Accepts ?q= and the header's ?query=. */
const SearchPage = ({ api = marketplace }) => {
  const params = new URLSearchParams(useLocation().search);
  const query = (params.get('q') || params.get('query') || '').trim();

  return (
    <StorefrontLayout>
      {query ? (
        <Results query={query} api={api} />
      ) : (
        <Typography color="text.secondary" sx={{ textAlign: 'center', py: 8 }}>
          কী খুঁজছেন লিখুন
        </Typography>
      )}
    </StorefrontLayout>
  );
};

export default SearchPage;
