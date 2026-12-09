import React from 'react';
import { useParams } from 'react-router-dom';
import { Avatar, Box, Typography } from '@mui/material';
import { Storefront } from '@mui/icons-material';
import StorefrontLayout, { useAddToCartWithToast } from '../components/StorefrontLayout';
import ProductGrid from '../components/ProductGrid';
import { Loading, LoadError, NotFound } from '../components/LoadState';
import useLoad from '../hooks/useLoad';
import { usePreferredLanguage } from '../hooks/usePreferredLanguage';
import { marketplace } from '../api';

const StoreProducts = ({ storeId, api, en }) => {
  const { data, loading, error, retry } = useLoad(() => api.listStoreProducts(storeId), storeId);
  const { add, toast } = useAddToCartWithToast();
  return (
    <>
      <ProductGrid
        items={data || []}
        loading={loading}
        error={error}
        retry={retry}
        page={1}
        pageCount={1}
        onAddToCart={add}
        emptyText={en ? 'This store has not published any products yet' : 'এই দোকান এখনো কোনো পণ্য প্রকাশ করেনি'}
      />
      {toast}
    </>
  );
};

/** A seller on Grameen Bazaar: the business's public details and its published products. */
const StoreDetail = ({ api = marketplace }) => {
  const { slug } = useParams(); // the seller's business id
  const lang = usePreferredLanguage();
  const en = lang === 'en';
  const { data: store, loading, error, retry } = useLoad(() => api.getStore(slug), slug);

  return (
    <StorefrontLayout>
      {loading && <Loading />}
      {error && <LoadError message={en ? 'Could not load store details' : 'দোকানের তথ্য লোড করা যায়নি'} retry={retry} />}
      {!loading && !error && !store && <NotFound title={en ? 'Store not found' : 'দোকানটি পাওয়া যায়নি'} />}
      {store && (
        <>
          <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', mb: 3 }}>
            <Avatar src={store.logo || undefined} sx={{ width: 64, height: 64 }}><Storefront /></Avatar>
            <Box>
              <Typography variant="h4" component="h1" sx={{ fontWeight: 700 }}>{store.name}</Typography>
              <Typography color="text.secondary">
                {[store.type, store.address, store.phone].filter(Boolean).join(' · ')}
              </Typography>
            </Box>
          </Box>
          <StoreProducts key={store.id} storeId={store.id} api={api} en={en} />
        </>
      )}
    </StorefrontLayout>
  );
};

export default StoreDetail;
