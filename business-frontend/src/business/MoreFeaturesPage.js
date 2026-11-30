import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle,
  List, ListItem, ListItemText, Paper, Switch, Typography,
} from '@mui/material';
import { businessFeaturesApi } from '../services/ErpApiService';
import { PACK_META } from '../config/packs';
import { usePlan } from '../contexts/PlanContext';
import { useModules } from '../contexts/ModuleContext';
import { apiMessage } from '../purchasing/purchaseData';

const nameOf = (id) => PACK_META[id]?.nameBn || id;

const captionOf = (pack) => [
  pack.included ? 'আপনার ব্যবসার ধরনে অন্তর্ভুক্ত' : null,
  pack.inPlan ? null : 'প্ল্যান আপগ্রেড প্রয়োজন',
].filter(Boolean);

/** Settings → "More features": the optional modules the owner may switch on or off for this business. */
const MoreFeaturesPage = ({ api = businessFeaturesApi }) => {
  const { refresh } = usePlan();
  const { refreshModules } = useModules();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [switchingOff, setSwitchingOff] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await api.list());
    } catch (e) {
      setError(apiMessage(e, 'সুবিধার তালিকা লোড করা যায়নি'));
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => { load(); }, [load]);

  const change = async (packId, enabled) => {
    setBusy(true);
    setError('');
    try {
      setData(await api.setPack(packId, enabled));
      // the menu follows the permissions and the module list
      refresh();
      refreshModules();
    } catch (e) {
      setError(apiMessage(e, 'সুবিধা বদলানো যায়নি'));
    } finally {
      setBusy(false);
    }
  };

  const onToggle = (pack, checked) => {
    if (checked) change(pack.id, true);
    else setSwitchingOff(pack.id);
  };

  const confirmOff = () => {
    const packId = switchingOff;
    setSwitchingOff(null);
    change(packId, false);
  };

  const body = () => {
    if (loading) {
      return (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
          <CircularProgress size={28} />
        </Box>
      );
    }
    if (!data) {
      return <Button variant="outlined" onClick={load}>আবার চেষ্টা করুন</Button>;
    }
    return (
      <Paper variant="outlined">
        <List disablePadding>
          {data.packs.map((pack, index) => (
            <ListItem
              key={pack.id}
              aria-label={nameOf(pack.id)}
              divider={index < data.packs.length - 1}
              secondaryAction={(
                <Switch
                  edge="end"
                  checked={pack.enabled}
                  disabled={busy || !pack.canChange}
                  onChange={(e) => onToggle(pack, e.target.checked)}
                  inputProps={{ 'aria-label': nameOf(pack.id) }}
                />
              )}
            >
              <ListItemText
                primary={nameOf(pack.id)}
                secondaryTypographyProps={{ component: 'div' }}
                secondary={captionOf(pack).map((caption) => <div key={caption}>{caption}</div>)}
              />
            </ListItem>
          ))}
        </List>
      </Paper>
    );
  };

  return (
    <Box sx={{ maxWidth: 720, mx: 'auto' }}>
      <Typography variant="h5" component="h1" sx={{ fontWeight: 700, mb: 0.5 }}>আরও সুবিধা</Typography>
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        আপনার ব্যবসায় যে সুবিধাগুলো দরকার সেগুলো চালু করুন।
      </Typography>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {body()}

      <Dialog open={Boolean(switchingOff)} onClose={() => setSwitchingOff(null)}>
        <DialogTitle>{switchingOff ? nameOf(switchingOff) : ''}</DialogTitle>
        <DialogContent>
          <DialogContentText>বন্ধ করলে স্ক্রিনটি মেনু থেকে সরে যাবে, তথ্য মুছবে না।</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSwitchingOff(null)}>বাতিল</Button>
          <Button variant="contained" onClick={confirmOff}>বন্ধ করুন</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default MoreFeaturesPage;
