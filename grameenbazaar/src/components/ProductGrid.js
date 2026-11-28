import React from 'react';
import { Alert, Box, Button, CircularProgress, Grid, Pagination, Typography } from '@mui/material';
import ProductCard from './ProductCard';

/** Product list with loading, empty, error and paging states. */
const ProductGrid = ({ items, loading, error, page, pageCount, setPage, retry, onAddToCart, emptyText }) => {
  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (error) {
    return (
      <Alert severity="error" sx={{ my: 4 }}
        action={<Button color="inherit" size="small" onClick={retry}>আবার চেষ্টা করুন</Button>}>
        পণ্য লোড করা যায়নি
      </Alert>
    );
  }

  if (!items.length) {
    return (
      <Typography color="text.secondary" sx={{ textAlign: 'center', py: 8 }}>
        {emptyText || 'এখানে এখনো কোনো পণ্য নেই'}
      </Typography>
    );
  }

  return (
    <>
      <Grid container spacing={2}>
        {items.map((product) => (
          <Grid item xs={6} sm={4} md={3} key={product.id}>
            <ProductCard product={product} onAddToCart={onAddToCart} />
          </Grid>
        ))}
      </Grid>
      {pageCount > 1 && (
        <Box component="nav" sx={{ display: 'flex', justifyContent: 'center', mt: 4 }}>
          <Pagination count={pageCount} page={page} onChange={(e, value) => setPage(value)} color="primary" />
        </Box>
      )}
    </>
  );
};

export default ProductGrid;
