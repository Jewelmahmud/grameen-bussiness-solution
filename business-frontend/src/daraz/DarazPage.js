import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { darazApi } from '../services/ErpApiService';
import LockedFeature, { UPGRADE_PATH } from '../plan/LockedFeature';
import darazLogo from '../assets/daraz-logo.png';

// The version sent is the version of the text shown here. Draft until a lawyer approves it.
const TERMS_VERSION = 'draft-1';
const TERMS_TEXT = 'এই সেবা দিতে আমার Daraz সেলার অ্যাকাউন্টের তথ্য (পণ্য, দাম, স্টক, অর্ডার ও পেমেন্ট) ব্যবহারের অনুমতি আমি Grameen Business-কে দিচ্ছি। আমি Daraz Open Platform-এর শর্ত মেনে চলব। Daraz এই শর্ত আমার ওপর প্রয়োগ করতে পারবে, এবং শর্ত ভাঙলে বা Daraz নির্দেশ দিলে আমার ব্যবহার বন্ধ হবে। আমি যেকোনো সময় সংযোগ বিচ্ছিন্ন করতে পারি।';

const goTo = (url) => window.location.assign(url);
const messageOf = (error, fallback) => error?.response?.data?.message || fallback;
const longDate = (value) => new Date(value).toLocaleDateString('bn-BD', { day: 'numeric', month: 'long', year: 'numeric' });

/** The terms and the button that opens the Daraz sign-in. */
function ConnectForm({ label, busy, onConnect }) {
  const [accepted, setAccepted] = useState(false);
  return (
    <Stack spacing={2} alignItems="flex-start">
      <FormControlLabel
        sx={{ alignItems: 'flex-start' }}
        control={<Checkbox checked={accepted} onChange={(e) => setAccepted(e.target.checked)} sx={{ mt: -1 }} />}
        label={<Typography variant="body2">{TERMS_TEXT}</Typography>}
      />
      <Button variant="contained" disabled={!accepted || busy} onClick={onConnect}>{label}</Button>
    </Stack>
  );
}

function SettingsForm({ connection, warehouses, busy, onSave }) {
  const [warehouseUuid, setWarehouseUuid] = useState(connection.warehouseUuid || '');
  const [buffer, setBuffer] = useState(String(connection.stockBuffer ?? 0));
  // A stored warehouse that is no longer active is not offered, so another one has to be picked.
  const selected = warehouses.some((w) => w.warehouseUuid === warehouseUuid) ? warehouseUuid : '';

  const save = (event) => {
    event.preventDefault();
    onSave({ warehouse_uuid: selected, stock_buffer: Number(buffer) });
  };

  return (
    <Stack component="form" onSubmit={save} noValidate spacing={2} alignItems="flex-start">
      <TextField
        select
        fullWidth
        id="daraz-warehouse"
        label="স্টক গুদাম"
        value={selected}
        onChange={(e) => setWarehouseUuid(e.target.value)}
        disabled={warehouses.length === 0}
        helperText="Daraz-এর স্টক এই গুদাম থেকে হিসাব হবে"
      >
        {warehouses.map((w) => <MenuItem key={w.warehouseUuid} value={w.warehouseUuid}>{w.name}</MenuItem>)}
      </TextField>
      <TextField
        fullWidth
        id="daraz-stock-buffer"
        type="number"
        label="স্টক বাফার"
        value={buffer}
        onChange={(e) => setBuffer(e.target.value)}
        inputProps={{ min: 0, step: 1 }}
        helperText="দোকানের জন্য যতটি পণ্য সংরক্ষিত রাখবেন"
      />
      <Button type="submit" variant="contained" disabled={busy || !selected || buffer === ''}>
        সেটিংস সংরক্ষণ করুন
      </Button>
    </Stack>
  );
}

