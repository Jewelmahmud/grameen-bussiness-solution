import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Button, Chip, Paper, Typography } from '@mui/material';
import LockIcon from '@mui/icons-material/Lock';
import { usePlan, usePlans } from '../contexts/PlanContext';
import { FEATURE_LABELS, pickUpgradePlan } from '../config/planFeatures';
import { formatPlanPrice } from '../config/plans';

export const UPGRADE_PATH = '/business/dashboard/upgrade';

/** Shown in place of a screen the tenant's plan does not include. */
const LockedFeature = ({ feature }) => {
  const navigate = useNavigate();
  const { entitlements } = usePlan();
  const plans = usePlans();
  const requested = entitlements?.requestedPlanCode || null;
  const plan = pickUpgradePlan(plans, feature, requested);
  const label = FEATURE_LABELS[feature] || feature;

  const upgrade = () => navigate(plan ? `${UPGRADE_PATH}?plan=${plan.id}` : UPGRADE_PATH);

  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', py: { xs: 4, md: 8 } }}>
      <Paper elevation={0} sx={{ p: { xs: 3, md: 5 }, maxWidth: 520, width: '100%', textAlign: 'center', border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
        <Box sx={{ width: 64, height: 64, mx: 'auto', mb: 2, borderRadius: '50%', bgcolor: 'rgba(78, 39, 157, 0.08)', color: 'primary.main', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <LockIcon fontSize="large" />
        </Box>
        <Typography variant="h5" sx={{ fontWeight: 700, mb: 1 }}>
          {`${label} আপনার বর্তমান প্ল্যানে নেই`}
        </Typography>
        <Typography color="text.secondary" sx={{ mb: 3 }}>
          প্ল্যান আপগ্রেড করলেই এই ফিচারটি চালু হবে। আপনার সব পণ্য ও তথ্য যেমন আছে তেমনই থাকবে।
        </Typography>

        {plan && (
          <Box sx={{ p: 2, mb: 3, borderRadius: 2, border: '2px solid', borderColor: plan.color || 'primary.main' }}>
            <Typography variant="overline" color="text.secondary">যে প্ল্যানে পাবেন</Typography>
            <Typography variant="h6" sx={{ fontWeight: 700 }}>{plan.name}</Typography>
            <Typography color="text.secondary">{formatPlanPrice(plan)}</Typography>
            {plan.id === requested && (
              <Chip size="small" color="primary" variant="outlined" sx={{ mt: 1 }} label="সাইন-আপের সময় আপনি এই প্ল্যান বেছে নিয়েছিলেন" />
            )}
          </Box>
        )}

        <Button variant="contained" size="large" onClick={upgrade}>আপগ্রেড করুন</Button>
      </Paper>
    </Box>
  );
};

export default LockedFeature;
