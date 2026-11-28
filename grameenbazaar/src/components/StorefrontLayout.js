import React, { useCallback, useState } from 'react';
import { Box, Container, Snackbar, Alert, Button } from '@mui/material';
import { Link } from 'react-router-dom';
import Header from './Header';
import Footer from './Footer';
import { useCart } from '../contexts/CartContext';

/** Header + page body + footer for the storefront pages. */
const StorefrontLayout = ({ children, maxWidth = 'lg' }) => (
  <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', backgroundColor: '#faf9fc' }}>
    <Header />
    <Container maxWidth={maxWidth} sx={{ flex: 1, py: { xs: 2, md: 4 } }}>
      {children}
    </Container>
    <Footer />
  </Box>
);

/** addToCart that also shows a short confirmation with a link to the cart. */
export function useAddToCartWithToast() {
  const { addToCart } = useCart();
  const [open, setOpen] = useState(false);

  const add = useCallback((product, quantity = 1) => {
    addToCart(product, quantity);
    setOpen(true);
  }, [addToCart]);

  const toast = (
    <Snackbar open={open} autoHideDuration={2500} onClose={() => setOpen(false)}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
      <Alert severity="success" variant="filled" onClose={() => setOpen(false)}
        action={<Button color="inherit" size="small" component={Link} to="/cart">কার্ট দেখুন</Button>}>
        কার্টে যোগ হয়েছে
      </Alert>
    </Snackbar>
  );

  return { add, toast };
}

export default StorefrontLayout;
