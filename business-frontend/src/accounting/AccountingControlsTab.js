import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  MenuItem,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import { financeApi } from '../services/ErpApiService';
import { money } from './accountingData';

const todayStr = () => new Date().toISOString().slice(0, 10);

const CHEQUE_STATUS_LABELS = {
  pending: 'অপেক্ষমাণ',
  deposited: 'জমা দেওয়া',
  cleared: 'ক্লিয়ার হয়েছে',
  bounced: 'বাউন্স হয়েছে',
  cancelled: 'বাতিল',
};

const CHEQUE_STATUS_COLORS = {
  pending: 'warning',
  deposited: 'info',
  cleared: 'success',
  bounced: 'error',
  cancelled: 'default',
};

const AccountingControlsTab = ({ api = financeApi }) => {
  const [section, setSection] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Fiscal periods
  const [periods, setPeriods] = useState([]);
  const [periodDlg, setPeriodDlg] = useState(false);
  const [periodForm, setPeriodForm] = useState({
    name: '', period_type: 'month', start_date: todayStr().slice(0, 8) + '01', end_date: todayStr(),
  });

  // Bank accounts & reconciliation
  const [banks, setBanks] = useState([]);
  const [bankDlg, setBankDlg] = useState(false);
  const [bankForm, setBankForm] = useState({ bank_name: '', branch_name: '', account_number: '', account_type: 'current' });
  const [selectedBank, setSelectedBank] = useState('');
  const [bankBook, setBankBook] = useState(null);
  const [clearedIds, setClearedIds] = useState([]);
  const [stmtBalance, setStmtBalance] = useState('');

  // Cheques
  const [cheques, setCheques] = useState([]);
  const [chequeDlg, setChequeDlg] = useState(false);
  const [chequeForm, setChequeForm] = useState({
    cheque_number: '', direction: 'received', bank_name: '', party_name: '',
    issue_date: todayStr(), maturity_date: todayStr(), amount: '',
  });

  // Petty cash
  const [pettyCash, setPettyCash] = useState({ balance: 0, vouchers: [] });
  const [pettyDlg, setPettyDlg] = useState(false);
  const [pettyForm, setPettyForm] = useState({
    voucher_type: 'disburse', amount: '', payee: '', purpose: '', voucher_date: todayStr(),
  });

  const loadAll = useCallback(async () => {
    setError('');
    try {
      const [pRes, bRes, cRes, pcRes] = await Promise.all([
        api.listFiscalPeriods(),
        api.listBankAccounts(),
        api.listCheques(),
        api.listPettyCash(),
      ]);
      setPeriods(Array.isArray(pRes) ? pRes : []);
      const bList = Array.isArray(bRes) ? bRes : [];
      setBanks(bList);
      if (!selectedBank && bList[0]) setSelectedBank(bList[0].bank_account_uuid);
      setCheques(Array.isArray(cRes) ? cRes : []);
      setPettyCash(pcRes && typeof pcRes === 'object' ? { balance: Number(pcRes.balance || 0), vouchers: pcRes.vouchers || [] } : { balance: 0, vouchers: [] });
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'তথ্য লোড করতে ব্যর্থ হয়েছে');
    }
  }, [api, selectedBank]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const loadBankBook = useCallback(async (bankUuid) => {
    if (!bankUuid) return;
    try {
      const data = await api.getBankBook(bankUuid);
      setBankBook(data);
      setClearedIds((data?.entries || []).filter((e) => e.is_cleared).map((e) => e.ledger_uuid));
      setStmtBalance(String(data?.closingBalance ?? 0));
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'ব্যাংক বুক লোড ব্যর্থ');
    }
  }, [api]);

  useEffect(() => {
    if (section === 1 && selectedBank) loadBankBook(selectedBank);
  }, [section, selectedBank, loadBankBook]);

  const handleCreatePeriod = async () => {
    setError('');
    try {
      await api.createFiscalPeriod(periodForm);
      setPeriodDlg(false);
      setNotice('নতুন অর্থবছর/মেয়াদ তৈরি হয়েছে');
      await loadAll();
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'মেয়াদ তৈরি ব্যর্থ');
    }
  };

  const handleClosePeriod = async (periodUuid) => {
    setError('');
    try {
      await api.closeFiscalPeriod(periodUuid, { post_closing_entry: true });
      setNotice('মেয়াদ সফলভাবে বন্ধ (Close) করা হয়েছে');
      await loadAll();
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'মেয়াদ বন্ধ ব্যর্থ');
    }
  };

  const handleCreateBank = async () => {
    setError('');
    try {
      await api.createBankAccount(bankForm);
      setBankDlg(false);
      setBankForm({ bank_name: '', branch_name: '', account_number: '', account_type: 'current' });
      setNotice('ব্যাংক অ্যাকাউন্ট যোগ করা হয়েছে');
      await loadAll();
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'ব্যাংক অ্যাকাউন্ট যোগ ব্যর্থ');
    }
  };

  const handleReconcile = async () => {
    if (!selectedBank) return;
    setError('');
    try {
      await api.reconcileBankAccount(selectedBank, {
        statement_date: todayStr(),
        statement_balance: Number(stmtBalance || 0),
        cleared_ledger_uuids: clearedIds,
      });
      setNotice('ব্যাংক রিকনসিলিয়েশন সংরক্ষিত হয়েছে');
      await loadBankBook(selectedBank);
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'রিকনসিলিয়েশন ব্যর্থ');
    }
  };

  const handleCreateCheque = async () => {
    setError('');
    try {
      await api.createCheque({ ...chequeForm, amount: Number(chequeForm.amount) });
      setChequeDlg(false);
      setNotice('চেক লিপিবদ্ধ হয়েছে');
      await loadAll();
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'চেক সংরক্ষণ ব্যর্থ');
    }
  };

  const handleChequeStatus = async (chequeUuid, status) => {
    setError('');
    try {
      await api.updateChequeStatus(chequeUuid, { status });
      setNotice(`চেকের স্ট্যাটাস "${CHEQUE_STATUS_LABELS[status] || status}" করা হয়েছে`);
      await loadAll();
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'স্ট্যাটাস আপডেট ব্যর্থ');
    }
  };

  const handleCreatePetty = async () => {
    setError('');
    try {
      await api.createPettyCashVoucher({ ...pettyForm, amount: Number(pettyForm.amount) });
      setPettyDlg(false);
      setPettyForm({ voucher_type: 'disburse', amount: '', payee: '', purpose: '', voucher_date: todayStr() });
      setNotice('পেটি ক্যাশ ভাউচার সংরক্ষিত হয়েছে');
      await loadAll();
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'ভাউচার তৈরি ব্যর্থ');
    }
  };

  const toggleCleared = (id) => {
    setClearedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <Box>
      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}

      <Tabs value={section} onChange={(_, v) => setSection(v)} variant="scrollable" scrollButtons="auto" sx={{ mb: 2 }}>
        <Tab label="মেয়াদ সমাপনী (Period Close)" />
        <Tab label="ব্যাংক বুক ও রিকনসিলিয়েশন" />
        <Tab label="চেক ও PDC রেজিস্টার" />
        <Tab label="পেটি ক্যাশ (Petty Cash)" />
      </Tabs>

      {section === 0 && (
        <Card variant="outlined">
          <CardContent>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
              <Typography variant="h6">অর্থবছর ও মেয়াদ সমাপনী</Typography>
              <Button variant="contained" onClick={() => setPeriodDlg(true)}>নতুন মেয়াদ</Button>
            </Stack>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>নাম</TableCell>
                  <TableCell>ধরন</TableCell>
                  <TableCell>শুরু</TableCell>
                  <TableCell>শেষ</TableCell>
                  <TableCell>স্ট্যাটাস</TableCell>
                  <TableCell align="right">নিট আয়</TableCell>
                  <TableCell align="right">অ্যাকশন</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {periods.length === 0 ? (
                  <TableRow><TableCell colSpan={7} align="center">কোনো অর্থবছর/মেয়াদ নেই</TableCell></TableRow>
                ) : periods.map((p) => (
                  <TableRow key={p.period_uuid}>
                    <TableCell>{p.name}</TableCell>
                    <TableCell>{p.period_type}</TableCell>
                    <TableCell>{p.start_date}</TableCell>
                    <TableCell>{p.end_date}</TableCell>
                    <TableCell>
                      <Chip size="small" label={p.status === 'closed' ? 'বন্ধ (Closed)' : 'খোলা'} color={p.status === 'closed' ? 'default' : 'success'} />
                    </TableCell>
                    <TableCell align="right">{money(p.net_income)}</TableCell>
                    <TableCell align="right">
                      {p.status === 'open' && (
                        <Button size="small" variant="outlined" color="warning" onClick={() => handleClosePeriod(p.period_uuid)}>
                          মেয়াদ বন্ধ করুন
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {section === 1 && (
        <Card variant="outlined">
          <CardContent>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }} flexWrap="wrap" gap={1}>
              <Typography variant="h6">ব্যাংক অ্যাকাউন্ট ও রিকনসিলিয়েশন</Typography>
              <Stack direction="row" spacing={1}>
                <TextField
                  select
                  size="small"
                  label="ব্যাংক বেছে নিন"
                  value={selectedBank}
                  onChange={(e) => setSelectedBank(e.target.value)}
                  sx={{ minWidth: 220 }}
                >
                  {banks.map((b) => (
                    <MenuItem key={b.bank_account_uuid} value={b.bank_account_uuid}>
                      {b.bank_name} — {b.account_number}
                    </MenuItem>
                  ))}
                </TextField>
                <Button variant="contained" onClick={() => setBankDlg(true)}>নতুন ব্যাংক</Button>
              </Stack>
            </Stack>

            {bankBook && (
              <>
                <Grid container spacing={2} sx={{ mb: 2 }}>
                  <Grid item xs={12} sm={4}>
                    <Alert severity="info">বইয়ের ব্যালেন্স: <strong>{money(bankBook.closingBalance)}</strong></Alert>
                  </Grid>
                  <Grid item xs={12} sm={4}>
                    <TextField
                      fullWidth
                      size="small"
                      type="number"
                      label="ব্যাংক স্টেটমেন্ট ব্যালেন্স"
                      value={stmtBalance}
                      onChange={(e) => setStmtBalance(e.target.value)}
                    />
                  </Grid>
                  <Grid item xs={12} sm={4}>
                    <Button fullWidth variant="contained" color="success" onClick={handleReconcile}>
                      রিকনসাইল সংরক্ষণ করুন
                    </Button>
                  </Grid>
                </Grid>

                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell padding="checkbox">ক্লিয়ার</TableCell>
                      <TableCell>তারিখ</TableCell>
                      <TableCell>এন্ট্রি</TableCell>
                      <TableCell>বিবরণ</TableCell>
                      <TableCell align="right">জমা (Dr)</TableCell>
                      <TableCell align="right">উত্তোলন (Cr)</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {(bankBook.entries || []).length === 0 ? (
                      <TableRow><TableCell colSpan={6} align="center">কোনো ব্যাংক লেনদেন নেই</TableCell></TableRow>
                    ) : bankBook.entries.map((e) => (
                      <TableRow key={e.ledger_uuid}>
                        <TableCell padding="checkbox">
                          <Checkbox checked={clearedIds.includes(e.ledger_uuid)} onChange={() => toggleCleared(e.ledger_uuid)} />
                        </TableCell>
                        <TableCell>{e.transaction_date}</TableCell>
                        <TableCell>{e.entry_number || '—'}</TableCell>
                        <TableCell>{e.description || '—'}</TableCell>
                        <TableCell align="right">{money(e.debit_amount)}</TableCell>
                        <TableCell align="right">{money(e.credit_amount)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {section === 2 && (
        <Card variant="outlined">
          <CardContent>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
              <Typography variant="h6">চেক ও পোস্ট-ডেটেড চেক (PDC)</Typography>
              <Button variant="contained" onClick={() => setChequeDlg(true)}>নতুন চেক</Button>
            </Stack>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>চেক নম্বর</TableCell>
                  <TableCell>ধরন</TableCell>
                  <TableCell>পার্টি ও ব্যাংক</TableCell>
                  <TableCell>ম্যাচিউরিটি তারিখ</TableCell>
                  <TableCell align="right">পরিমাণ</TableCell>
                  <TableCell>স্ট্যাটাস</TableCell>
                  <TableCell align="right">অ্যাকশন</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {cheques.length === 0 ? (
                  <TableRow><TableCell colSpan={7} align="center">কোনো চেক নেই</TableCell></TableRow>
                ) : cheques.map((c) => (
                  <TableRow key={c.cheque_uuid}>
                    <TableCell>{c.cheque_number}</TableCell>
                    <TableCell>{c.direction === 'received' ? 'প্রাপ্ত' : 'প্রদত্ত'}</TableCell>
                    <TableCell>{c.party_name} ({c.bank_name})</TableCell>
                    <TableCell>{c.maturity_date}</TableCell>
                    <TableCell align="right">{money(c.amount)}</TableCell>
                    <TableCell>
                      <Chip size="small" label={CHEQUE_STATUS_LABELS[c.status] || c.status} color={CHEQUE_STATUS_COLORS[c.status] || 'default'} />
                    </TableCell>
                    <TableCell align="right">
                      {(c.status === 'pending' || c.status === 'deposited') && (
                        <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                          <Button size="small" variant="outlined" color="success" onClick={() => handleChequeStatus(c.cheque_uuid, 'cleared')}>
                            ক্লিয়ার
                          </Button>
                          <Button size="small" variant="outlined" color="error" onClick={() => handleChequeStatus(c.cheque_uuid, 'bounced')}>
                            বাউন্স
                          </Button>
                        </Stack>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {section === 3 && (
        <Card variant="outlined">
          <CardContent>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
              <Box>
                <Typography variant="h6">পেটি ক্যাশ রেজিস্টার</Typography>
                <Typography variant="body2" color="text.secondary">বর্তমান স্থিতি: <strong>{money(pettyCash.balance)}</strong></Typography>
              </Box>
              <Button variant="contained" onClick={() => setPettyDlg(true)}>নতুন ভাউচার</Button>
            </Stack>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>ভাউচার নং</TableCell>
                  <TableCell>তারিখ</TableCell>
                  <TableCell>ধরন</TableCell>
                  <TableCell>প্রাপক ও উদ্দেশ্য</TableCell>
                  <TableCell align="right">পরিমাণ</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {pettyCash.vouchers.length === 0 ? (
                  <TableRow><TableCell colSpan={5} align="center">কোনো পেটি ক্যাশ ভাউচার নেই</TableCell></TableRow>
                ) : pettyCash.vouchers.map((v) => (
                  <TableRow key={v.voucher_uuid || v.voucher_number}>
                    <TableCell>{v.voucher_number}</TableCell>
                    <TableCell>{v.voucher_date}</TableCell>
                    <TableCell>
                      <Chip size="small" label={v.voucher_type === 'replenish' ? 'জমা' : 'খরচ'} color={v.voucher_type === 'replenish' ? 'success' : 'warning'} />
                    </TableCell>
                    <TableCell>{v.payee ? `${v.payee} — ` : ''}{v.purpose}</TableCell>
                    <TableCell align="right">{money(v.amount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Dialog: New Fiscal Period */}
      <Dialog open={periodDlg} onClose={() => setPeriodDlg(false)} maxWidth="xs" fullWidth>
        <DialogTitle>নতুন অর্থবছর / মেয়াদ</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="নাম" value={periodForm.name} onChange={(e) => setPeriodForm({ ...periodForm, name: e.target.value })} />
            <TextField select label="ধরন" value={periodForm.period_type} onChange={(e) => setPeriodForm({ ...periodForm, period_type: e.target.value })}>
              <MenuItem value="month">মাসিক (Month)</MenuItem>
              <MenuItem value="quarter">ত্রৈমাসিক (Quarter)</MenuItem>
              <MenuItem value="year">বার্ষিক (Year)</MenuItem>
            </TextField>
            <TextField type="date" label="শুরু" InputLabelProps={{ shrink: true }} value={periodForm.start_date} onChange={(e) => setPeriodForm({ ...periodForm, start_date: e.target.value })} />
            <TextField type="date" label="শেষ" InputLabelProps={{ shrink: true }} value={periodForm.end_date} onChange={(e) => setPeriodForm({ ...periodForm, end_date: e.target.value })} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPeriodDlg(false)}>বাতিল</Button>
          <Button variant="contained" onClick={handleCreatePeriod}>তৈরি করুন</Button>
        </DialogActions>
      </Dialog>

      {/* Dialog: New Bank Account */}
      <Dialog open={bankDlg} onClose={() => setBankDlg(false)} maxWidth="xs" fullWidth>
        <DialogTitle>নতুন ব্যাংক অ্যাকাউন্ট</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="ব্যাংকের নাম" value={bankForm.bank_name} onChange={(e) => setBankForm({ ...bankForm, bank_name: e.target.value })} />
            <TextField label="শাখা" value={bankForm.branch_name} onChange={(e) => setBankForm({ ...bankForm, branch_name: e.target.value })} />
            <TextField label="অ্যাকাউন্ট নম্বর" value={bankForm.account_number} onChange={(e) => setBankForm({ ...bankForm, account_number: e.target.value })} />
            <TextField select label="ধরন" value={bankForm.account_type} onChange={(e) => setBankForm({ ...bankForm, account_type: e.target.value })}>
              <MenuItem value="current">চলতি (Current)</MenuItem>
              <MenuItem value="savings">সঞ্চয়ী (Savings)</MenuItem>
              <MenuItem value="mobile_wallet">মোবাইল ওয়ালেট</MenuItem>
            </TextField>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setBankDlg(false)}>বাতিল</Button>
          <Button variant="contained" onClick={handleCreateBank}>সংরক্ষণ</Button>
        </DialogActions>
      </Dialog>

      {/* Dialog: New Cheque */}
      <Dialog open={chequeDlg} onClose={() => setChequeDlg(false)} maxWidth="xs" fullWidth>
        <DialogTitle>নতুন চেক / PDC</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="চেক নম্বর" value={chequeForm.cheque_number} onChange={(e) => setChequeForm({ ...chequeForm, cheque_number: e.target.value })} />
            <TextField select label="ধরন" value={chequeForm.direction} onChange={(e) => setChequeForm({ ...chequeForm, direction: e.target.value })}>
              <MenuItem value="received">প্রাপ্ত চেক (Received)</MenuItem>
              <MenuItem value="issued">প্রদত্ত চেক (Issued)</MenuItem>
            </TextField>
            <TextField label="ব্যাংকের নাম" value={chequeForm.bank_name} onChange={(e) => setChequeForm({ ...chequeForm, bank_name: e.target.value })} />
            <TextField label="পার্টির নাম" value={chequeForm.party_name} onChange={(e) => setChequeForm({ ...chequeForm, party_name: e.target.value })} />
            <TextField type="number" label="পরিমাণ (৳)" value={chequeForm.amount} onChange={(e) => setChequeForm({ ...chequeForm, amount: e.target.value })} />
            <TextField type="date" label="ম্যাচিউরিটি তারিখ" InputLabelProps={{ shrink: true }} value={chequeForm.maturity_date} onChange={(e) => setChequeForm({ ...chequeForm, maturity_date: e.target.value })} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setChequeDlg(false)}>বাতিল</Button>
          <Button variant="contained" onClick={handleCreateCheque}>সংরক্ষণ</Button>
        </DialogActions>
      </Dialog>

      {/* Dialog: New Petty Cash Voucher */}
      <Dialog open={pettyDlg} onClose={() => setPettyDlg(false)} maxWidth="xs" fullWidth>
        <DialogTitle>নতুন পেটি ক্যাশ ভাউচার</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField select label="ধরন" value={pettyForm.voucher_type} onChange={(e) => setPettyForm({ ...pettyForm, voucher_type: e.target.value })}>
              <MenuItem value="disburse">খরচ (Disburse)</MenuItem>
              <MenuItem value="replenish">জমা (Replenish)</MenuItem>
            </TextField>
            <TextField type="number" label="পরিমাণ (৳)" value={pettyForm.amount} onChange={(e) => setPettyForm({ ...pettyForm, amount: e.target.value })} />
            <TextField label="প্রাপক (ঐচ্ছিক)" value={pettyForm.payee} onChange={(e) => setPettyForm({ ...pettyForm, payee: e.target.value })} />
            <TextField label="উদ্দেশ্য" value={pettyForm.purpose} onChange={(e) => setPettyForm({ ...pettyForm, purpose: e.target.value })} />
            <TextField type="date" label="তারিখ" InputLabelProps={{ shrink: true }} value={pettyForm.voucher_date} onChange={(e) => setPettyForm({ ...pettyForm, voucher_date: e.target.value })} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPettyDlg(false)}>বাতিল</Button>
          <Button variant="contained" onClick={handleCreatePetty}>সংরক্ষণ</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default AccountingControlsTab;
