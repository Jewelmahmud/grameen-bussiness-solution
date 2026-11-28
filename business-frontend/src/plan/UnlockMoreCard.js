import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Button, Chip, Paper, Typography } from '@mui/material';
import LockIcon from '@mui/icons-material/Lock';
import { usePlan } from '../contexts/PlanContext';
import { useOptionalModules } from '../contexts/ModuleContext';
import { FEATURE_LABELS, MENU_FEATURES, filterEnabledFeatures, lockedFeatures } from '../config/planFeatures';
import { UPGRADE_PATH } from './LockedFeature';

/** Dashboard-home card listing the enabled modules the plan does not include. Nothing when none are locked. */
const UnlockMoreCard = ({ isModuleEnabled: isModuleEnabledProp } = {}) => {
  const navigate = useNavigate();
  const { entitlements } = usePlan();
  const moduleCtx = useOptionalModules();
  const isModuleEnabled = isModuleEnabledProp || moduleCtx?.isModuleEnabled || null;
  const locked = filterEnabledFeatures(lockedFeatures(entitlements, MENU_FEATURES), isModuleEnabled);
  if (locked.length === 0) return null;

  return (
    <Paper elevation={0} sx={{ p: 2.5, mb: 3, borderRadius: 2, border: '1px solid', borderColor: 'divider', display: 'flex', gap: 2, alignItems: { xs: 'flex-start', md: 'center' }, flexDirection: { xs: 'column', md: 'row' } }}>
      <Box sx={{ flex: 1 }}>
        <Typography variant="h6" sx={{ fontWeight: 700, mb: 1 }}>আরও ফিচার আনলক করুন</Typography>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          {locked.map((f) => (
            <Chip key={f} size="small" variant="outlined" icon={<LockIcon sx={{ fontSize: 14 }} />} label={FEATURE_LABELS[f] || f} />
          ))}
        </Box>
      </Box>
      <Button variant="contained" onClick={() => navigate(UPGRADE_PATH)}>প্ল্যান দেখুন</Button>
    </Paper>
  );
};

export default UnlockMoreCard;
