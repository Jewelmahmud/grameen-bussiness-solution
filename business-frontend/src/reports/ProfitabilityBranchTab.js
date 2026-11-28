import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Grid, Stack, Table, TableBody,
  TableCell, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { reportApi } from '../services/ErpApiService';
import { monthRange } from '../finance/financeData';
import { printReportAsPdf } from '../utils/printReport';

const money = (n) => `৳${Number(n || 0).toLocaleString('bn-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const ProfitabilityBranchTab = ({ api = reportApi }) => {
  const [range, setRange] = useState(monthRange());
  const [prof, setProf] = useState(null);
  const [branches, setBranches] = useState([]);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [pRes, bRes] = await Promise.all([
        api.getProfitabilityReport(range.start, range.end),
        api.getBranchReport(range.start, range.end),
      ]);
      setProf(pRes || null);
      setBranches(Array.isArray(bRes?.branches) ? bRes.branches : []);
    } catch (e) {
      setError(e?.response?.data?.message || e?.message || 'রিপোর্ট লোড করতে ব্যর্থ');
    }
  }, [api, range.start, range.end]);

  useEffect(() => { load(); }, [load]);

  const handlePrint = () => {
    if (!prof) return;
    printReportAsPdf({
      title: 'লাভজনকতা রিপোর্ট (Profitability Report)',
      subtitle: `${range.start} থেকে ${range.end}`,
      headers: ['পণ্য', 'ক্যাটাগরি', 'বিক্রিত পরিমাণ', 'বিক্রয়', 'ক্রয়মূল্য (COGS)', 'মোট লাভ', 'মার্জিন %'],
      rows: (prof.by_product || []).map((r) => [
        r.product_name, r.category_name, r.qty_sold, r.revenue, r.cogs, r.gross_profit, `${r.margin_pct}%`,
      ]),
    });
  };

  return (
    <Box>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Stack direction="row" spacing={2} alignItems="center" sx={{ mb: 2 }} flexWrap="wrap">
        <TextField type="date" size="small" label="শুরু" InputLabelProps={{ shrink: true }} value={range.start}
          onChange={(e) => setRange((r) => ({ ...r, start: e.target.value }))} />
        <TextField type="date" size="small" label="শেষ" InputLabelProps={{ shrink: true }} value={range.end}
          onChange={(e) => setRange((r) => ({ ...r, end: e.target.value }))} />
        <Button variant="outlined" onClick={handlePrint} disabled={!prof}>প্রিন্ট / PDF</Button>
      </Stack>

      {prof?.summary && (
        <Grid container spacing={2} sx={{ mb: 2 }}>
          <Grid item xs={12} sm={3}><Card variant="outlined"><CardContent>
            <Typography variant="caption" color="text.secondary">মোট বিক্রয়</Typography>
            <Typography variant="h6" fontWeight={700}>{money(prof.summary.revenue)}</Typography>
          </CardContent></Card></Grid>
          <Grid item xs={12} sm={3}><Card variant="outlined"><CardContent>
            <Typography variant="caption" color="text.secondary">ক্রয়মূল্য (COGS)</Typography>
            <Typography variant="h6" fontWeight={700}>{money(prof.summary.cogs)}</Typography>
          </CardContent></Card></Grid>
          <Grid item xs={12} sm={3}><Card variant="outlined"><CardContent>
            <Typography variant="caption" color="text.secondary">মোট লাভ (Gross Profit)</Typography>
            <Typography variant="h6" fontWeight={700} color="success.main">{money(prof.summary.gross_profit)}</Typography>
          </CardContent></Card></Grid>
          <Grid item xs={12} sm={3}><Card variant="outlined"><CardContent>
            <Typography variant="caption" color="text.secondary">লাভের হার (Margin)</Typography>
            <Typography variant="h6" fontWeight={700}>{prof.summary.margin_pct}%</Typography>
          </CardContent></Card></Grid>
        </Grid>
      )}

      <Card variant="outlined" sx={{ mb: 2 }}>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 1 }}>পণ্যভিত্তিক লাভজনকতা</Typography>
          <Table size="small">
            <TableHead><TableRow>
              <TableCell>পণ্য</TableCell><TableCell>ক্যাটাগরি</TableCell><TableCell align="right">পরিমাণ</TableCell>
              <TableCell align="right">বিক্রয়</TableCell><TableCell align="right">ক্রয়মূল্য</TableCell>
              <TableCell align="right">লাভ</TableCell><TableCell align="right">মার্জিন</TableCell>
            </TableRow></TableHead>
            <TableBody>
              {(prof?.by_product || []).length === 0 ? (
                <TableRow><TableCell colSpan={7} align="center">কোনো ডেটা নেই</TableCell></TableRow>
              ) : prof.by_product.map((p) => (
                <TableRow key={p.product_uuid}>
                  <TableCell>{p.product_name}</TableCell><TableCell>{p.category_name}</TableCell>
                  <TableCell align="right">{p.qty_sold}</TableCell><TableCell align="right">{money(p.revenue)}</TableCell>
                  <TableCell align="right">{money(p.cogs)}</TableCell><TableCell align="right">{money(p.gross_profit)}</TableCell>
                  <TableCell align="right">{p.margin_pct}%</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card variant="outlined">
        <CardContent>
          <Typography variant="h6" sx={{ mb: 1 }}>শাখাভিত্তিক তুলনা</Typography>
          <Table size="small">
            <TableHead><TableRow>
              <TableCell>শাখা</TableCell><TableCell>কোড</TableCell><TableCell align="right">অর্ডার</TableCell>
              <TableCell align="right">মোট বিক্রয়</TableCell><TableCell align="right">আদায়</TableCell>
            </TableRow></TableHead>
            <TableBody>
              {branches.length === 0 ? (
                <TableRow><TableCell colSpan={5} align="center">কোনো শাখা নেই</TableCell></TableRow>
              ) : branches.map((b) => (
                <TableRow key={b.branch_uuid}>
                  <TableCell>{b.branch_name}</TableCell><TableCell>{b.branch_code}</TableCell>
                  <TableCell align="right">{b.order_count}</TableCell><TableCell align="right">{money(b.sales_total)}</TableCell>
                  <TableCell align="right">{money(b.collected_total)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </Box>
  );
};

export default ProfitabilityBranchTab;
