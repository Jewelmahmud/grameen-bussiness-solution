import React from 'react';
import { Alert, AlertTitle, Box, Button, Typography } from '@mui/material';
import { Link } from 'react-router-dom';

/**
 * Card machine (bank terminal) integration does not exist yet. The old screen kept merchant ids in
 * the browser and "tested" a connection to nothing.
 */
const POSConfiguration = () => (
  <Box sx={{ p: { xs: 1, md: 3 }, maxWidth: 720 }}>
    <Typography variant="h5" fontWeight={700} sx={{ mb: 2 }}>POS কনফিগারেশন</Typography>
    <Alert severity="info" sx={{ mb: 2 }}>
      <AlertTitle>কার্ড মেশিন সংযোগ এখনো চালু হয়নি</AlertTitle>
      কার্ড বা মোবাইল ব্যাংকিংয়ের টাকা ব্যাংকের মেশিনে বা ফোনে নিন, তারপর POS-এ পেমেন্ট পদ্ধতি বেছে বিক্রয় সম্পন্ন করুন।
      রসিদের কাগজের মাপ (৫৮ বা ৮০ মিমি) বিক্রয় শেষে রসিদ জানালায় বেছে নেওয়া যায়।
    </Alert>
    <Button variant="contained" component={Link} to="/business/pos-system/sales">বিক্রয় পাতায় যান</Button>
  </Box>
);

export default POSConfiguration;
