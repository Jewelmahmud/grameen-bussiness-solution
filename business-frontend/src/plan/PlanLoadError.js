import React from 'react';
import { Alert, Button } from '@mui/material';

/** Shown when the permissions of the business could not be loaded. */
const PlanLoadError = ({ onRetry }) => (
  <Alert
    severity="warning"
    sx={{ mb: 2 }}
    action={<Button color="inherit" size="small" onClick={() => onRetry()}>আবার চেষ্টা করুন</Button>}
  >
    অনুমতির তথ্য আনা যায়নি
  </Alert>
);

export default PlanLoadError;
