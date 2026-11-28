import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  Typography,
} from '@mui/material';
import {
  AccountBalance as AccountBalanceIcon,
  AttachMoney as MoneyIcon,
  BarChart as BarChartIcon,
  Download as DownloadIcon,
  Inventory as InventoryIcon,
  PieChart as PieChartIcon,
  Refresh as RefreshIcon,
  ShoppingBag as PurchaseIcon,
  Speed as SpeedIcon,
  TrendingDown as TrendingDownIcon,
  TrendingUp as TrendingUpIcon,
} from '@mui/icons-material';
import { styled } from '@mui/material/styles';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { reportApi } from '../../services/ErpApiService';
import { downloadCsv } from '../../utils/csvExport';
import { apiMessage } from '../../purchasing/purchaseData';
import { buildBusinessAnalysisCsv, formatBdt, formatPct, rangeForPreset } from '../../reports/reportData';

const StyledCard = styled(Card)(({ theme }) => ({
  background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
  color: 'white',
  '&:hover': {
    transform: 'translateY(-4px)',
    transition: 'transform 0.3s ease-in-out',
    boxShadow: theme.shadows[8],
  },
}));

const growthColor = (g) => {
  if (g === null || g === undefined) return 'info';
  return Number(g) >= 0 ? 'success' : 'error';
};

const growthIcon = (g) => (g === null || g === undefined || Number(g) >= 0 ? <TrendingUpIcon /> : <TrendingDownIcon />);

