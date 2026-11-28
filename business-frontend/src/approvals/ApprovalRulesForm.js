import React, { useState } from 'react';
import {
  Alert, Box, Button, Checkbox, FormControlLabel, Paper, Stack, TextField, Typography,
} from '@mui/material';
import { kindLabel } from './approvalData';
import { apiMessage } from '../purchasing/purchaseData';

const HINTS = {
  purchase_order: 'কর্মীর করা ক্রয় আদেশ অনুমোদন না হওয়া পর্যন্ত পণ্য গ্রহণ বা পরিশোধ করা যাবে না।',
  stock_adjustment: 'কর্মীর স্টক সমন্বয় অনুমোদন হলে তবেই স্টক বদলাবে। টাকার হিসাব ক্রয়মূল্যে।',
  expense: 'অনুমোদন না হওয়া পর্যন্ত খরচ কোথাও লেখা হয় না: ক্যাশ বই বা হিসাবে আসে না।',
  supplier_payment: 'কর্মীর সরবরাহকারী পেমেন্ট বা অগ্রিম অনুমোদন হলে তবেই লেখা হবে; ততক্ষণ দেনা বদলায় না।',
};

const RuleCard = ({ rule, onSave }) => {
  const [enabled, setEnabled] = useState(Boolean(rule.enabled));
  const [threshold, setThreshold] = useState(String(rule.threshold ?? 0));
  const [manager, setManager] = useState(Boolean(rule.manager_can_approve));
  const [saving, setSaving] = useState(false);
  const title = kindLabel(rule.kind);

  const save = async () => {
    setSaving(true);
    await onSave(rule.kind, { enabled, threshold: Number(threshold || 0), manager_can_approve: manager });
    setSaving(false);
  };

  return (
    <Paper role="group" aria-label={title} sx={{ p: 2 }}>
      <Typography variant="subtitle1" fontWeight={600}>{title}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>{HINTS[rule.kind]}</Typography>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }}>
        <FormControlLabel
          control={<Checkbox checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />}
          label="অনুমোদন লাগবে"
        />
        <TextField
          type="number"
          size="small"
          label="কত টাকা থেকে (৳)"
          value={threshold}
          inputProps={{ min: 0, step: 'any' }}
          onChange={(e) => setThreshold(e.target.value)}
        />
        <FormControlLabel
          control={<Checkbox checked={manager} onChange={(e) => setManager(e.target.checked)} />}
          label="ম্যানেজার অনুমোদন দিতে পারবেন"
        />
        <Button variant="contained" onClick={save} disabled={saving || Number(threshold) < 0}>সংরক্ষণ</Button>
      </Stack>
    </Paper>
  );
};

/** The owner's rules, one card per kind. */
const ApprovalRulesForm = ({ rules, api, onSaved }) => {
  const [message, setMessage] = useState(null);

  const save = async (kind, data) => {
    setMessage(null);
    try {
      await api.saveApprovalRule(kind, data);
      setMessage({ severity: 'success', text: 'নিয়ম সংরক্ষণ হয়েছে' });
      await onSaved();
    } catch (e) {
      setMessage({ severity: 'error', text: apiMessage(e, 'নিয়ম সংরক্ষণ করা যায়নি') });
    }
  };

  return (
    <Box>
      {message && <Alert severity={message.severity} sx={{ mb: 2 }}>{message.text}</Alert>}
      <Stack spacing={2}>
        {rules.map((rule) => (
          <RuleCard
            key={`${rule.kind}-${rule.enabled}-${rule.threshold}-${rule.manager_can_approve}`}
            rule={rule}
            onSave={save}
          />
        ))}
      </Stack>
    </Box>
  );
};

export default ApprovalRulesForm;
