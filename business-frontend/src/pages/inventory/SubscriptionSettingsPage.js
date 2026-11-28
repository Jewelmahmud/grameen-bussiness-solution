import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import {
  CardMembership as SubscriptionIcon,
  Download as DownloadIcon,
  Refresh as RefreshIcon,
  TrendingUp as UpgradeIcon,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { usePlan } from '../../contexts/PlanContext';
import { billingApi } from '../../billing/billingApi';
import {
  BILLING_ACTION_LABELS,
  BILLING_PERIOD_LABELS,
  BILLING_STATUS_META,
  INVOICE_CSV_COLUMNS,
  INVOICE_STATUS_LABELS,
  formatBillingAmount,
  formatBillingDate,
} from '../../billing/billingData';
import { downloadCsv } from '../../utils/csvExport';
import { UPGRADE_PATH } from '../../plan/LockedFeature';

const formatLimit = (val) => (val === null || val === undefined ? 'সীমাহীন' : Number(val).toLocaleString('bn-BD'));

/**
 * Subscription settings: live lifecycle status (active / trial / grace / expired / free / legacy),
 * trial activation for eligible free vendors, renewal/upgrade entry points, free downgrade, and
 * subscription invoice history with CSV download.
 */
const SubscriptionSettingsPage = ({ billing = billingApi }) => {
  const navigate = useNavigate();
  const { refresh } = usePlan();

  const [current, setCurrent] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmFreeOpen, setConfirmFreeOpen] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadBilling = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [cur, invs] = await Promise.all([
        billing.getCurrent(),
        billing.listInvoices().catch(() => []),
      ]);
      setCurrent(cur);
      setInvoices(Array.isArray(invs) ? invs : []);
    } catch (e) {
      setError(e?.response?.data?.message || 'সাবস্ক্রিপশন তথ্য লোড করতে ব্যর্থ হয়েছে');
    } finally {
      setLoading(false);
    }
  }, [billing]);

  useEffect(() => {
    loadBilling();
  }, [loadBilling]);

  const handleStartTrial = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await billing.startTrial('dokandar');
      await Promise.all([loadBilling(), refresh()]);
      setNotice('১৪ দিনের ফ্রি ট্রায়াল সফলভাবে চালু হয়েছে।');
    } catch (e) {
      setError(e?.response?.data?.message || 'ফ্রি ট্রায়াল শুরু করা যায়নি');
    } finally {
      setBusy(false);
    }
  };

  const handleDowngradeFree = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await billing.switchPlan('vendor_free', 'monthly');
      setConfirmFreeOpen(false);
      await Promise.all([loadBilling(), refresh()]);
      setNotice('গ্রামীণ ভেন্ডর (ফ্রি) প্ল্যানে পরিবর্তন করা হয়েছে।');
    } catch (e) {
      setError(e?.response?.data?.message || 'প্ল্যান পরিবর্তন করা যায়নি');
    } finally {
      setBusy(false);
    }
  };

  if (loading && !current) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  const stateKey = current?.state || current?.status || 'active';
  const statusMeta = BILLING_STATUS_META[stateKey] || { label: stateKey, color: 'default' };
  const limits = current?.limits || {};
  const isPaidPlan = Number(current?.amount || 0) > 0;
  const planCode = current?.planCode || current?.plan || null;

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 2, mb: 3 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <SubscriptionIcon color="primary" sx={{ fontSize: 32 }} />
          <Box>
            <Typography variant="h5" sx={{ fontWeight: 700 }}>সাবস্ক্রিপশন ও বিলিং</Typography>
            <Typography variant="body2" color="text.secondary">
              আপনার বর্তমান প্ল্যান, মেয়াদ, ট্রায়াল ও পেমেন্ট ইনভয়েস পরিচালনা করুন।
            </Typography>
          </Box>
        </Box>
        <Button
          variant="outlined"
          startIcon={loading ? <CircularProgress size={16} /> : <RefreshIcon />}
          onClick={loadBilling}
          disabled={loading}
        >
          রিফ্রেশ
        </Button>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2, borderRadius: 2 }}>{notice}</Alert>}

      {stateKey === 'grace' && (
        <Alert
          severity="warning"
          sx={{ mb: 3, borderRadius: 2, alignItems: 'center' }}
          action={(
            <Button color="inherit" variant="outlined" size="small" onClick={() => navigate(`${UPGRADE_PATH}?plan=${planCode || 'dokandar'}`)}>
              এখনই রিনিউ করুন
            </Button>
          )}
        >
          {`আপনার সাবস্ক্রিপশন গ্রেস পিরিয়ডে রয়েছে (আর ${Number(current?.graceDaysLeft || 0).toLocaleString('bn-BD')} দিন বাকি, শেষ তারিখ: ${formatBillingDate(current?.graceEndsAt)})।`}
        </Alert>
      )}

      {stateKey === 'expired' && (
        <Alert
          severity="error"
          sx={{ mb: 3, borderRadius: 2, alignItems: 'center' }}
          action={(
            <Button color="inherit" variant="contained" size="small" onClick={() => navigate(`${UPGRADE_PATH}?plan=${planCode || 'dokandar'}`)}>
              প্ল্যান রিনিউ করুন
            </Button>
          )}
        >
          আপনার সাবস্ক্রিপশনের মেয়াদ শেষ হয়ে গেছে। সব ফিচার পুনরায় চালু করতে রিনিউ করুন।
        </Alert>
      )}

      {stateKey === 'trial' && (
        <Alert severity="info" sx={{ mb: 3, borderRadius: 2 }}>
          {`ফ্রি ট্রায়াল চলছে — আর ${Number(current?.daysLeft || 0).toLocaleString('bn-BD')} দিন বাকি (শেষ তারিখ: ${formatBillingDate(current?.trialEndsAt || current?.end_date)})।`}
        </Alert>
      )}

      <Card variant="outlined" sx={{ mb: 3, borderRadius: 2 }}>
        <CardContent sx={{ p: 3 }}>
          <Grid container spacing={3} alignItems="center">
            <Grid item xs={12} md={6}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1, flexWrap: 'wrap' }}>
                <Typography variant="h5" sx={{ fontWeight: 700 }}>
                  {current?.plan_name || 'লিগ্যাসি প্ল্যান'}
                </Typography>
                <Chip label={statusMeta.label} color={statusMeta.color} size="small" />
                {current?.billingPeriod && isPaidPlan && (
                  <Chip
                    label={BILLING_PERIOD_LABELS[current.billingPeriod] || current.billingPeriod}
                    variant="outlined"
                    size="small"
                  />
                )}
              </Box>
              <Typography variant="h6" color="primary" sx={{ fontWeight: 700, mb: 1.5 }}>
                {isPaidPlan ? `${formatBillingAmount(current?.amount)} / ${BILLING_PERIOD_LABELS[current?.billingPeriod] || 'মাস'}` : 'ফ্রি প্ল্যান (৳০)'}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {`শুরু: ${formatBillingDate(current?.start_date)} • মেয়াদ শেষ: ${formatBillingDate(current?.trialEndsAt || current?.end_date)}`}
              </Typography>
            </Grid>

            <Grid item xs={12} md={6}>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mb: 2 }}>
                <Chip size="small" variant="outlined" label={`পণ্য সীমা: ${formatLimit(limits.products)}`} />
                <Chip size="small" variant="outlined" label={`ব্যবহারকারী: ${formatLimit(limits.users)}`} />
                <Chip size="small" variant="outlined" label={`ব্যবসা: ${formatLimit(limits.businesses)}`} />
                <Chip size="small" variant="outlined" label={`গুদাম: ${formatLimit(limits.warehouses)}`} />
              </Box>
              <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
                <Button
                  variant="contained"
                  startIcon={<UpgradeIcon />}
                  onClick={() => navigate(UPGRADE_PATH)}
                >
                  {isPaidPlan ? 'রিনিউ / আপগ্রেড করুন' : 'প্ল্যান আপগ্রেড করুন'}
                </Button>
                {current?.trialEligible && (
                  <Button
                    variant="outlined"
                    disabled={busy}
                    onClick={handleStartTrial}
                    startIcon={busy ? <CircularProgress size={16} /> : null}
                  >
                    ১৪ দিনের ফ্রি ট্রায়াল শুরু করুন
                  </Button>
                )}
                {isPaidPlan && planCode !== 'vendor_free' && (
                  <Button
                    variant="text"
                    color="inherit"
                    disabled={busy}
                    onClick={() => setConfirmFreeOpen(true)}
                  >
                    ফ্রি প্ল্যানে যান
                  </Button>
                )}
              </Box>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      <Paper variant="outlined" sx={{ borderRadius: 2, p: 2.5 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1, mb: 2 }}>
          <Typography variant="h6" sx={{ fontWeight: 700 }}>ইনভয়েস ইতিহাস</Typography>
          <Button
            size="small"
            variant="outlined"
            startIcon={<DownloadIcon />}
            disabled={invoices.length === 0}
            onClick={() => downloadCsv({ filename: 'subscription-invoices.csv', columns: INVOICE_CSV_COLUMNS, rows: invoices })}
          >
            CSV এক্সপোর্ট
          </Button>
        </Box>

        {invoices.length === 0 ? (
          <Typography color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>
            এখনও কোনো সাবস্ক্রিপশন ইনভয়েস নেই
          </Typography>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>ইনভয়েস নম্বর</TableCell>
                  <TableCell>প্ল্যান</TableCell>
                  <TableCell>ধরন</TableCell>
                  <TableCell align="right">মূল মূল্য</TableCell>
                  <TableCell align="right">ক্রেডিট</TableCell>
                  <TableCell align="right">প্রদেয়</TableCell>
                  <TableCell>সময়কাল</TableCell>
                  <TableCell>অবস্থা</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {invoices.map((inv) => {
                  const invMeta = INVOICE_STATUS_LABELS[inv.status] || { label: inv.status, color: 'default' };
                  return (
                    <TableRow key={inv.invoice_uuid || inv.invoice_number}>
                      <TableCell sx={{ fontWeight: 600 }}>{inv.invoice_number}</TableCell>
                      <TableCell>{inv.plan_code}</TableCell>
                      <TableCell>
                        {`${BILLING_ACTION_LABELS[inv.billing_action] || inv.billing_action} (${BILLING_PERIOD_LABELS[inv.billing_period] || inv.billing_period})`}
                      </TableCell>
                      <TableCell align="right">{formatBillingAmount(inv.original_amount)}</TableCell>
                      <TableCell align="right" sx={{ color: Number(inv.credit_amount) > 0 ? 'success.main' : 'text.secondary' }}>
                        {Number(inv.credit_amount) > 0 ? `-${formatBillingAmount(inv.credit_amount)}` : '—'}
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>{formatBillingAmount(inv.net_amount)}</TableCell>
                      <TableCell>
                        {`${formatBillingDate(inv.period_start)} – ${formatBillingDate(inv.period_end)}`}
                      </TableCell>
                      <TableCell>
                        <Chip size="small" label={invMeta.label} color={invMeta.color} />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      <Dialog open={confirmFreeOpen} onClose={() => !busy && setConfirmFreeOpen(false)}>
        <DialogTitle>ফ্রি প্ল্যানে পরিবর্তন নিশ্চিত করুন</DialogTitle>
        <DialogContent>
          <Typography variant="body2">
            ফ্রি প্ল্যানে (গ্রামীণ ভেন্ডর) গেলে পিওএস, হিসাব এবং অন্যান্য পেইড মডিউল বন্ধ হয়ে যাবে। আপনি কি নিশ্চিত?
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmFreeOpen(false)} disabled={busy}>বাতিল</Button>
          <Button color="error" variant="contained" onClick={handleDowngradeFree} disabled={busy}>
            নিশ্চিত করুন
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default SubscriptionSettingsPage;