const AnalysisPage = ({ api = reportApi }) => {
  const [timeRange, setTimeRange] = useState('30d');
  const [tabValue, setTabValue] = useState(0);
  const [analysis, setAnalysis] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { start, end } = rangeForPreset(timeRange);
      const data = await api.getBusinessAnalysis(start, end);
      setAnalysis(data || {});
    } catch (e) {
      setError(apiMessage(e, 'ব্যবসায়িক বিশ্লেষণ লোড করা যায়নি'));
    } finally {
      setLoading(false);
    }
  }, [api, timeRange]);

  useEffect(() => {
    load();
  }, [load]);

  const handleExport = () => {
    const { headers, rows } = buildBusinessAnalysisCsv(analysis || {});
    downloadCsv('business-analysis.csv', headers, rows);
  };

  const m = analysis?.metrics || {};
  const trend = analysis?.trend || [];
  const topProducts = analysis?.top_products || [];
  const categories = analysis?.category_performance || [];
  const expenses = analysis?.expense_breakdown || [];
  const purch = analysis?.purchase_summary || {};
  const inv = analysis?.inventory_summary || {};
  const ret = analysis?.return_summary || {};
  const cust = analysis?.customer_summary || {};

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3, flexWrap: 'wrap', gap: 2 }}>
        <Typography variant="h4" sx={{ fontWeight: 600 }}>
          ব্যবসায়িক বিশ্লেষণ (Business Analysis)
        </Typography>
        <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
          <FormControl size="small" sx={{ minWidth: 130 }}>
            <InputLabel>সময়কাল</InputLabel>
            <Select value={timeRange} label="সময়কাল" onChange={(e) => setTimeRange(e.target.value)}>
              <MenuItem value="7d">গত ৭ দিন</MenuItem>
              <MenuItem value="30d">গত ৩০ দিন</MenuItem>
              <MenuItem value="90d">গত ৯০ দিন</MenuItem>
              <MenuItem value="1y">গত ১ বছর</MenuItem>
            </Select>
          </FormControl>

          <Button variant="outlined" startIcon={<RefreshIcon />} size="small" onClick={load} disabled={loading}>
            রিফ্রেশ
          </Button>

          <Button
            variant="contained"
            startIcon={<DownloadIcon />}
            size="small"
            onClick={handleExport}
            disabled={!analysis}
            sx={{
              background: 'linear-gradient(45deg, #4e279d 30%, #1275cb 90%)',
              '&:hover': { background: 'linear-gradient(45deg, #3d1789 30%, #0a6abd 90%)' },
            }}
          >
            রিপোর্ট ডাউনলোড
          </Button>
        </Box>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {loading && !analysis ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
          <CircularProgress />
        </Box>
      ) : (
        <>
          <Grid container spacing={3} sx={{ mb: 4 }}>
            <Grid item xs={12} sm={6} md={3}>
              <StyledCard>
                <CardContent sx={{ p: 3 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', mb: 1.5 }}>
                    <Avatar sx={{ bgcolor: 'rgba(255,255,255,0.3)', mr: 2, width: 48, height: 48 }}>
                      <MoneyIcon />
                    </Avatar>
                    <Box>
                      <Typography color="inherit" variant="body2">মোট আয়</Typography>
                      <Typography variant="h4" sx={{ fontWeight: 'bold' }}>{formatBdt(m.total_revenue)}</Typography>
                    </Box>
                  </Box>
                  <Chip icon={growthIcon(m.revenue_growth_pct)} label={formatPct(m.revenue_growth_pct)} color={growthColor(m.revenue_growth_pct)} size="small" />
                </CardContent>
              </StyledCard>
            </Grid>

            <Grid item xs={12} sm={6} md={3}>
              <StyledCard sx={{ background: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)' }}>
                <CardContent sx={{ p: 3 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', mb: 1.5 }}>
                    <Avatar sx={{ bgcolor: 'rgba(255,255,255,0.3)', mr: 2, width: 48, height: 48 }}>
                      <AccountBalanceIcon />
                    </Avatar>
                    <Box>
                      <Typography color="inherit" variant="body2">মোট পরিচালন খরচ</Typography>
                      <Typography variant="h4" sx={{ fontWeight: 'bold' }}>{formatBdt(m.total_expenses)}</Typography>
                    </Box>
                  </Box>
                  <Chip icon={growthIcon(m.expense_growth_pct)} label={formatPct(m.expense_growth_pct)} color={growthColor(m.expense_growth_pct)} size="small" />
                </CardContent>
              </StyledCard>
            </Grid>

            <Grid item xs={12} sm={6} md={3}>
              <StyledCard sx={{ background: 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)' }}>
                <CardContent sx={{ p: 3 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', mb: 1.5 }}>
                    <Avatar sx={{ bgcolor: 'rgba(255,255,255,0.3)', mr: 2, width: 48, height: 48 }}>
                      <TrendingUpIcon />
                    </Avatar>
                    <Box>
                      <Typography color="inherit" variant="body2">নিট লাভ</Typography>
                      <Typography variant="h4" sx={{ fontWeight: 'bold' }}>{formatBdt(m.net_profit)}</Typography>
                    </Box>
                  </Box>
                  <Chip icon={growthIcon(m.profit_growth_pct)} label={formatPct(m.profit_growth_pct)} color={growthColor(m.profit_growth_pct)} size="small" />
                </CardContent>
              </StyledCard>
            </Grid>

            <Grid item xs={12} sm={6} md={3}>
              <StyledCard sx={{ background: 'linear-gradient(135deg, #fa709a 0%, #fee140 100%)' }}>
                <CardContent sx={{ p: 3 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', mb: 1.5 }}>
                    <Avatar sx={{ bgcolor: 'rgba(255,255,255,0.3)', mr: 2, width: 48, height: 48 }}>
                      <SpeedIcon />
                    </Avatar>
                    <Box>
                      <Typography color="inherit" variant="body2">লাভের হার</Typography>
                      <Typography variant="h4" sx={{ fontWeight: 'bold' }}>{m.profit_margin_pct || 0}%</Typography>
                    </Box>
                  </Box>
                  <Typography variant="body2">মোট অর্ডার: {Number(m.order_count || 0).toLocaleString('bn-BD')}</Typography>
                </CardContent>
              </StyledCard>
            </Grid>
          </Grid>

          <Paper sx={{ mb: 3 }}>
            <Tabs value={tabValue} onChange={(_, v) => setTabValue(v)} variant="scrollable" scrollButtons="auto">
              <Tab icon={<BarChartIcon />} label="বিক্রয় ও লাভ" />
              <Tab icon={<PieChartIcon />} label="পণ্য ও বিভাগ" />
              <Tab icon={<PurchaseIcon />} label="খরচ ও ক্রয়" />
              <Tab icon={<InventoryIcon />} label="ইনভেন্টরি ও ফেরত" />
            </Tabs>
          </Paper>

          {tabValue === 0 && (
            <Paper sx={{ p: 3 }}>
              <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>দৈনিক বিক্রয় ও খরচের ধারা</Typography>
              {trend.length === 0 ? (
                <Typography color="text.secondary" align="center" sx={{ py: 4 }}>এই সময়ে কোনো লেনদেন নেই</Typography>
              ) : (
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={trend}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" />
                    <YAxis />
                    <RechartsTooltip />
                    <Legend />
                    <Bar dataKey="sales" fill="#0a6abd" name="বিক্রয়" />
                    <Bar dataKey="expenses" fill="#f5576c" name="খরচ" />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </Paper>
          )}

          {tabValue === 1 && (
            <Grid container spacing={3}>
              <Grid item xs={12} md={6}>
                <Paper sx={{ p: 3 }}>
                  <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>শীর্ষ লাভজনক পণ্য</Typography>
                  <TableContainer>
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell>পণ্য</TableCell>
                          <TableCell align="right">ইউনিট</TableCell>
                          <TableCell align="right">আয়</TableCell>
                          <TableCell align="right">লাভ</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {topProducts.length === 0 ? (
                          <TableRow><TableCell colSpan={4} align="center">কোনো বিক্রয় তথ্য নেই</TableCell></TableRow>
                        ) : topProducts.map((p) => (
                          <TableRow key={p.product_uuid || p.name}>
                            <TableCell>{p.name}</TableCell>
                            <TableCell align="right">{Number(p.units || 0).toLocaleString('bn-BD')}</TableCell>
                            <TableCell align="right">{formatBdt(p.revenue)}</TableCell>
                            <TableCell align="right">{formatBdt(p.profit)} ({p.margin_pct}%)</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                </Paper>
              </Grid>
              <Grid item xs={12} md={6}>
                <Paper sx={{ p: 3 }}>
                  <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>বিভাগ অনুযায়ী কর্মক্ষমতা</Typography>
                  <TableContainer>
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell>বিভাগ</TableCell>
                          <TableCell align="right">আয়</TableCell>
                          <TableCell align="right">লাভ</TableCell>
                          <TableCell align="right">মার্জিন</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {categories.length === 0 ? (
                          <TableRow><TableCell colSpan={4} align="center">কোনো বিভাগ তথ্য নেই</TableCell></TableRow>
                        ) : categories.map((c) => (
                          <TableRow key={c.category}>
                            <TableCell>{c.category}</TableCell>
                            <TableCell align="right">{formatBdt(c.revenue)}</TableCell>
                            <TableCell align="right">{formatBdt(c.profit)}</TableCell>
                            <TableCell align="right">{c.margin_pct}%</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                </Paper>
              </Grid>
            </Grid>
          )}

          {tabValue === 2 && (
            <Grid container spacing={3}>
              <Grid item xs={12} md={6}>
                <Paper sx={{ p: 3 }}>
                  <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>খরচের খাত</Typography>
                  <TableContainer>
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell>ক্যাটাগরি</TableCell>
                          <TableCell align="right">পরিমাণ</TableCell>
                          <TableCell align="right">শতকরা</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {expenses.length === 0 ? (
                          <TableRow><TableCell colSpan={3} align="center">কোনো খরচ নেই</TableCell></TableRow>
                        ) : expenses.map((e) => (
                          <TableRow key={e.category}>
                            <TableCell>{e.category}</TableCell>
                            <TableCell align="right">{formatBdt(e.amount)}</TableCell>
                            <TableCell align="right">{e.percentage}%</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                </Paper>
              </Grid>
              <Grid item xs={12} md={6}>
                <Paper sx={{ p: 3 }}>
                  <Typography variant="h6" sx={{ fontWeight: 600, mb: 1 }}>
                    ক্রয় ও শীর্ষ সরবরাহকারী (মোট {formatBdt(purch.total_purchases)})
                  </Typography>
                  <TableContainer>
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell>সরবরাহকারী</TableCell>
                          <TableCell align="right">অর্ডার</TableCell>
                          <TableCell align="right">মোট ক্রয়</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {(purch.top_suppliers || []).length === 0 ? (
                          <TableRow><TableCell colSpan={3} align="center">কোনো ক্রয় আদেশ নেই</TableCell></TableRow>
                        ) : (purch.top_suppliers || []).map((s) => (
                          <TableRow key={s.supplier_uuid || s.name}>
                            <TableCell>{s.name}</TableCell>
                            <TableCell align="right">{s.orders}</TableCell>
                            <TableCell align="right">{formatBdt(s.purchases)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                </Paper>
              </Grid>
            </Grid>
          )}

          {tabValue === 3 && (
            <Grid container spacing={3}>
              <Grid item xs={12} md={4}>
                <Paper sx={{ p: 3 }}>
                  <Typography variant="subtitle2" color="text.secondary">মজুত স্টক মূল্য</Typography>
                  <Typography variant="h5" fontWeight={700} sx={{ my: 1 }}>{formatBdt(inv.total_value)}</Typography>
                  <Typography variant="body2">
                    সক্রিয় পণ্য: {inv.product_count || 0} · পর্যাপ্ত: {inv.in_stock_count || 0} · কম: {inv.low_stock_count || 0} · শেষ: {inv.out_of_stock_count || 0}
                  </Typography>
                </Paper>
              </Grid>
              <Grid item xs={12} md={4}>
                <Paper sx={{ p: 3 }}>
                  <Typography variant="subtitle2" color="text.secondary">বিক্রয় ফেরত</Typography>
                  <Typography variant="h5" fontWeight={700} sx={{ my: 1 }}>{formatBdt(ret.return_value)}</Typography>
                  <Typography variant="body2">
                    মোট ফেরত: {ret.total_returns || 0} টি ({ret.return_rate_pct || 0}%)
                  </Typography>
                </Paper>
              </Grid>
              <Grid item xs={12} md={4}>
                <Paper sx={{ p: 3 }}>
                  <Typography variant="subtitle2" color="text.secondary">গ্রাহক</Typography>
                  <Typography variant="h5" fontWeight={700} sx={{ my: 1 }}>{Number(cust.total_customers || 0).toLocaleString('bn-BD')}</Typography>
                  <Typography variant="body2">
                    এই সময়ে নতুন গ্রাহক: {Number(cust.new_customers || 0).toLocaleString('bn-BD')}
                  </Typography>
                </Paper>
              </Grid>
            </Grid>
          )}
        </>
      )}
    </Box>
  );
};

export default AnalysisPage;
