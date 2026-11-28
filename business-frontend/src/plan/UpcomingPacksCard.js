import React from 'react';
import { Box, Chip, Paper, Typography } from '@mui/material';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import { usePlan } from '../contexts/PlanContext';

/** Dashboard-home card showing unbuilt capability packs belonging to the active business's industry. */
const UpcomingPacksCard = () => {
  const { upcomingPacks } = usePlan();
  if (!Array.isArray(upcomingPacks) || upcomingPacks.length === 0) return null;

  return (
    <Paper elevation={0} sx={{ p: 2, mb: 3, borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
      <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1 }}>
        আপনার ব্যবসার জন্য শীঘ্রই আসছে
      </Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        {upcomingPacks.map((pack) => (
          <Chip
            key={pack.id}
            size="small"
            variant="outlined"
            color="info"
            icon={<AutoAwesomeIcon sx={{ fontSize: 14 }} />}
            label={`${pack.nameBn} · শীঘ্রই আসছে`}
          />
        ))}
      </Box>
    </Paper>
  );
};

export default UpcomingPacksCard;
