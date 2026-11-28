import React, { useEffect, useState } from 'react';
import { Alert, Box, Button, Typography } from '@mui/material';
import { purchasingApi } from '../services/ErpApiService';
import { money } from '../finance/financeData';
import { apiMessage } from './purchaseData';

/**
 * Inside a purchase order: use the supplier's advance to pay it. Shows nothing when the order
 * owes nothing or the supplier has no advance. `order` is `{ id, supplierId, payable }`.
 */
const ApplyAdvancePanel = ({ order, onApplied, api = purchasingApi }) => {
  const [balance, setBalance] = useState(0);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const owed = Number(order?.payable) || 0;
  const supplierId = order?.supplierId;

  useEffect(() => {
    setBalance(0);
    setError('');
    if (!supplierId || owed <= 0) return undefined;
    let alive = true;
    api.getSupplierAdvances(supplierId)
      .then((data) => { if (alive) setBalance(Number(data && data.advance_balance) || 0); })
      .catch(() => { if (alive) setBalance(0); });
    return () => { alive = false; };
  }, [api, supplierId, owed, order?.id]);

  if (owed <= 0 || balance <= 0) return null;
  const amount = Math.min(owed, balance);

  const apply = async () => {
    setSaving(true);
    setError('');
    try {
      onApplied(await api.applyAdvance(order.id, { amount }));
    } catch (e) {
      setError(apiMessage(e, 'অগ্রিম সমন্বয় করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box sx={{ mt: 2 }}>
      <Typography variant="body2" sx={{ mb: 1 }}>এই সরবরাহকারীর অগ্রিম বাকি আছে {money(balance)}</Typography>
      {error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
      <Button size="small" variant="outlined" onClick={apply} disabled={saving}>অগ্রিম থেকে সমন্বয় ({money(amount)})</Button>
    </Box>
  );
};

export default ApplyAdvancePanel;
