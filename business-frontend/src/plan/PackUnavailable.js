import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Button, Paper, Typography } from '@mui/material';
import StorefrontIcon from '@mui/icons-material/Storefront';
import { FEATURE_LABELS } from '../config/planFeatures';

/** Shown when a route belongs to a capability pack outside the active business's industry. */
const PackUnavailable = ({ feature }) => {
  const navigate = useNavigate();
  const label = FEATURE_LABELS[feature] || feature;

  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', py: { xs: 4, md: 8 } }}>
      <Paper elevation={0} sx={{ p: { xs: 3, md: 5 }, maxWidth: 520, width: '100%', textAlign: 'center', border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
        <Box sx={{ width: 64, height: 64, mx: 'auto', mb: 2, borderRadius: '50%', bgcolor: 'rgba(18, 117, 203, 0.08)', color: 'primary.main', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <StorefrontIcon fontSize="large" />
        </Box>
        <Typography variant="h5" sx={{ fontWeight: 700, mb: 1 }}>
          {`${label} এই ব্যবসার ক্যাটাগরিতে অন্তর্ভুক্ত নয়`}
        </Typography>
        <Typography color="text.secondary" sx={{ mb: 3 }}>
          আপনার নির্বাচিত ব্যবসার ধরন অনুযায়ী প্রয়োজনীয় ফিচারগুলো মেনুতে দেখানো হচ্ছে।
        </Typography>
        <Button variant="contained" size="large" onClick={() => navigate('/business/dashboard')}>
          ড্যাশবোর্ডে ফিরে যান
        </Button>
      </Paper>
    </Box>
  );
};

export default PackUnavailable;
