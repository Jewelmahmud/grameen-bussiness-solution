import React, { useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Divider,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Typography,
} from '@mui/material';
import {
  Assessment as SummaryIcon,
  Check as CheckIcon,
  KeyboardArrowDown as ArrowDownIcon,
  Store as StoreIcon,
} from '@mui/icons-material';
import { useOptionalBusiness } from './BusinessContext';
import { displayBusinessName, displayBusinessType } from './businessData';

/**
 * Active-business indicator and switcher (Phase 1).
 * - Single business: compact non-interactive pill showing the active shop name.
 * - Multiple businesses: dropdown menu allowing the owner to switch businesses.
 */
const BusinessSwitcher = ({ language = 'bn', variant = 'toolbar', onSwitched, onOpenSummary }) => {
  const ctx = useOptionalBusiness();
  const [anchorEl, setAnchorEl] = useState(null);

  if (!ctx) return null;
  const { businesses, activeBusiness, activeBusinessId, switchBusiness } = ctx;

  if (!activeBusiness || businesses.length === 0) return null;

  const isDrawer = variant === 'drawer';
  const activeName = displayBusinessName(activeBusiness, language);
  const activeType = displayBusinessType(activeBusiness, language);
  const ariaLabel = language === 'en' ? 'Switch business' : 'ব্যবসা পরিবর্তন করুন';
  const primaryBadge = language === 'en' ? 'Primary' : 'প্রধান';

  if (businesses.length === 1) {
    return (
      <Box
        data-testid="active-business-label"
        sx={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 0.75,
          px: 1.25,
          py: 0.5,
          borderRadius: 1.5,
          maxWidth: isDrawer ? '100%' : 220,
          bgcolor: isDrawer ? 'grey.100' : 'rgba(255,255,255,0.14)',
          color: isDrawer ? 'text.primary' : 'common.white',
        }}
      >
        <StoreIcon sx={{ fontSize: 18, flexShrink: 0 }} />
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="body2" noWrap sx={{ fontWeight: 600, lineHeight: 1.2 }}>
            {activeName}
          </Typography>
          {isDrawer && activeType && (
            <Typography variant="caption" color="text.secondary" noWrap display="block">
              {activeType}
            </Typography>
          )}
        </Box>
      </Box>
    );
  }

  const handleOpen = (event) => setAnchorEl(event.currentTarget);
  const handleClose = () => setAnchorEl(null);
  const handleSelect = (business) => {
    handleClose();
    if (business.business_uuid !== activeBusinessId) {
      switchBusiness(business.business_uuid);
      if (onSwitched) onSwitched(business);
    }
  };

  return (
    <>
      <Button
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={Boolean(anchorEl)}
        onClick={handleOpen}
        size="small"
        fullWidth={isDrawer}
        startIcon={<StoreIcon />}
        endIcon={<ArrowDownIcon />}
        sx={{
          textTransform: 'none',
          justifyContent: isDrawer ? 'space-between' : 'center',
          maxWidth: isDrawer ? '100%' : 240,
          px: 1.25,
          py: 0.5,
          borderRadius: 1.5,
          color: isDrawer ? 'text.primary' : 'common.white',
          bgcolor: isDrawer ? 'grey.100' : 'rgba(255,255,255,0.16)',
          border: isDrawer ? '1px solid' : '1px solid rgba(255,255,255,0.3)',
          borderColor: isDrawer ? 'divider' : 'rgba(255,255,255,0.3)',
          '&:hover': {
            bgcolor: isDrawer ? 'grey.200' : 'rgba(255,255,255,0.25)',
          },
        }}
      >
        <Typography variant="body2" noWrap sx={{ fontWeight: 600 }}>
          {activeName}
        </Typography>
      </Button>

      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={handleClose}
        disableScrollLock
        anchorOrigin={{ vertical: 'bottom', horizontal: isDrawer ? 'left' : 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: isDrawer ? 'left' : 'right' }}
        PaperProps={{ sx: { minWidth: 240, maxWidth: 320 } }}
      >
        {businesses.map((biz) => {
          const selected = biz.business_uuid === activeBusinessId;
          const name = displayBusinessName(biz, language);
          const type = displayBusinessType(biz, language);
          return (
            <MenuItem
              key={biz.business_uuid}
              selected={selected}
              onClick={() => handleSelect(biz)}
            >
              <ListItemIcon sx={{ minWidth: 32 }}>
                {selected ? <CheckIcon fontSize="small" color="primary" /> : <StoreIcon fontSize="small" />}
              </ListItemIcon>
              <ListItemText
                primary={
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                    <Typography variant="body2" noWrap sx={{ fontWeight: selected ? 600 : 400 }}>
                      {name}
                    </Typography>
                    {biz.is_primary && (
                      <Chip label={primaryBadge} size="small" variant="outlined" sx={{ height: 18, fontSize: '0.65rem' }} />
                    )}
                  </Box>
                }
                secondary={type || null}
              />
            </MenuItem>
          );
        })}
        {onOpenSummary && (
          [
            <Divider key="summary-div" />,
            <MenuItem
              key="all-businesses-summary"
              onClick={() => {
                handleClose();
                onOpenSummary();
              }}
            >
              <ListItemIcon sx={{ minWidth: 32 }}>
                <SummaryIcon fontSize="small" color="primary" />
              </ListItemIcon>
              <ListItemText primary={language === 'en' ? 'All businesses (Summary)' : 'সব ব্যবসা (সারসংক্ষেপ)'} />
            </MenuItem>,
          ]
        )}
      </Menu>
    </>
  );
};

export default BusinessSwitcher;
