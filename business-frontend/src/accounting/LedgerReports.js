import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Chip, Grid, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  TextField, Typography,
} from '@mui/material';
import { financeApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { money, monthRange, normalizeAccount, typeLabel } from './accountingData';

/** Reports read from the posted ledger (GET /finance/reports/*): nothing here is calculated twice. */

const nameOf = (a) => (a && (a.account_name_bn || a.account_name)) || '';

/** Load a report whenever its params change; shows the server's message on failure. */
function useReport(load, deps) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(load, deps);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    run()
      .then((d) => { if (alive) setData(d); })
      .catch((e) => { if (alive) { setData(null); setError(apiMessage(e, 'রিপোর্ট লোড করা যায়নি')); } })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [run]);

  return { data, error, loading };
}

const RangeFields = ({ range, onChange }) => (
  <>
    <TextField type="date" size="small" label="শুরু" InputLabelProps={{ shrink: true }} value={range.start}
      onChange={(e) => onChange({ ...range, start: e.target.value })} />
    <TextField type="date" size="small" label="শেষ" InputLabelProps={{ shrink: true }} value={range.end}
      onChange={(e) => onChange({ ...range, end: e.target.value })} />
  </>
);

const Figure = ({ label, value, testId, strong }) => (
  <Paper variant="outlined" sx={{ p: 2 }}>
    <Typography variant="caption" color="text.secondary">{label}</Typography>
    <Typography variant={strong ? 'h6' : 'subtitle1'} data-testid={testId} sx={{ color: value < 0 ? 'error.main' : undefined }}>
      {money(value)}
    </Typography>
  </Paper>
);

// ── Trial balance ────────────────────────────────────────────────────────────
export const TrialBalanceView = ({ api = financeApi }) => {
  const [range, setRange] = useState(monthRange());
  const { data, error, loading } = useReport(
    () => api.getTrialBalance({ start_date: range.start, end_date: range.end }), [api, range],
  );
  const rows = (data && data.accounts) || [];
  const t = (data && data.totals) || {};

  return (
    <Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }} alignItems={{ sm: 'center' }}>
        <RangeFields range={range} onChange={setRange} />
        {data && (data.balanced
          ? <Chip color="success" label="মিলেছে" />
          : <Alert severity="error" sx={{ py: 0 }}>রেওয়ামিল মেলেনি: ডেবিট ও ক্রেডিটের মোট সমান নয়</Alert>)}
      </Stack>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {data && (
        <TableContainer component={Paper}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>কোড</TableCell><TableCell>অ্যাকাউন্ট</TableCell><TableCell>ধরন</TableCell>
                <TableCell align="right">শুরুর জের</TableCell>
                <TableCell align="right">ডেবিট</TableCell><TableCell align="right">ক্রেডিট</TableCell>
                <TableCell align="right">শেষ জের (ডেবিট)</TableCell><TableCell align="right">শেষ জের (ক্রেডিট)</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {!loading && rows.length === 0 && (
                <TableRow><TableCell colSpan={8} align="center">এই সময়ে কোনো হিসাব নেই</TableCell></TableRow>
              )}
              {rows.map((r) => (
                <TableRow key={r.account_uuid}>
                  <TableCell>{r.account_code}</TableCell>
                  <TableCell>{nameOf(r)}</TableCell>
                  <TableCell>{typeLabel(r.account_type)}</TableCell>
                  <TableCell align="right">{money(r.opening)}</TableCell>
                  <TableCell align="right">{r.debit ? money(r.debit) : ''}</TableCell>
                  <TableCell align="right">{r.credit ? money(r.credit) : ''}</TableCell>
                  <TableCell align="right">{r.closing_debit ? money(r.closing_debit) : ''}</TableCell>
                  <TableCell align="right">{r.closing_credit ? money(r.closing_credit) : ''}</TableCell>
                </TableRow>
              ))}
              <TableRow data-testid="tb-totals">
                <TableCell colSpan={4}><strong>মোট</strong></TableCell>
                <TableCell align="right"><strong>{money(t.debit)}</strong></TableCell>
                <TableCell align="right"><strong>{money(t.credit)}</strong></TableCell>
                <TableCell align="right"><strong>{money(t.closing_debit)}</strong></TableCell>
                <TableCell align="right"><strong>{money(t.closing_credit)}</strong></TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Box>
  );
};

