import React from 'react';
import { Link } from 'react-router-dom';
import { Card, CardActionArea, CardContent, Grid, Typography } from '@mui/material';
import StorefrontLayout from '../components/StorefrontLayout';
import { Loading, LoadError } from '../components/LoadState';
import useLoad from '../hooks/useLoad';
import { marketplace } from '../api';

/** The bazaars of Grameen Bazaar are the marketplace's product categories. */
const BazarList = ({ api = marketplace }) => {
  const { data, loading, error, retry } = useLoad(() => api.listCategories(), 'categories');
  const categories = (data || []).filter((c) => !c.parentId);

  return (
    <StorefrontLayout>
      <Typography variant="h4" component="h1" sx={{ fontWeight: 700, mb: 3 }}>সকল বাজার</Typography>
      {loading && <Loading />}
      {error && <LoadError message="বাজারের তালিকা লোড করা যায়নি" retry={retry} />}
      {!loading && !error && categories.length === 0 && (
        <Typography color="text.secondary" sx={{ textAlign: 'center', py: 8 }}>এখনো কোনো বাজার বিভাগ নেই</Typography>
      )}
      <Grid container spacing={2}>
        {categories.map((c) => (
          <Grid item xs={12} sm={6} md={4} key={c.id}>
            <Card variant="outlined" sx={{ height: '100%' }}>
              <CardActionArea component={Link} to={`/bazars/${c.slug}`} sx={{ height: '100%' }}>
                <CardContent>
                  <Typography variant="h6" sx={{ fontWeight: 600 }}>{c.name}</Typography>
                  {c.nameEn && <Typography variant="body2" color="text.secondary">{c.nameEn}</Typography>}
                  {c.description && <Typography variant="body2" sx={{ mt: 1 }}>{c.description}</Typography>}
                </CardContent>
              </CardActionArea>
            </Card>
          </Grid>
        ))}
      </Grid>
    </StorefrontLayout>
  );
};

export default BazarList;
