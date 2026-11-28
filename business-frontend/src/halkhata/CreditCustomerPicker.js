import React, { useState } from 'react';
import {
  Alert, Box, Button, Stack, TextField, Typography,
} from '@mui/material';
import { customerApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { isBdPhone, money, phoneDigits, pickedCustomer } from './halkhataData';
import { defaultDueDate } from './paymentTerms';

/**
 * POS: who is buying on credit. Find the customer by phone, or add a new one (name + phone).
 * Shows their current due and limit; the server still decides whether the sale may go on credit.
 * The due date shown comes from the customer's term; only a date the cashier edits is sent
 * (`value.dueDate`), so the server dates an untouched sale by the day it is really saved.
 */
const CreditCustomerPicker = ({ value, onChange, api = customerApi }) => {
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const choose = async (row) => {
    let due;
    try {
      const full = await api.getCustomer(row.user_uuid);
      due = full && full.due;
    } catch (e) {
      due = undefined;
    }
    onChange(pickedCustomer(row, due));
  };

  const find = async () => {
    setBusy(true);
    setError('');
    setNotFound(false);
    try {
      const rows = await api.listCustomers({ phone: phoneDigits(phone) });
      const list = Array.isArray(rows) ? rows : [];
      if (list.length) await choose(list[0]);
      else setNotFound(true);
    } catch (e) {
      setError(apiMessage(e, 'গ্রাহক খোঁজা যায়নি'));
    } finally {
      setBusy(false);
    }
  };

  const add = async () => {
    setBusy(true);
    setError('');
    try {
      const row = await api.createCustomer({ name: name.trim(), phone: phoneDigits(phone) });
      onChange(pickedCustomer(row, 0));
      setNotFound(false);
      setName('');
    } catch (e) {
      setError(apiMessage(e, 'গ্রাহক যোগ করা যায়নি'));
    } finally {
      setBusy(false);
    }
  };

  if (value) {
    const hasTerm = value.termDays !== null && value.termDays !== undefined;
    return (
      <Box sx={{ mb: 2 }}>
        <Alert severity="info" sx={{ mb: 1.5 }} action={<Button color="inherit" size="small" onClick={() => onChange(null)}>বদলান</Button>}>
          <Box data-testid="picked-customer">
            <Typography variant="body2"><strong>{value.name}</strong> · {value.phone}</Typography>
            <Typography variant="body2">
              বর্তমান বাকি {money(value.due)} · {value.creditLimit > 0 ? `সীমা ${money(value.creditLimit)}` : 'সীমা নেই'}
            </Typography>
          </Box>
        </Alert>
        <TextField type="date" size="small" fullWidth label="বাকি পরিশোধের তারিখ" InputLabelProps={{ shrink: true }}
          value={value.dueDate ?? defaultDueDate(value.termDays)}
          onChange={(e) => onChange({ ...value, dueDate: e.target.value })}
          helperText={hasTerm ? `ফাঁকা রাখলে গ্রাহকের মেয়াদ (${Number(value.termDays).toLocaleString('bn-BD')} দিন) অনুযায়ী` : 'ফাঁকা রাখলে কোনো তারিখ থাকবে না'} />
      </Box>
    );
  }

  return (
    <Box sx={{ mb: 2 }}>
      {error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
      <Stack direction="row" spacing={1}>
        <TextField size="small" fullWidth label="গ্রাহকের ফোন" value={phone} inputProps={{ inputMode: 'tel' }}
          onChange={(e) => { setPhone(e.target.value); setNotFound(false); }}
          onKeyDown={(e) => { if (e.key === 'Enter' && isBdPhone(phone)) find(); }} />
        <Button variant="outlined" onClick={find} disabled={!isBdPhone(phone) || busy}>খুঁজুন</Button>
      </Stack>
      {notFound && (
        <Box sx={{ mt: 1 }}>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>এই ফোনে কোনো গ্রাহক নেই। নতুন গ্রাহক যোগ করুন:</Typography>
          <Stack direction="row" spacing={1}>
            <TextField size="small" fullWidth label="নতুন গ্রাহকের নাম" value={name} onChange={(e) => setName(e.target.value)} />
            <Button variant="contained" onClick={add} disabled={!name.trim() || busy}>গ্রাহক যোগ করুন</Button>
          </Stack>
        </Box>
      )}
    </Box>
  );
};

export default CreditCustomerPicker;