// ── Profit and loss ──────────────────────────────────────────────────────────
const SectionTable = ({ title, section }) => (
  <Box sx={{ mb: 2 }}>
    <Typography variant="subtitle2" sx={{ mb: 0.5 }}>{title}</Typography>
    <Table size="small">
      <TableBody>
        {(section.accounts || []).length === 0 && (
          <TableRow><TableCell colSpan={2} sx={{ color: 'text.secondary' }}>কিছু নেই</TableCell></TableRow>
        )}
        {(section.accounts || []).map((a) => (
          <TableRow key={a.account_code}>
            <TableCell>{a.account_code} · {nameOf(a)}</TableCell>
            <TableCell align="right">{money(a.amount)}</TableCell>
          </TableRow>
        ))}
        <TableRow>
          <TableCell><strong>মোট {title}</strong></TableCell>
          <TableCell align="right"><strong>{money(section.total)}</strong></TableCell>
        </TableRow>
      </TableBody>
    </Table>
  </Box>
);

export const ProfitLossView = ({ api = financeApi }) => {
  const [range, setRange] = useState(monthRange());
  const { data, error } = useReport(
    () => api.getLedgerProfitLoss({ start_date: range.start, end_date: range.end }), [api, range],
  );

  return (
    <Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }}>
        <RangeFields range={range} onChange={setRange} />
      </Stack>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {data && (
        <>
          <Grid container spacing={2} sx={{ mb: 2 }}>
            <Grid item xs={6} md={3}><Figure label="মোট বিক্রয় (আয়)" value={data.revenue.total} /></Grid>
            <Grid item xs={6} md={3}><Figure label="বিক্রিত পণ্যের ক্রয়মূল্য" value={data.cogs.total} /></Grid>
            <Grid item xs={6} md={3}><Figure label={`মোট লাভ (${data.gross_margin_pct}%)`} value={data.gross_profit} testId="pl-gross" /></Grid>
            <Grid item xs={6} md={3}><Figure label={`নিট লাভ (${data.net_margin_pct}%)`} value={data.net_profit} testId="pl-net" strong /></Grid>
          </Grid>
          <Paper variant="outlined" sx={{ p: 2 }}>
            <SectionTable title="আয়" section={data.revenue} />
            <SectionTable title="বিক্রিত পণ্যের ক্রয়মূল্য" section={data.cogs} />
            <SectionTable title="খরচ" section={data.expenses} />
            <Typography variant="caption" color="text.secondary">
              বাকিতে বিক্রয়ও বিক্রয়ের দিনেই আয় হিসেবে ধরা হয়। শুধু পোস্ট হওয়া এন্ট্রি গোনা হয়।
            </Typography>
          </Paper>
        </>
      )}
    </Box>
  );
};

// ── Balance sheet ────────────────────────────────────────────────────────────
const BalanceGroup = ({ title, group }) => (
  <>
    <TableRow sx={{ bgcolor: 'action.hover' }}><TableCell colSpan={2}><strong>{title}</strong></TableCell></TableRow>
    {(group.accounts || []).map((a) => (
      <TableRow key={a.account_code}>
        <TableCell>{a.account_code} · {nameOf(a)}</TableCell>
        <TableCell align="right">{money(a.balance)}</TableCell>
      </TableRow>
    ))}
  </>
);

