import React from 'react';
import { Link } from 'react-router-dom';
import { Alert, Box, Button, CircularProgress, Typography } from '@mui/material';

export const Loading = () => (
  <Box sx={{ display: 'flex', justifyContent: 'center', py: 10 }}><CircularProgress /></Box>
);

export const LoadError = ({ message, retry }) => (
  <Alert severity="error" sx={{ my: 4 }} action={<Button color="inherit" size="small" onClick={retry}>আবার চেষ্টা করুন</Button>}>
    {message}
  </Alert>
);

export const NotFound = ({ title, backTo = '/', backLabel = 'হোমপেজে যান' }) => (
  <Box sx={{ textAlign: 'center', py: 10 }}>
    <Typography variant="h5" sx={{ mb: 3 }}>{title}</Typography>
    <Button component={Link} to={backTo} variant="contained">{backLabel}</Button>
  </Box>
);