export default function DarazPage({ api = darazApi, redirect = goTo }) {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setStatus(await api.getStatus());
    } catch (err) {
      setError(messageOf(err, 'Daraz সংযোগের তথ্য লোড করা যায়নি'));
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => { load(); }, [load]);

  const connection = status?.connection;
  const connected = Boolean(connection?.connected);
  // The active warehouses of this business, the only ones its connection accepts.
  const warehouses = status?.warehouses || [];

  /** Runs one change and shows its error; the controls stay disabled meanwhile. */
  const run = async (work, fallback) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await work();
    } catch (err) {
      setError(messageOf(err, fallback));
    } finally {
      setBusy(false);
    }
  };

  const connect = () => run(async () => {
    const { authorizeUrl } = await api.connectStart(TERMS_VERSION);
    redirect(authorizeUrl);
  }, 'Daraz সংযোগ শুরু করা যায়নি');

  const saveSettings = (settings) => run(async () => {
    const saved = await api.updateSettings(settings);
    setStatus((current) => ({ ...current, connection: saved }));
    setNotice('সেটিংস সংরক্ষণ হয়েছে');
  }, 'সেটিংস সংরক্ষণ করা যায়নি');

  const disconnect = () => {
    setConfirming(false);
    return run(async () => {
      await api.disconnect();
      setStatus((current) => ({ ...current, connection: { connected: false } }));
      setNotice('Daraz সংযোগ বিচ্ছিন্ন হয়েছে');
    }, 'সংযোগ বিচ্ছিন্ন করা যায়নি');
  };

  // Switched off on the server, or not in the plan: an existing connection can then only be ended.
  const enabled = Boolean(status?.enabled);
  const allowed = status?.allowed !== false;
  const usable = enabled && allowed;
  const needsReconnect = connection?.status === 'needs_reconnect';
  const endsSoon = !needsReconnect && Boolean(connection?.reconnectSoon);

  let body = null;
  if (loading) {
    body = <Box sx={{ p: 4, textAlign: 'center' }}><CircularProgress size={28} /></Box>;
  } else if (!status) {
    body = <Button variant="outlined" onClick={load}>আবার চেষ্টা করুন</Button>;
  } else if (!connected && !enabled) {
    body = (
      <Paper variant="outlined" sx={{ p: 4, textAlign: 'center' }}>
        <Typography variant="h6" fontWeight={700} sx={{ mb: 1 }}>শীঘ্রই আসছে</Typography>
        <Typography color="text.secondary">Daraz-এ বিক্রির সুবিধা এখনও চালু হয়নি।</Typography>
      </Paper>
    );
  } else if (!connected && !allowed) {
    body = <LockedFeature feature="daraz" />;
  } else if (!connected) {
    body = (
      <Paper variant="outlined" sx={{ p: { xs: 2, md: 3 } }}>
        <Typography variant="h6" fontWeight={700} sx={{ mb: 2 }}>Daraz সেলার অ্যাকাউন্ট সংযোগ</Typography>
        <ConnectForm label="Daraz অ্যাকাউন্ট সংযুক্ত করুন" busy={busy} onConnect={connect} />
      </Paper>
    );
  } else {
    body = (
      <Stack spacing={2}>
        {!enabled && (
          <Alert severity="info">Daraz সুবিধা এখন চালু নেই। চাইলে সংযোগ বিচ্ছিন্ন করতে পারেন।</Alert>
        )}
        {enabled && !allowed && (
          <Alert
            severity="info"
            action={<Button component={Link} to={UPGRADE_PATH} color="inherit" size="small">আপগ্রেড করুন</Button>}
          >
            আপনার বর্তমান প্ল্যানে Daraz বিক্রয় নেই। আবার ব্যবহার করতে প্ল্যান আপগ্রেড করুন।
          </Alert>
        )}
        {usable && needsReconnect && (
          <Alert severity="error">Daraz সংযোগটি আর কাজ করছে না। আবার সংযোগ করুন।</Alert>
        )}
        {usable && endsSoon && (
          <Alert severity="warning">
            {`Daraz সংযোগের মেয়াদ শেষ হবে ${longDate(connection.reconnectBy)} তারিখে। তার আগে আবার সংযোগ করুন।`}
          </Alert>
        )}
        {usable && connection.lastError && <Alert severity="warning">সর্বশেষ ত্রুটি: {connection.lastError}</Alert>}

        <Paper variant="outlined" sx={{ p: { xs: 2, md: 3 } }}>
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={2}>
            <Box>
              <Typography variant="h6" fontWeight={700}>{connection.sellerName || connection.shortCode}</Typography>
              <Typography variant="body2" color="text.secondary">
                বিক্রেতা কোড: {connection.shortCode || connection.sellerId}
              </Typography>
            </Box>
            <Chip
              size="small"
              color={needsReconnect ? 'error' : 'success'}
              label={needsReconnect ? 'পুনরায় সংযোগ প্রয়োজন' : 'সংযুক্ত'}
            />
          </Stack>
        </Paper>

        {usable && (needsReconnect || endsSoon) && (
          <Paper variant="outlined" sx={{ p: { xs: 2, md: 3 } }}>
            <ConnectForm label="আবার সংযোগ করুন" busy={busy} onConnect={connect} />
          </Paper>
        )}

        {usable && (
          <Paper variant="outlined" sx={{ p: { xs: 2, md: 3 } }}>
            <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 2 }}>স্টক সেটিংস</Typography>
            {warehouses.length === 0 && (
              <Alert severity="info" sx={{ mb: 2 }}>
                এই ব্যবসার কোনো সক্রিয় গুদাম নেই। স্টক সেটিংস করতে আগে এই ব্যবসার জন্য একটি গুদাম তৈরি করুন।
              </Alert>
            )}
            <SettingsForm connection={connection} warehouses={warehouses} busy={busy} onSave={saveSettings} />
          </Paper>
        )}

        <Box>
          <Button variant="outlined" color="error" disabled={busy} onClick={() => setConfirming(true)}>
            সংযোগ বিচ্ছিন্ন করুন
          </Button>
        </Box>
      </Stack>
    );
  }

  return (
    <Box sx={{ p: { xs: 1.5, md: 3 }, maxWidth: 720 }}>
      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 2.5 }}>
        <Box
          sx={{
            bgcolor: '#f85606',
            px: 1.5,
            py: 0.75,
            borderRadius: 1.5,
            display: 'inline-flex',
            alignItems: 'center',
          }}
        >
          <Box
            component="img"
            src={darazLogo}
            alt="Daraz"
            sx={{ height: 28, width: 'auto', display: 'block' }}
          />
        </Box>
        <Typography variant="h5" fontWeight={700}>বিক্রয়</Typography>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }}>{notice}</Alert>}
      {body}

      <Dialog open={confirming} onClose={() => setConfirming(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Daraz সংযোগ বিচ্ছিন্ন করবেন?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            বিচ্ছিন্ন করলে এই ব্যবসা থেকে Daraz অ্যাকাউন্টের সংযোগ মুছে যাবে। আবার ব্যবহার করতে নতুন করে সংযোগ করতে হবে।
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirming(false)}>বাতিল</Button>
          <Button variant="contained" color="error" onClick={disconnect}>হ্যাঁ, বিচ্ছিন্ন করুন</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
