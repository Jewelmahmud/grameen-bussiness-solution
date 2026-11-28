import React from 'react';
import { useParams } from 'react-router-dom';
import { Typography } from '@mui/material';
import StorefrontLayout, { useAddToCartWithToast } from '../components/StorefrontLayout';
import ProductGrid from '../components/ProductGrid';
import { Loading, LoadError, NotFound } from '../components/LoadState';
import useLoad from '../hooks/useLoad';
import { useProducts } from '../hooks/useMarketplace';
import { marketplace } from '../api';

const CategoryProducts = ({ category, api }) => {
  const products = useProducts({ category: category.slug }, api);
  const { add, toast } = useAddToCartWithToast();
  return (
    <>
      <Typography variant="h4" component="h1" sx={{ fontWeight: 700, mb: 1 }}>{category.name}</Typography>
      {category.description && <Typography color="text.secondary" sx={{ mb: 3 }}>{category.description}</Typography>}
      <ProductGrid {...products} onAddToCart={add} />
      {toast}
    </>
  );
};

/** One bazaar (marketplace category) with the products published to it. */
const BazarDetail = ({ api = marketplace }) => {
  const { slug } = useParams();
  const { data, loading, error, retry } = useLoad(() => api.listCategories(), slug);
  const category = (data || []).find((c) => c.slug === slug);

  return (
    <StorefrontLayout>
      {loading && <Loading />}
      {error && <LoadError message="বাজারটি লোড করা যায়নি" retry={retry} />}
      {!loading && !error && !category && <NotFound title="বাজারটি পাওয়া যায়নি" backTo="/bazars" backLabel="সকল বাজার" />}
      {category && <CategoryProducts key={category.slug} category={category} api={api} />}
    </StorefrontLayout>
  );
};

export default BazarDetail;