export const BalanceSheetView = ({ api = financeApi }) => {
  const [asOf, setAsOf] = useState(monthRange().end);
  const { data, error } = useReport(() => api.getLedgerBalanceSheet({ as_of_date: asOf }), [api, asOf]);

  return (
    <Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }} alignItems={{ sm: 'center' }}>
        <TextField type="date" size="small" label="তারিখ পর্যন্ত" InputLabelProps={{ shrink: true }} value={asOf}
          onChange={(e) => setAsOf(e.target.value)} />
        {data && !data.balanced && <Alert severity="error" sx={{ py: 0 }}>সম্পদ ও দায় + মূলধনের মোট মেলেনি</Alert>}
      </Stack>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {data && (
        <Grid container spacing={2}>
          <Grid item xs={12} md={6}>
            <TableContainer component={Paper}>
              <Table size="small">
                <TableBody>
                  <BalanceGroup title="সম্পদ" group={data.assets} />
                  <TableRow>
                    <TableCell><strong>মোট সম্পদ</strong></TableCell>
                    <TableCell align="right" data-testid="bs-assets"><strong>{money(data.assets.total)}</strong></TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </TableContainer>
          </Grid>
          <Grid item xs={12} md={6}>
            <TableContainer component={Paper}>
              <Table size="small">
                <TableBody>
                  <BalanceGroup title="দায়" group={data.liabilities} />
                  <BalanceGroup title="মূলধন" group={data.equity} />
                  <TableRow>
                    <TableCell>এ পর্যন্ত লাভ (ক্ষতি)</TableCell>
                    <TableCell align="right" data-testid="bs-profit">{money(data.profit_to_date)}</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell><strong>মোট দায় ও মূলধন</strong></TableCell>
                    <TableCell align="right" data-testid="bs-right"><strong>{money(data.total_liabilities_and_equity)}</strong></TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </TableContainer>
          </Grid>
        </Grid>
      )}
    </Box>
  );
};

// ── Account statement ────────────────────────────────────────────────────────
export const AccountStatementView = ({ api = financeApi, accountId: initialId = '' }) => {
  const [accounts, setAccounts] = useState([]);
  const [accountId, setAccountId] = useState(initialId || '');
  const [range, setRange] = useState(monthRange());
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => { if (initialId) setAccountId(initialId); }, [initialId]);

  useEffect(() => {
    api.listAccounts()
      .then((rows) => setAccounts((Array.isArray(rows) ? rows : []).map(normalizeAccount)))
      .catch(() => setAccounts([]));
  }, [api]);

  useEffect(() => {
    if (!accountId) { setData(null); return undefined; }
    let alive = true;
    setError('');
    api.getAccountStatement(accountId, { start_date: range.start, end_date: range.end })
      .then((d) => { if (alive) setData(d); })
      .catch((e) => { if (alive) { setData(null); setError(apiMessage(e, 'বিবরণী লোড করা যায়নি')); } });
    return () => { alive = false; };
  }, [api, accountId, range]);

  return (
    <Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }}>
        <TextField select size="small" label="অ্যাকাউন্ট" value={accountId} SelectProps={{ native: true }} InputLabelProps={{ shrink: true }}
          onChange={(e) => setAccountId(e.target.value)} sx={{ minWidth: 240 }}>
          <option value="">অ্যাকাউন্ট বেছে নিন</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.displayName}</option>)}
        </TextField>
        <RangeFields range={range} onChange={setRange} />
      </Stack>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {!accountId && <Typography color="text.secondary">যে অ্যাকাউন্টের লেনদেন দেখতে চান সেটি বেছে নিন।</Typography>}
      {data && (
        <>
          <Grid container spacing={2} sx={{ mb: 2 }}>
            <Grid item xs={6} md={3}><Figure label="শুরুর জের" value={data.opening} testId="st-opening" /></Grid>
            <Grid item xs={6} md={3}><Figure label="মোট ডেবিট" value={data.totals.debit} /></Grid>
            <Grid item xs={6} md={3}><Figure label="মোট ক্রেডিট" value={data.totals.credit} /></Grid>
            <Grid item xs={6} md={3}><Figure label="শেষ জের" value={data.closing} testId="st-closing" strong /></Grid>
          </Grid>
          <TableContainer component={Paper}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>তারিখ</TableCell><TableCell>এন্ট্রি</TableCell><TableCell>বিবরণ</TableCell>
                  <TableCell align="right">ডেবিট</TableCell><TableCell align="right">ক্রেডিট</TableCell><TableCell align="right">জের</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {data.lines.length === 0 && (
                  <TableRow><TableCell colSpan={6} align="center">এই সময়ে কোনো লেনদেন নেই</TableCell></TableRow>
                )}
                {data.lines.map((l, i) => (
                  <TableRow key={`${l.entry_number}-${i}`}>
                    <TableCell>{l.date}</TableCell>
                    <TableCell>{l.entry_number}</TableCell>
                    <TableCell>{l.description}</TableCell>
                    <TableCell align="right">{l.debit ? money(l.debit) : ''}</TableCell>
                    <TableCell align="right">{l.credit ? money(l.credit) : ''}</TableCell>
                    <TableCell align="right">{money(l.balance)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      )}
    </Box>
  );
};
