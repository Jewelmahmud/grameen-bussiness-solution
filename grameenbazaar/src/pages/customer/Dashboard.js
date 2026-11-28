import React from 'react';
import { Link } from 'react-router-dom';
import { Alert, Box, Button, Card, CardContent, Typography } from '@mui/material';
import StorefrontLayout from '../../components/StorefrontLayout';
import { useAuth } from '../../contexts/AuthContext';

/**
 * The shopper's account. Orders, saved addresses, wishlist and payment methods do not exist yet
 * (marketplace checkout is not built), so none are shown.
 */
const CustomerDashboard = () => {
  const { user } = useAuth();
  const name = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || user?.name || '';

  return (
    <StorefrontLayout>
      <Typography variant="h4" component="h1" sx={{ fontWeight: 700, mb: 3 }}>আমার অ্যাকাউন্ট</Typography>
      <Card variant="outlined" sx={{ maxWidth: 480, mb: 3 }}>
        <CardContent>
          {name && <Typography variant="h6">{name}</Typography>}
          {user?.phone && <Typography>{user.phone}</Typography>}
          {user?.email && <Typography color="text.secondary">{user.email}</Typography>}
        </CardContent>
      </Card>
      <Alert severity="info" sx={{ maxWidth: 480, mb: 3 }}>
        অর্ডার, ঠিকানা ও পেমেন্ট এখনো চালু হয়নি। চালু হলে এখানেই দেখতে পাবেন।
      </Alert>
      <Box><Button component={Link} to="/cart" variant="contained">কার্ট দেখুন</Button></Box>
    </StorefrontLayout>
  );
};

export default CustomerDashboard;
