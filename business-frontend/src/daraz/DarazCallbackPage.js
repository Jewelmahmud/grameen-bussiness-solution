import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Box, Button, CircularProgress, Stack, Typography } from '@mui/material';
import { darazApi } from '../services/ErpApiService';

const DARAZ_PATH = '/business/dashboard/daraz';

const shopOf = (connection) => connection?.sellerName || connection?.shortCode || '';

/**
 * Completes the sign-in. A state works once, so a return address that is opened again is refused; when the
 * business is connected anyway, that is the answer, not an error.
 */
async function finishSignIn(api, code, state) {
  try {
    return { shop: shopOf(await api.connectComplete(code, state)), already: false };
  } catch (error) {
    if (error?.response?.data?.code !== 'DARAZ_STATE_INVALID') throw error;
    const connection = (await api.getStatus().catch(() => null))?.connection;
    if (!connection?.connected || connection.status === 'needs_reconnect') throw error;
    return { shop: shopOf(connection), already: true };
  }
}

/*
 * React.StrictMode runs effects twice, and the dashboard mounts its pages anew when the plan or the active
 * business is read again, so the request is kept outside the component: every mount for one state waits for
 * the same call and shows the same result.
 */
const attempts = new WeakMap(); // api -> Map(state -> promise)

function finishOnce(api, code, state) {
  if (!attempts.has(api)) attempts.set(api, new Map());
  const byState = attempts.get(api);
  if (!byState.has(state)) byState.set(state, finishSignIn(api, code, state));
  return byState.get(state);
}

const BackLink = ({ children }) => (
  <Box>
    <Button variant="contained" component={Link} to={DARAZ_PATH}>{children}</Button>
  </Box>
);

/** Where Daraz sends the vendor back: /business/dashboard/daraz/callback?code=…&state=… */
export default function DarazCallbackPage({ api = darazApi }) {
  const [params] = useSearchParams();
  const { pathname, state: historyState } = useLocation();
  const navigate = useNavigate();
  const code = params.get('code');
  const state = params.get('state');
  const [error, setError] = useState('');
  // Kept with the history entry, so it is still there after a remount or a reload of the cleaned address.
  const done = historyState?.darazSignIn;

  useEffect(() => {
    if (!code || !state) return undefined;
    let alive = true;
    finishOnce(api, code, state).then(
      // The used code and state leave the address.
      (darazSignIn) => { if (alive) navigate(pathname, { replace: true, state: { darazSignIn } }); },
      (err) => { if (alive) setError(err?.response?.data?.message || 'Daraz সংযোগ সম্পন্ন করা যায়নি'); },
    );
    return () => { alive = false; };
  }, [api, code, state, pathname, navigate]);

  let body;
  if (done) {
    body = (
      <>
        {done.already
          ? <Alert severity="info">Daraz অ্যাকাউন্ট সংযুক্ত আছে</Alert>
          : <Alert severity="success">Daraz অ্যাকাউন্ট সংযুক্ত হয়েছে</Alert>}
        {done.shop && <Typography>দোকান: {done.shop}</Typography>}
        <BackLink>Daraz পাতায় যান</BackLink>
      </>
    );
  } else if (!code || !state) {
    body = (
      <>
        <Alert severity="warning">Daraz থেকে সংযোগের প্রয়োজনীয় তথ্য পাওয়া যায়নি।</Alert>
        <BackLink>Daraz পাতায় ফিরে যান</BackLink>
      </>
    );
  } else if (error) {
    body = (
      <>
        <Alert severity="error">{error}</Alert>
        <BackLink>আবার সংযোগ শুরু করুন</BackLink>
      </>
    );
  } else {
    body = (
      <Box sx={{ p: 4, textAlign: 'center' }}>
        <CircularProgress size={28} />
        <Typography color="text.secondary" sx={{ mt: 2 }}>Daraz সংযোগ সম্পন্ন হচ্ছে…</Typography>
      </Box>
    );
  }

  return <Stack spacing={2} sx={{ p: { xs: 1.5, md: 3 }, maxWidth: 720 }}>{body}</Stack>;
}
