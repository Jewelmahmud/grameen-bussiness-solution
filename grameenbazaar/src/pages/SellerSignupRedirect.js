import React, { useEffect } from 'react';
import { Box, Button, CircularProgress, Typography } from '@mui/material';
import { sellerSignupUrl } from '../config/appConfig';

const goTo = (url) => window.location.assign(url);

/**
 * Sellers open their shop in Grameen Business (free Grameen Vendor plan or a paid plan),
 * then choose which products to publish on Grameen Bazaar.
 */
const SellerSignupRedirect = ({ go = goTo }) => {
  const url = sellerSignupUrl();
  useEffect(() => { go(url); }, [go, url]);

  return (
    <Box sx={{ minHeight: '60vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, p: 3, textAlign: 'center' }}>
      <CircularProgress />
      <Typography>গ্রামীণ বিজনেসে বিক্রেতা অ্যাকাউন্ট খোলা হচ্ছে…</Typography>
      <Button href={url} variant="contained">গ্রামীণ বিজনেসে চালিয়ে যান</Button>
    </Box>
  );
};

export default SellerSignupRedirect;
