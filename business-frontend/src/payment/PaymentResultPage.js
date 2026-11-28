import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Box, Button, CircularProgress, Paper, Typography } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import HourglassTopIcon from '@mui/icons-material/HourglassTop';
import SearchOffIcon from '@mui/icons-material/SearchOff';
import { usePlan, usePlans } from '../contexts/PlanContext';
import { UPGRADE_PATH } from '../plan/LockedFeature';
import { paymentService } from './paymentService';

/**
 * Where the gateway's return lands (via the backend): shows whether the payment went through.
 * A payment can still be pending for a moment (gateway confirmation), so it re-checks a few times.
 */
const PaymentResultPage = ({ payment = paymentService, pollMs = 2000, maxPolls = 5 }) => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { refresh } = usePlan();
  const plans = usePlans();
  const tranId = params.get('tran_id');
  const outcome = params.get('outcome');

  const [state, setState] = useState(tranId ? 'checking' : 'notfound');
  const [info, setInfo] = useState(null);
  const [round, setRound] = useState(0);
  const refreshed = useRef(false);

  useEffect(() => {
    if (!tranId) return undefined;
    let cancelled = false;
    let timer = null;
    setState('checking');

    const check = async (attempt) => {
      try {
        const result = await payment.status(tranId);
        if (cancelled) return;
        setInfo(result);
        if (result.status === 'paid') return setState('paid');
        if (result.status === 'failed' || outcome) return setState('failed');
        if (attempt + 1 < maxPolls) {
          timer = setTimeout(() => check(attempt + 1), pollMs);
          return undefined;
        }
        return setState('pending');
      } catch (e) {
        if (!cancelled) setState('notfound');
        return undefined;
      }
    };
    check(0);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [tranId, outcome, payment, pollMs, maxPolls, round]);

  // The new plan only shows once entitlements are reloaded.
  useEffect(() => {
    if (state === 'paid' && !refreshed.current) {
      refreshed.current = true;
      refresh();
    }
  }, [state, refresh]);

  const planName = info && (plans.find((p) => p.id === info.planCode)?.name || info.planCode);

  const views = {
    checking: { icon: <CircularProgress />, title: 'পেমেন্ট যাচাই হচ্ছে…' },
    pending: {
      icon: <HourglassTopIcon color="warning" sx={{ fontSize: 56 }} />,
      title: 'পেমেন্ট যাচাই হচ্ছে…',
      text: 'গেটওয়ে থেকে নিশ্চিতকরণ এখনও আসেনি। একটু পরে আবার দেখুন।',
      action: <Button variant="contained" onClick={() => setRound((r) => r + 1)}>আবার দেখুন</Button>,
    },
    paid: {
      icon: <CheckCircleIcon color="success" sx={{ fontSize: 56 }} />,
      title: 'আপনার প্ল্যান চালু হয়েছে',
      text: planName ? `${planName} প্ল্যানের সব ফিচার এখন ব্যবহার করতে পারবেন।` : null,
      action: <Button variant="contained" onClick={() => navigate('/business/dashboard')}>ড্যাশবোর্ডে যান</Button>,
    },
    failed: {
      icon: <ErrorOutlineIcon color="error" sx={{ fontSize: 56 }} />,
      title: 'পেমেন্ট সম্পন্ন হয়নি',
      text: outcome === 'cancel' ? 'আপনি পেমেন্ট বাতিল করেছেন। কোনো টাকা কাটা হয়নি।' : 'পেমেন্ট সফল হয়নি। আবার চেষ্টা করুন।',
      action: (
        <Button
          variant="contained"
          onClick={() => navigate(info?.planCode ? `${UPGRADE_PATH}?plan=${info.planCode}` : UPGRADE_PATH)}
        >
          আবার চেষ্টা করুন
        </Button>
      ),
    },
    notfound: {
      icon: <SearchOffIcon color="disabled" sx={{ fontSize: 56 }} />,
      title: 'পেমেন্ট পাওয়া যায়নি',
      action: <Button variant="outlined" onClick={() => navigate(UPGRADE_PATH)}>প্ল্যান দেখুন</Button>,
    },
  };
  const view = views[state];

  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', py: { xs: 4, md: 8 } }}>
      <Paper elevation={0} sx={{ p: { xs: 3, md: 5 }, maxWidth: 480, width: '100%', textAlign: 'center', border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
        <Box sx={{ mb: 2 }}>{view.icon}</Box>
        <Typography variant="h5" sx={{ fontWeight: 700, mb: 1 }}>{view.title}</Typography>
        {view.text && <Typography color="text.secondary" sx={{ mb: 3 }}>{view.text}</Typography>}
        {view.action}
      </Paper>
    </Box>
  );
};

export default PaymentResultPage;
