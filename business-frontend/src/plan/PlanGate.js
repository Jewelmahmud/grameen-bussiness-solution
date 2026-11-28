import React from 'react';
import { Box, CircularProgress } from '@mui/material';
import { usePlan } from '../contexts/PlanContext';
import LockedFeature from './LockedFeature';
import PackUnavailable from './PackUnavailable';

/**
 * Renders `children` when the active business + plan includes `feature` (one feature or any of several).
 * Outside the business's industry packs -> PackUnavailable; inside industry packs but missing from tier -> LockedFeature.
 * Waits while entitlements are loading so a locked screen never mounts briefly and fires a 403 call.
 */
const PlanGate = ({ feature, children }) => {
  const { allows, industryAllows, loading } = usePlan();
  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
        <CircularProgress size={28} />
      </Box>
    );
  }
  if (allows(feature)) return children;
  const primaryFeature = Array.isArray(feature) ? feature[0] : feature;
  if (typeof industryAllows === 'function' && !industryAllows(feature)) {
    return <PackUnavailable feature={primaryFeature} />;
  }
  return <LockedFeature feature={primaryFeature} />;
};

export default PlanGate;
