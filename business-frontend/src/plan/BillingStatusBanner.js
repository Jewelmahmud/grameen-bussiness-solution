import React from 'react';
import { Alert, Button } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { usePlan } from '../contexts/PlanContext';
import { UPGRADE_PATH } from './LockedFeature';

/**
 * Displays a concise alert on the dashboard when the active paid subscription is
 * in its grace period, expired, or has 3 or fewer trial days left.
 */
const BillingStatusBanner = () => {
  const { entitlements } = usePlan();
  const navigate = useNavigate();
  const billing = entitlements?.billing;

  if (!billing || !billing.state) return null;

  const { state, daysLeft, graceDaysLeft } = billing;

  if (state === 'grace') {
    const daysText = Number(graceDaysLeft || 0).toLocaleString('bn-BD');
    return (
      <Alert
        severity="warning"
        sx={{ mb: 2, borderRadius: 2, alignItems: 'center' }}
        action={(
          <Button color="inherit" size="small" variant="outlined" onClick={() => navigate(UPGRADE_PATH)}>
            রিনিউ করুন
          </Button>
        )}
      >
        {`আপনার সাবস্ক্রিপশন গ্রেস পিরিয়ডে আছে (আর ${daysText} দিন বাকি)। নিরবচ্ছিন্ন সেবার জন্য দ্রুত রিনিউ করুন।`}
      </Alert>
    );
  }

  if (state === 'expired') {
    return (
      <Alert
        severity="error"
        sx={{ mb: 2, borderRadius: 2, alignItems: 'center' }}
        action={(
          <Button color="inherit" size="small" variant="contained" onClick={() => navigate(UPGRADE_PATH)}>
            রিনিউ করুন
          </Button>
        )}
      >
        আপনার সাবস্ক্রিপশনের মেয়াদ শেষ হয়ে গেছে। সব প্রিমিয়াম সুবিধা পুনরায় চালু করতে রিনিউ করুন।
      </Alert>
    );
  }

  if (state === 'trial' && daysLeft !== null && daysLeft !== undefined && Number(daysLeft) <= 3) {
    const daysText = Number(daysLeft).toLocaleString('bn-BD');
    return (
      <Alert
        severity="info"
        sx={{ mb: 2, borderRadius: 2, alignItems: 'center' }}
        action={(
          <Button color="inherit" size="small" variant="outlined" onClick={() => navigate(UPGRADE_PATH)}>
            আপগ্রেড করুন
          </Button>
        )}
      >
        {`আপনার ফ্রি ট্রায়ালের আর ${daysText} দিন বাকি আছে। পছন্দমতো প্ল্যানে আপগ্রেড করুন।`}
      </Alert>
    );
  }

  return null;
};

export default BillingStatusBanner;
