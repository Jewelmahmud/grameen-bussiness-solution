import React from 'react';
import { Box } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { SCENE_WIDTH, SCENE_HEIGHT } from './heroScene/palette';
import sceneStyles from './heroScene/sceneStyles';
import Backdrop from './heroScene/Backdrop';
import WarehouseZone from './heroScene/WarehouseZone';
import LogisticsZone from './heroScene/LogisticsZone';
import ShopsZone from './heroScene/ShopsZone';
import PosZone from './heroScene/PosZone';
import BazaarZone from './heroScene/BazaarZone';
import Traffic from './heroScene/Traffic';

/**
 * Edge-to-edge animated street at the bottom of the landing hero. Left to right:
 * warehouse, parcel delivery, small shops, a POS sale and Grameen Bazaar, with
 * traffic crossing the road in front. All motion is CSS (see sceneStyles).
 */
const HeroBottomScene = () => {
  const { t } = useTranslation('landing');
  const labels = t('heroScene', { returnObjects: true });

  return (
    <Box aria-hidden="true" data-testid="hero-bottom-vector" sx={{ ...sceneStyles, mt: { xs: 3, md: 0 } }}>
      <svg
        viewBox={`0 0 ${SCENE_WIDTH} ${SCENE_HEIGHT}`}
        preserveAspectRatio="xMidYMax meet"
        fontFamily="inherit"
        xmlns="http://www.w3.org/2000/svg"
      >
        <Backdrop />
        <WarehouseZone labels={labels} />
        <LogisticsZone labels={labels} />
        <ShopsZone labels={labels} />
        <PosZone labels={labels} />
        <BazaarZone labels={labels} />
        <Traffic />
      </svg>
    </Box>
  );
};

export default HeroBottomScene;
