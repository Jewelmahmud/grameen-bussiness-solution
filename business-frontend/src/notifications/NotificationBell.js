import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge, Box, Chip, IconButton, ListItemText, Menu, MenuItem } from '@mui/material';
import { Notifications as BellIcon } from '@mui/icons-material';
import { alertApi } from '../services/ErpApiService';
import { formatNumber } from '../utils/format';

/**
 * The header bell: what needs attention right now (GET /alerts). Nothing is stored and there is no
 * read or unread; it is asked again whenever the bell is opened or the business changes (`refreshKey`).
 */
const NotificationBell = ({ api = alertApi, refreshKey, sx }) => {
  const navigate = useNavigate();
  const [anchor, setAnchor] = useState(null);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [refused, setRefused] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api.list());
      setFailed(false);
    } catch (e) {
      setData(null);
      if (e?.response?.status === 403) setRefused(true);
      else setFailed(true);
    }
  }, [api]);

  useEffect(() => {
    setRefused(false);
    setData(null);
    load();
  }, [load, refreshKey]);

  if (refused) return null;

  const total = data?.total || 0;
  const items = data?.items || [];
  const note = (text) => <MenuItem key={text} disabled>{text}</MenuItem>;
  const open = (path) => { setAnchor(null); navigate(path); };

  return (
    <>
      <IconButton color="inherit" sx={sx} aria-label={total ? `বিজ্ঞপ্তি: ${formatNumber(total)}` : 'বিজ্ঞপ্তি'}
        onClick={(e) => { setAnchor(e.currentTarget); load(); }}>
        <Badge badgeContent={total ? formatNumber(total) : 0} color="error"><BellIcon /></Badge>
      </IconButton>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)} disableScrollLock
        PaperProps={{ sx: { width: 360, maxWidth: '92vw' } }}>
        {failed && note('বিজ্ঞপ্তি আনা যায়নি')}
        {!failed && !data && note('আনা হচ্ছে…')}
        {data && items.length === 0 && note('কোনো বিজ্ঞপ্তি নেই')}
        {items.map((item) => (
          <MenuItem key={item.type} onClick={() => open(item.path)} sx={{ whiteSpace: 'normal', alignItems: 'flex-start' }}>
            <ListItemText primary={item.title} secondary={item.samples.join(', ')} />
            <Box sx={{ pl: 1 }}><Chip size="small" color="primary" label={formatNumber(item.count)} /></Box>
          </MenuItem>
        ))}
        {data?.failed?.length > 0 && note('কিছু তথ্য আনা যায়নি')}
      </Menu>
    </>
  );
};

export default NotificationBell;
