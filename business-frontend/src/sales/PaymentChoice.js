import React from 'react';
import { Stack, TextField } from '@mui/material';

/** How a sale made from a document is paid. "বাকি" needs the document's customer; the server checks it. */
export const SALE_METHODS = [
  ['cash', 'নগদ'], ['mobile_banking', 'মোবাইল ব্যাংকিং'], ['card', 'কার্ড'], ['bank_transfer', 'ব্যাংক ট্রান্সফার'],
  ['halkhata', 'বাকি (হালখাতা)'],
];

export const EMPTY_PAYMENT = { method: 'cash', dueDate: '' };

export const paymentFields = ({ method, dueDate }) => ({
  payment_method: method,
  ...(method === 'halkhata' && dueDate ? { due_date: dueDate } : {}),
});

const PaymentChoice = ({ value, onChange }) => (
  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
    <TextField select fullWidth label="পেমেন্ট পদ্ধতি" value={value.method} SelectProps={{ native: true }}
      onChange={(e) => onChange({ ...value, method: e.target.value })}>
      {SALE_METHODS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </TextField>
    {value.method === 'halkhata' && (
      <TextField type="date" fullWidth label="পরিশোধের তারিখ" InputLabelProps={{ shrink: true }} value={value.dueDate}
        helperText="ফাঁকা রাখলে ক্রেতার মেয়াদ অনুযায়ী" onChange={(e) => onChange({ ...value, dueDate: e.target.value })} />
    )}
  </Stack>
);

export default PaymentChoice;
