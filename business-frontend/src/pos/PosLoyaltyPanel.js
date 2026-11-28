import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Chip, FormControl, InputLabel, MenuItem, Select, Stack, TextField, Typography,
} from '@mui/material';
import { Stars as StarsIcon } from '@mui/icons-material';
import { customerApi, promotionsApi } from '../services/ErpApiService';

const bnNum = (n) => Number(n || 0).toLocaleString('bn-BD');
const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

function extractCustomers(raw) {
  if (Array.isArray(raw)) return raw;
  if (raw && Array.isArray(raw.items)) return raw.items;
  if (raw && Array.isArray(raw.customers)) return raw.customers;
  return [];
}

/**
 * Loyalty points selector + redeem preview inside the POS Payment Dialog.
 * Renders only when loyalty is enabled for the active business.
 */
const PosLoyaltyPanel = ({
  orderSubtotal = 0,
  baseDiscount = 0,
  externalCustomer = null,
  promoApi = promotionsApi,
  custApi = customerApi,
  onChange,
}) => {
  const [settings, setSettings] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [availablePoints, setAvailablePoints] = useState(0);
  const [redeemInput, setRedeemInput] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [cfg, rawCust] = await Promise.all([
          promoApi.getLoyaltySettings(),
          custApi.listCustomers({ limit: 100 }),
        ]);
        if (!active) return;
        setSettings(cfg || null);
        setCustomers(extractCustomers(rawCust));
      } catch {
        if (active) setSettings(null);
      }
    })();
    return () => { active = false; };
  }, [promoApi, custApi]);

  const activeCustomerId = externalCustomer?.id || selectedId;
  const activeCustomer = useMemo(() => {
    if (externalCustomer?.id) return externalCustomer;
    const found = customers.find((c) => (c.user_uuid || c.id) === selectedId);
    if (!found) return null;
    return {
      id: found.user_uuid || found.id,
      name: found.name || [found.first_name, found.last_name].filter(Boolean).join(' ') || found.phone || '',
      phone: found.phone || '',
    };
  }, [externalCustomer, customers, selectedId]);

  useEffect(() => {
    let active = true;
    if (!settings?.is_enabled || !activeCustomerId) {
      setAvailablePoints(0);
      setRedeemInput('');
      return () => { active = false; };
    }
    (async () => {
      try {
        const res = await promoApi.getCustomerLoyalty(activeCustomerId);
        if (active) setAvailablePoints(Number(res?.loyalty_points || 0));
      } catch {
        if (active) setAvailablePoints(0);
      }
    })();
    return () => { active = false; };
  }, [settings, activeCustomerId, promoApi]);

  const evaluation = useMemo(() => {
    if (!settings?.is_enabled || !activeCustomerId) {
      return { redeemPoints: 0, redeemDiscount: 0, earnedPoints: 0, error: '' };
    }
    const perAmt = Number(settings.points_per_amount || 0);
    const ptVal = Number(settings.point_value_bdt || 1);
    const minPts = Number(settings.min_redeem_points || 0);
    const maxPct = Number(settings.max_redeem_pct || 100);

    let redeemPoints = 0;
    let redeemDiscount = 0;
    let error = '';

    if (redeemInput !== '' && redeemInput !== null) {
      const pts = Number(redeemInput);
      if (!Number.isInteger(pts) || pts < 0) {
        error = 'সঠিক পূর্ণসংখ্যা পয়েন্ট দিন';
      } else if (pts > 0) {
        if (pts < minPts) {
          error = `সর্বনিম্ন ${bnNum(minPts)} পয়েন্ট রিডিম করা যাবে`;
        } else if (pts > availablePoints) {
          error = 'গ্রাহকের পর্যাপ্ত লয়ালটি পয়েন্ট নেই';
        } else {
          const disc = round2(pts * ptVal);
          const cap = round2((Number(orderSubtotal || 0) * maxPct) / 100);
          if (disc > cap) {
            error = `এই বিলের সর্বোচ্চ ${bnNum(maxPct)}% (৳${bnNum(cap)}) পর্যন্ত রিডিম করা যাবে`;
          } else {
            redeemPoints = pts;
            redeemDiscount = disc;
          }
        }
      }
    }

    const netAfterAll = Math.max(0, Number(orderSubtotal || 0) - Number(baseDiscount || 0) - redeemDiscount);
    const earnedPoints = perAmt > 0 ? Math.floor(netAfterAll / perAmt) : 0;
    return { redeemPoints, redeemDiscount, earnedPoints, error };
  }, [settings, activeCustomerId, redeemInput, availablePoints, orderSubtotal, baseDiscount]);

  useEffect(() => {
    if (!onChange) return;
    onChange({
      customerId: activeCustomerId || null,
      customer: activeCustomer,
      redeemPoints: evaluation.redeemPoints,
      redeemDiscount: evaluation.redeemDiscount,
      earnedPoints: evaluation.earnedPoints,
      error: evaluation.error,
    });
  }, [
    onChange,
    activeCustomerId,
    activeCustomer,
    evaluation.redeemPoints,
    evaluation.redeemDiscount,
    evaluation.earnedPoints,
    evaluation.error,
  ]);

  if (!settings || !settings.is_enabled) return null;

  return (
    <Box sx={{ mb: 2, p: 1.5, border: '1px solid', borderColor: 'divider', borderRadius: 1.5, bgcolor: 'grey.50' }}>
      <Stack direction="row" alignItems="center" spacing={0.75} sx={{ mb: 1 }}>
        <StarsIcon fontSize="small" color="warning" />
        <Typography variant="subtitle2" fontWeight={700}>লয়ালটি পয়েন্ট (অর্জন ও রিডিম)</Typography>
      </Stack>

      {!externalCustomer?.id && (
        <FormControl size="small" fullWidth sx={{ mb: 1.5 }}>
          <InputLabel id="pos-loyalty-customer-label">লয়ালটি গ্রাহক (ঐচ্ছিক)</InputLabel>
          <Select
            labelId="pos-loyalty-customer-label"
            label="লয়ালটি গ্রাহক (ঐচ্ছিক)"
            value={selectedId}
            onChange={(e) => { setSelectedId(e.target.value); setRedeemInput(''); }}
          >
            <MenuItem value="">কোনো গ্রাহক নয়</MenuItem>
            {customers.map((c) => {
              const id = c.user_uuid || c.id;
              const label = c.name || [c.first_name, c.last_name].filter(Boolean).join(' ') || c.phone || id;
              return (
                <MenuItem key={id} value={id}>
                  {label}{c.phone ? ` (${c.phone})` : ''}
                </MenuItem>
              );
            })}
          </Select>
        </FormControl>
      )}

      {activeCustomerId && (
        <Stack spacing={1}>
          <Stack direction="row" spacing={1} flexWrap="wrap">
            <Chip size="small" color="primary" variant="outlined" label={`উপলব্ধ পয়েন্ট: ${bnNum(availablePoints)}`} />
            <Chip size="small" color="success" variant="outlined" label={`অর্জিত হবে: +${bnNum(evaluation.earnedPoints)}`} />
          </Stack>

          <Stack direction="row" spacing={1} alignItems="center">
            <TextField
              size="small"
              type="number"
              label="রিডিম পয়েন্ট"
              value={redeemInput}
              onChange={(e) => setRedeemInput(e.target.value)}
              inputProps={{ min: 0, max: availablePoints, step: 1 }}
              disabled={availablePoints <= 0}
              fullWidth
            />
            {evaluation.redeemDiscount > 0 && (
              <Chip
                color="success"
                label={`ছাড়: ৳${bnNum(evaluation.redeemDiscount)}`}
                sx={{ fontWeight: 700 }}
              />
            )}
          </Stack>

          {evaluation.error && <Alert severity="warning">{evaluation.error}</Alert>}
        </Stack>
      )}
    </Box>
  );
};

export default PosLoyaltyPanel;
