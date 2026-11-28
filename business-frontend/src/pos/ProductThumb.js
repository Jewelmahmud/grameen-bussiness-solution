import React, { useEffect, useState } from 'react';
import { Box } from '@mui/material';
import { ImageNotSupportedOutlined as NoImageIcon } from '@mui/icons-material';

const FRAME = { width: 80, height: 80, borderRadius: 2, flexShrink: 0, border: 1, borderColor: 'divider' };

/** A product's own picture, or an empty box: never a stand-in photo of something else. */
const ProductThumb = ({ src, name }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [src]);

  if (src && !failed) {
    return <Box component="img" src={src} alt={name} onError={() => setFailed(true)} sx={{ ...FRAME, objectFit: 'cover' }} />;
  }
  return (
    <Box role="img" aria-label={`${name} (ছবি নেই)`}
      sx={{ ...FRAME, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'text.disabled' }}>
      <NoImageIcon />
    </Box>
  );
};

export default ProductThumb;
