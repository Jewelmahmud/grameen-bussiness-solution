import React from 'react';
import { Box, CircularProgress } from '@mui/material';
import { usePlan } from '../contexts/PlanContext';
import { coreAllows } from '../config/packs';
import PlanLoadError from './PlanLoadError';
import LockedFeature from './LockedFeature';
import PackUnavailable from './PackUnavailable';

/**
 * Renders `children` when the active business + plan includes `feature` (one feature or any of several).
 * Outside the business's industry packs -> PackUnavailable; inside industry packs but missing from tier -> LockedFeature.
 * Waits while entitlements are loading so a locked screen never mounts briefly and fires a 403 call.
 * If they cannot be loaded, only core screens open; others offer a retry.
 */
const PlanGate = ({ feature, children }) => {
  const { allows, industryAllows, status, refresh } = usePlan();
  if (status === 'loading') {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
        <CircularProgress size={28} />
      </Box>
    );
  }
  if (status === 'error') return coreAllows(feature) ? children : <PlanLoadError onRetry={refresh} />;
  const primaryFeature = Array.isArray(feature) ? feature[0] : feature;
  // The business type comes first: a screen outside it is not offered as a plan upgrade.
  if (!industryAllows(feature)) return <PackUnavailable feature={primaryFeature} />;
  if (!allows(feature)) return <LockedFeature feature={primaryFeature} />;
  return children;
};

export default PlanGate;
