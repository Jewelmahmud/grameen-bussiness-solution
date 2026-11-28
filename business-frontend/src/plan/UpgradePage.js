import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Alert, Box, Button, Chip, CircularProgress, Grid, Paper, ToggleButton, ToggleButtonGroup, Typography,
} from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import { usePlan, usePlans } from '../contexts/PlanContext';
import { useOptionalBusiness } from '../business/BusinessContext';
import { FEATURE_LABELS } from '../config/planFeatures';
import { formatPlanPriceFor, normalizePlanId, planAmountFor } from '../config/plans';
import { paymentService } from '../payment/paymentService';
import { billingApi } from '../billing/billingApi';
import { BILLING_ACTION_LABELS, formatBillingAmount } from '../billing/billingData';

const goTo = (url) => window.location.assign(url);

/**
 * Plan comparison and payment. Preselects ?plan=, else the plan picked at sign-up, else the first
 * paid plan. Queries server-side unused-days credit quotes, supports one-time 14-day trial, and
 * starts SSLCommerz checkout (or instant credit-covered switch when netPayable === 0).
 */
const UpgradePage = ({ payment = paymentService, billing = billingApi, redirect = goTo }) => {
  const [params] = useSearchParams();
  const { entitlements, packMode, refresh } = usePlan();
  const businessCtx = useOptionalBusiness();
  const businessTypeUuid = packMode ? businessCtx?.activeBusiness?.business_type_uuid || null : null;
  const plans = usePlans(undefined, businessTypeUuid);
  const [picked, setPicked] = useState(null);
  const [period, setPeriod] = useState('monthly');
  const [quote, setQuote] = useState(null);
  const [paying, setPaying] = useState(false);
  const [startingTrial, setStartingTrial] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const exists = (id) => (id && plans.some((p) => p.id === id) ? id : null);
  const firstPaid = plans.find((p) => Number(p.monthly) > 0);
  const selectedId = picked
    || exists(normalizePlanId(params.get('plan')))
    || exists(entitlements?.requestedPlanCode)
    || (firstPaid && firstPaid.id);
  const selected = plans.find((p) => p.id === selectedId);
  const currentId = entitlements?.planCode || null;
  const amount = planAmountFor(selected, period);

  useEffect(() => {
    if (!selected?.id || !(amount > 0) || !billing?.getQuote || entitlements?.legacy) {
      setQuote(null);
      return undefined;
    }
    let active = true;
    billing.getQuote(selected.id, period)
      .then((data) => {
        if (active) setQuote(data || null);
      })
      .catch(() => {
        if (active) setQuote(null);
      });
    return () => { active = false; };
  }, [selected?.id, amount, period, billing, entitlements?.legacy, entitlements?.planCode]);

  const activeQuote = quote && quote.planCode === selected?.id && quote.period === period ? quote : null;
  const netPayable = activeQuote ? Number(activeQuote.netPayable) : amount;
  const creditApplied = activeQuote ? Number(activeQuote.creditAmount || 0) : 0;
  const isCreditSwitch = Boolean(activeQuote?.instantSwitch && netPayable === 0 && amount > 0);
  const trialEligible = Boolean(entitlements?.billing?.trialEligible) && amount > 0;

  const pay = async () => {
    setError('');
    setNotice('');
    setPaying(true);
    try {
      if (isCreditSwitch) {
        await billing.switchPlan(selected.id, period);
        await refresh();
        setNotice(`${selected.name} প্ল্যান সফলভাবে চালু হয়েছে।`);
        setPaying(false);
        return;
      }
      const { paymentUrl } = await payment.initiate(selected.id, period);
      redirect(paymentUrl);
    } catch (e) {
      setError(e?.response?.data?.message || 'পেমেন্ট শুরু করা যায়নি');
      setPaying(false);
    }
  };

  const handleStartTrial = async () => {
    if (!selected?.id || !billing?.startTrial) return;
    setError('');
    setNotice('');
    setStartingTrial(true);
    try {
      await billing.startTrial(selected.id);
      await refresh();
      setNotice(`${selected.name} প্ল্যানে ১৪ দিনের ফ্রি ট্রায়াল চালু হয়েছে।`);
    } catch (e) {
      setError(e?.response?.data?.message || 'ফ্রি ট্রায়াল শুরু করা যায়নি');
    } finally {
      setStartingTrial(false);
    }
  };

  return (
    <Box>
      <Typography variant="h5" sx={{ fontWeight: 700, mb: 0.5 }}>প্ল্যান আপগ্রেড করুন</Typography>
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        আপগ্রেড করলে আপনার সব পণ্য ও তথ্য যেমন আছে তেমনই থাকবে, শুধু নতুন ফিচার চালু হবে।
      </Typography>

      <ToggleButtonGroup
        exclusive
        size="small"
        color="primary"
        value={period}
        onChange={(e, value) => { if (value) setPeriod(value); }}
        aria-label="বিলিং মেয়াদ"
        sx={{ mb: 3 }}
      >
        <ToggleButton value="monthly">মাসিক</ToggleButton>
        <ToggleButton value="annual">বার্ষিক</ToggleButton>
      </ToggleButtonGroup>

      <Grid container spacing={2} role="radiogroup" aria-label="প্ল্যান">
        {plans.map((plan) => {
          const isSelected = plan.id === selectedId;
          return (
            <Grid item xs={12} sm={6} md={3} key={plan.id}>
              <Paper
                role="radio"
                aria-checked={isSelected ? 'true' : 'false'}
                tabIndex={0}
                onClick={() => setPicked(plan.id)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setPicked(plan.id); } }}
                elevation={0}
                sx={{
                  p: 2.5, height: '100%', cursor: 'pointer', borderRadius: 2,
                  border: '2px solid', borderColor: isSelected ? (plan.color || 'primary.main') : 'divider',
                  bgcolor: isSelected ? 'rgba(78, 39, 157, 0.04)' : 'background.paper',
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, mb: 1 }}>
                  <Typography variant="h6" sx={{ fontWeight: 700 }}>{plan.name}</Typography>
                  {plan.id === currentId && <Chip size="small" label="বর্তমান প্ল্যান" />}
                </Box>
                <Typography sx={{ fontWeight: 600, mb: 1.5 }}>{formatPlanPriceFor(plan, period)}</Typography>
                {(plan.features || []).map((line) => (
                  <Box key={line} sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', mb: 0.5 }}>
                    <CheckIcon sx={{ fontSize: 16, mt: '3px', color: plan.color || 'primary.main' }} />
                    <Typography variant="body2">{line}</Typography>
                  </Box>
                ))}
                {plan.industry && Array.isArray(plan.planFeatures) && plan.planFeatures.length > 0 && (
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 1.5 }}>
                    {plan.planFeatures.filter((f) => FEATURE_LABELS[f]).slice(0, 6).map((f) => (
                      <Chip key={f} size="small" variant="outlined" label={FEATURE_LABELS[f]} />
                    ))}
                  </Box>
                )}
              </Paper>
            </Grid>
          );
        })}
      </Grid>

      {activeQuote && (creditApplied > 0 || activeQuote.action === 'renew') && (
        <Paper
          variant="outlined"
          sx={{ mt: 3, p: 2, borderRadius: 2, bgcolor: 'rgba(18, 117, 203, 0.04)', maxWidth: 520 }}
        >
          <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
            {BILLING_ACTION_LABELS[activeQuote.action] || 'বিল হিসাব'}
          </Typography>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
            <Typography variant="body2" color="text.secondary">মূল মূল্য:</Typography>
            <Typography variant="body2">{formatBillingAmount(activeQuote.originalAmount)}</Typography>
          </Box>
          {creditApplied > 0 && (
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5, color: 'success.main' }}>
              <Typography variant="body2">
                {`অব্যবহৃত দিনের ক্রেডিট (${Number(activeQuote.remainingDays || 0).toLocaleString('bn-BD')} দিন):`}
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {`-${formatBillingAmount(creditApplied)}`}
              </Typography>
            </Box>
          )}
          <Box sx={{ display: 'flex', justifyContent: 'space-between', pt: 0.5, borderTop: '1px solid', borderColor: 'divider' }}>
            <Typography variant="body1" sx={{ fontWeight: 700 }}>সর্বমোট প্রদেয়:</Typography>
            <Typography variant="body1" sx={{ fontWeight: 700 }}>{formatBillingAmount(netPayable)}</Typography>
          </Box>
        </Paper>
      )}

      {error && <Alert severity="error" sx={{ mt: 3 }}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mt: 3 }}>{notice}</Alert>}

      <Box sx={{ mt: 3, display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
        {selected && (
          <Typography>
            {`বেছে নেওয়া প্ল্যান: ${selected.name} (${formatPlanPriceFor(selected, period)})`}
          </Typography>
        )}
        <Button
          variant="contained"
          size="large"
          disabled={(!(netPayable > 0) && !isCreditSwitch) || paying || startingTrial}
          onClick={pay}
          startIcon={paying ? <CircularProgress size={18} color="inherit" /> : null}
        >
          {isCreditSwitch
            ? 'ক্রেডিট দিয়ে প্ল্যান পরিবর্তন করুন'
            : `৳${netPayable.toLocaleString('bn-BD')} পরিশোধ করুন`}
        </Button>
        {trialEligible && (
          <Button
            variant="outlined"
            size="large"
            disabled={startingTrial || paying}
            onClick={handleStartTrial}
            startIcon={startingTrial ? <CircularProgress size={18} color="inherit" /> : null}
          >
            ১৪ দিনের ফ্রি ট্রায়াল শুরু করুন
          </Button>
        )}
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
        বিকাশ, নগদ, রকেট বা কার্ডে SSLCommerz-এর মাধ্যমে নিরাপদে পরিশোধ করুন।
      </Typography>
    </Box>
  );
};

export default UpgradePage;
