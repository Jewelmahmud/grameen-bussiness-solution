import React, { useEffect, useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField } from '@mui/material';
import { financeApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { PAYMENT_METHODS, buildExpensePayload, monthRange } from './financeData';

/** Record or edit one expense: amount, how it was paid, date, optional category and note. */
const ExpenseDialog = ({ open, expense = null, categories = [], onClose, onSaved, onCategoryCreated, api = financeApi }) => {
  const isEdit = Boolean(expense && expense.id);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('cash');
  const [date, setDate] = useState(monthRange().end);
  const [categoryId, setCategoryId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [expenseAccounts, setExpenseAccounts] = useState([]);
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategory, setNewCategory] = useState('');
  const [created, setCreated] = useState([]);

  useEffect(() => {
    if (!open) return;
    if (expense && expense.id) {
      setAmount(String(expense.amount ?? ''));
      setMethod(expense.method || 'cash');
      setDate(expense.date || monthRange().end);
      setCategoryId(expense.categoryId || '');
      setAccountId('');
      setDescription(expense.description || '');
    } else {
      setAmount(''); setMethod('cash'); setDate(monthRange().end); setCategoryId(''); setAccountId(''); setDescription('');
    }
    setError('');
    setAddingCategory(false); setNewCategory('');
  }, [open, expense]);

  useEffect(() => {
    let alive = true;
    if (!open || isEdit || !api || typeof api.listAccounts !== 'function') {
      setExpenseAccounts([]);
      return undefined;
    }
    api.listAccounts({ type: 'expense', is_active: true })
      .then((rows) => {
        if (!alive) return;
        const list = (Array.isArray(rows) ? rows : []).filter((a) => a.account_type === 'expense' && a.is_active !== false);
        setExpenseAccounts(list);
      })
      .catch(() => { if (alive) setExpenseAccounts([]); });
    return () => { alive = false; };
  }, [open, isEdit, api]);

  // categories made in this dialog show up at once, even before the page reloads its list
  const allCategories = [...categories, ...created.filter((c) => !categories.some((k) => k.category_uuid === c.category_uuid))];

  const addCategory = async () => {
    setSaving(true);
    setError('');
    try {
      const category = await api.createExpenseCategory({ name: newCategory.trim() });
      setCreated((prev) => [...prev, category]);
      setCategoryId(category.category_uuid);
      setAddingCategory(false);
      setNewCategory('');
      if (onCategoryCreated) onCategoryCreated(category);
    } catch (e) {
      setError(apiMessage(e, 'ক্যাটাগরি যোগ করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  const submit = async () => {
    setSaving(true);
    setError('');
    try {
      const payload = buildExpensePayload({ amount, date, method, categoryId, accountId: isEdit ? '' : accountId, description });
      const result = isEdit
        ? await api.updateExpense(expense.id, payload)
        : await api.createExpense(payload);
      onSaved(result);
    } catch (e) {
      setError(apiMessage(e, isEdit ? 'খরচ হালনাগাদ করা যায়নি' : 'খরচ যোগ করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{isEdit ? 'খরচ সম্পাদনা' : 'নতুন খরচ'}</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Stack spacing={2}>
          <TextField type="number" label="পরিমাণ" value={amount} inputProps={{ min: 0 }} onChange={(e) => setAmount(e.target.value)} />
          <TextField select label="পদ্ধতি" value={method} SelectProps={{ native: true }} InputLabelProps={{ shrink: true }}
            onChange={(e) => setMethod(e.target.value)}>
            {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </TextField>
          <TextField type="date" label="তারিখ" value={date} InputLabelProps={{ shrink: true }} onChange={(e) => setDate(e.target.value)} />
          <TextField select label="ক্যাটাগরি" value={categoryId} SelectProps={{ native: true }} InputLabelProps={{ shrink: true }}
            onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">ক্যাটাগরি ছাড়া</option>
            {allCategories.map((c) => <option key={c.category_uuid} value={c.category_uuid}>{c.name}</option>)}
          </TextField>
          {!isEdit && expenseAccounts.length > 0 && (
            <TextField select label="খরচের হিসাব অ্যাকাউন্ট" value={accountId} SelectProps={{ native: true }} InputLabelProps={{ shrink: true }}
              onChange={(e) => setAccountId(e.target.value)}>
              <option value="">ডিফল্ট সাধারণ খরচ (5100)</option>
              {expenseAccounts.map((a) => (
                <option key={a.account_uuid} value={a.account_uuid}>
                  {a.account_code} · {a.account_name_bn || a.account_name}
                </option>
              ))}
            </TextField>
          )}
          {addingCategory ? (
            <Stack direction="row" spacing={1}>
              <TextField size="small" fullWidth label="ক্যাটাগরির নাম" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} />
              <Button variant="outlined" onClick={addCategory} disabled={!newCategory.trim() || saving}>ক্যাটাগরি যোগ করুন</Button>
              <Button onClick={() => { setAddingCategory(false); setNewCategory(''); }}>বাতিল</Button>
            </Stack>
          ) : (
            <Button size="small" sx={{ alignSelf: 'flex-start' }} onClick={() => setAddingCategory(true)}>নতুন ক্যাটাগরি</Button>
          )}
          <TextField label="বিবরণ" value={description} onChange={(e) => setDescription(e.target.value)} />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>বাতিল</Button>
        <Button variant="contained" onClick={submit} disabled={!(Number(amount) > 0) || saving}>
          {isEdit ? 'সংরক্ষণ করুন' : 'খরচ যোগ করুন'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default ExpenseDialog;
