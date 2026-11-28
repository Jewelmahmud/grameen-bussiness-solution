import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Chip, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography,
} from '@mui/material';
import { Add as AddIcon, SwapHoriz as TransferIcon } from '@mui/icons-material';
import { financeApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { canHaveOpening, groupAccounts, money, normalizeAccount } from './accountingData';
import { AccountDialog, OpeningBalanceDialog } from './AccountDialogs';
import AccountTransferDialog from './AccountTransferDialog';

/** Chart of accounts: grouped by type, with opening and current balance. */
const AccountsTab = ({ api = financeApi, onOpenStatement }) => {
  const [accounts, setAccounts] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [seeding, setSeeding] = useState(false);
  const [adding, setAdding] = useState(false);
  const [transferring, setTransferring] = useState(false);
  const [opening, setOpening] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const [rows, trfRows] = await Promise.all([
        api.listAccounts(),
        typeof api.listTransfers === 'function' ? api.listTransfers({ limit: 10 }).catch(() => []) : Promise.resolve([]),
      ]);
      setAccounts((Array.isArray(rows) ? rows : []).map(normalizeAccount));
      setTransfers(Array.isArray(trfRows) ? trfRows : []);
    } catch (e) {
      setError(apiMessage(e, 'অ্যাকাউন্ট লোড করা যায়নি'));
    } finally {
      setLoaded(true);
    }
  }, [api]);

  useEffect(() => { load(); }, [load]);

  const seed = async () => {
    setSeeding(true);
    setError('');
    try {
      await api.seedDefaultAccounts();
      await load();
    } catch (e) {
      setError(apiMessage(e, 'ডিফল্ট অ্যাকাউন্ট তৈরি করা যায়নি'));
    } finally {
      setSeeding(false);
    }
  };

  const groups = groupAccounts(accounts);

  return (
    <Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1} sx={{ mb: 2 }}>
        <Typography variant="body2" color="text.secondary">
          প্রতিটি বিক্রয়, ক্রয়, পেমেন্ট ও খরচ নিজে থেকেই এই অ্যাকাউন্টগুলোতে লেখা হয়।
        </Typography>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" startIcon={<TransferIcon />} onClick={() => setTransferring(true)}>
            টাকা ট্রান্সফার
          </Button>
          <Button variant="outlined" startIcon={<AddIcon />} onClick={() => setAdding(true)}>নতুন অ্যাকাউন্ট</Button>
        </Stack>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {loaded && accounts.length === 0 && !error && (
        <Alert severity="info" sx={{ mb: 2 }} action={
          <Button color="inherit" size="small" onClick={seed} disabled={seeding}>ডিফল্ট অ্যাকাউন্ট তৈরি করুন</Button>
        }>
          এখনো কোনো অ্যাকাউন্ট নেই। নগদ, ব্যাংক, মোবাইল ব্যাংকিং, পাওনা, মজুত, দেনা, মূলধন, বিক্রয় ও খরচের অ্যাকাউন্ট একবারে তৈরি করুন।
        </Alert>
      )}

      {groups.length > 0 && (
        <TableContainer component={Paper}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>কোড</TableCell><TableCell>অ্যাকাউন্ট</TableCell>
                <TableCell align="right">প্রারম্ভিক জের</TableCell><TableCell align="right">বর্তমান জের</TableCell><TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {groups.map((g) => (
                <React.Fragment key={g.type}>
                  <TableRow sx={{ bgcolor: 'action.hover' }}>
                    <TableCell colSpan={5}><Typography variant="subtitle2" component="span">{g.label}</Typography></TableCell>
                  </TableRow>
                  {g.accounts.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell>{a.code}</TableCell>
                      <TableCell>
                        {a.displayName}
                        {!a.isActive && <Chip size="small" label="বন্ধ" sx={{ ml: 1 }} />}
                      </TableCell>
                      <TableCell align="right">{money(a.opening)}</TableCell>
                      <TableCell align="right">{money(a.balance)}</TableCell>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                        {canHaveOpening(a) && (
                          <Button size="small" aria-label={`প্রারম্ভিক জের: ${a.code}`} onClick={() => setOpening(a)}>প্রারম্ভিক জের</Button>
                        )}
                        {onOpenStatement && (
                          <Button size="small" aria-label={`বিবরণী: ${a.code}`} onClick={() => onOpenStatement(a.id)}>বিবরণী</Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </React.Fragment>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {transfers.length > 0 && (
        <Box sx={{ mt: 3 }}>
          <Typography variant="subtitle1" fontWeight={600} sx={{ mb: 1 }}>
            সাম্প্রতিক অ্যাকাউন্ট ট্রান্সফার
          </Typography>
          <TableContainer component={Paper}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>নম্বর</TableCell>
                  <TableCell>তারিখ</TableCell>
                  <TableCell>উৎস</TableCell>
                  <TableCell>গন্তব্য</TableCell>
                  <TableCell>বিবরণ</TableCell>
                  <TableCell align="right">পরিমাণ</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {transfers.map((trf) => (
                  <TableRow key={trf.entry_uuid}>
                    <TableCell>{trf.entry_number}</TableCell>
                    <TableCell>{trf.transfer_date}</TableCell>
                    <TableCell>{trf.from_account_name}</TableCell>
                    <TableCell>{trf.to_account_name}</TableCell>
                    <TableCell>{trf.description}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 600 }}>{money(trf.amount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Box>
      )}

      <AccountDialog open={adding} api={api} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); load(); }} />
      <OpeningBalanceDialog account={opening} api={api} onClose={() => setOpening(null)} onSaved={() => { setOpening(null); load(); }} />
      <AccountTransferDialog
        open={transferring}
        accounts={accounts}
        api={api}
        onClose={() => setTransferring(false)}
        onSaved={() => { setTransferring(false); load(); }}
      />
    </Box>
  );
};

export default AccountsTab;
