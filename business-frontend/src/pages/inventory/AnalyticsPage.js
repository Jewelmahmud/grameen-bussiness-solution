import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import {
  AttachMoney as MoneyIcon,
  ShoppingCart as CartIcon,
  Speed as SpeedIcon,
  Category as CategoryIcon,
  Download as DownloadIcon,
  Refresh as RefreshIcon,
} from '@mui/icons-material';
import { styled } from '@mui/material/styles';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
} from 'recharts';
import { reportApi } from '../../services/ErpApiService';
import { downloadCsv } from '../../utils/csvExport';
import { apiMessage } from '../../purchasing/purchaseData';
import { buildSalesAnalyticsCsv, formatBdt, methodLabel, rangeForPreset } from '../../reports/reportData';

const StyledCard = styled(Card)(({ theme }) => ({
  background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
  color: 'white',
  '&:hover': {
    transform: 'translateY(-4px)',
    transition: 'transform 0.3s ease-in-out',
    boxShadow: theme.shadows[8],
  },
}));

const AnalyticsPage = ({ api = reportApi }) => {
  const [timeRange, setTimeRange] = useState('30d');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { start, end } = rangeForPreset(timeRange);
      const groupBy = timeRange === '1y' ? 'month' : 'day';
      const data = await api.getSalesReport(start, end, groupBy);
      setReport(data || {});
    } catch (e) {
      setError(apiMessage(e, 'বিক্রয় বিশ্লেষণ লোড করা যায়নি'));
    } finally {
      setLoading(false);
    }
  }, [api, timeRange]);

  useEffect(() => {
    load();
  }, [load]);

  const categories = useMemo(
    () => (report?.by_category || []).map((c) => c.category),
    [report],
  );

  const filteredProducts = useMemo(() => {
    const items = report?.by_product || [];
    if (selectedCategory === 'all') return items;
    return items.filter((p) => p.category_name === selectedCategory);
  }, [report, selectedCategory]);

  const handleExport = () => {
    const { headers, rows } = buildSalesAnalyticsCsv(report || {});
    downloadCsv('sales-analytics.csv', headers, rows);
  };

  const summary = report?.summary || {};
  const byCategory = report?.by_category || [];
  const byMethod = report?.by_payment_method || [];
  const timeSeries = report?.time_series || [];

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3, flexWrap: 'wrap', gap: 2 }}>
        <Typography variant="h4" sx={{ fontWeight: 600 }}>
          বিক্রয় বিশ্লেষণ (Sales Analytics)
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

          <FormControl size="small" sx={{ minWidth: 140 }}>
            <InputLabel>বিভাগ</InputLabel>
            <Select value={selectedCategory} label="বিভাগ" onChange={(e) => setSelectedCategory(e.target.value)}>
              <MenuItem value="all">সব বিভাগ</MenuItem>
              {categories.map((cat) => (
                <MenuItem key={cat} value={cat}>{cat}</MenuItem>
              ))}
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
            disabled={!report}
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

      {loading && !report ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
          <CircularProgress />
        </Box>
      ) : (
        <>
          <Grid container spacing={3} sx={{ mb: 4 }}>
            <Grid item xs={12} sm={6} md={3}>
              <StyledCard>
                <CardContent sx={{ p: 3 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center' }}>
                    <Avatar sx={{ bgcolor: 'rgba(255,255,255,0.3)', mr: 2, width: 48, height: 48 }}>
                      <MoneyIcon />
                    </Avatar>
                    <Box>
                      <Typography color="inherit" variant="body2">মোট বিক্রয়</Typography>
                      <Typography variant="h4" sx={{ fontWeight: 'bold' }}>
                        {formatBdt(summary.total_sales)}
                      </Typography>
                    </Box>
                  </Box>
                </CardContent>
              </StyledCard>
            </Grid>

            <Grid item xs={12} sm={6} md={3}>
              <StyledCard sx={{ background: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)' }}>
                <CardContent sx={{ p: 3 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center' }}>
                    <Avatar sx={{ bgcolor: 'rgba(255,255,255,0.3)', mr: 2, width: 48, height: 48 }}>
                      <CartIcon />
                    </Avatar>
                    <Box>
                      <Typography color="inherit" variant="body2">মোট অর্ডার</Typography>
                      <Typography variant="h4" sx={{ fontWeight: 'bold' }}>
                        {Number(summary.total_orders || 0).toLocaleString('bn-BD')}
                      </Typography>
                    </Box>
                  </Box>
                </CardContent>
              </StyledCard>
            </Grid>

            <Grid item xs={12} sm={6} md={3}>
              <StyledCard sx={{ background: 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)' }}>
                <CardContent sx={{ p: 3 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center' }}>
                    <Avatar sx={{ bgcolor: 'rgba(255,255,255,0.3)', mr: 2, width: 48, height: 48 }}>
                      <SpeedIcon />
                    </Avatar>
                    <Box>
                      <Typography color="inherit" variant="body2">গড় অর্ডার মূল্য</Typography>
                      <Typography variant="h4" sx={{ fontWeight: 'bold' }}>
                        {formatBdt(summary.average_order_value)}
                      </Typography>
                    </Box>
                  </Box>
                </CardContent>
              </StyledCard>
            </Grid>

            <Grid item xs={12} sm={6} md={3}>
              <StyledCard sx={{ background: 'linear-gradient(135deg, #fa709a 0%, #fee140 100%)' }}>
                <CardContent sx={{ p: 3 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center' }}>
                    <Avatar sx={{ bgcolor: 'rgba(255,255,255,0.3)', mr: 2, width: 48, height: 48 }}>
                      <CategoryIcon />
                    </Avatar>
                    <Box>
                      <Typography color="inherit" variant="body2">মোট ছাড় ও কর</Typography>
                      <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                        {formatBdt(summary.total_discount)} / {formatBdt(summary.total_tax)}
                      </Typography>
                    </Box>
                  </Box>
                </CardContent>
              </StyledCard>
            </Grid>
          </Grid>

          <Grid container spacing={3}>
            <Grid item xs={12} lg={6}>
              <Paper sx={{ p: 3, height: '100%' }}>
                <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>শীর্ষ বিক্রয় পণ্য</Typography>
                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>পণ্য</TableCell>
                        <TableCell align="right">বিক্রয়</TableCell>
                        <TableCell align="right">পরিমাণ</TableCell>
                        <TableCell align="right">মোট লাভ</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {filteredProducts.length === 0 ? (
                        <TableRow><TableCell colSpan={4} align="center">এই সময়ে কোনো বিক্রয় নেই</TableCell></TableRow>
                      ) : filteredProducts.map((p) => (
                        <TableRow key={p.product_uuid || p.product_name}>
                          <TableCell>{p.product_name}</TableCell>
                          <TableCell align="right">{formatBdt(p.revenue)}</TableCell>
                          <TableCell align="right">{Number(p.qty_sold || 0).toLocaleString('bn-BD')}</TableCell>
                          <TableCell align="right">{formatBdt(Number(p.revenue || 0) - Number(p.cost || 0))}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              </Paper>
            </Grid>

            <Grid item xs={12} lg={6}>
              <Paper sx={{ p: 3, height: '100%' }}>
                <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>বিভাগ ও পেমেন্ট পদ্ধতি</Typography>
                <TableContainer sx={{ mb: 2 }}>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>বিভাগ</TableCell>
                        <TableCell align="right">বিক্রয়</TableCell>
                        <TableCell align="right">শতকরা</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {byCategory.length === 0 ? (
                        <TableRow><TableCell colSpan={3} align="center">কোনো তথ্য নেই</TableCell></TableRow>
                      ) : byCategory.map((c) => (
                        <TableRow key={c.category}>
                          <TableCell>{c.category}</TableCell>
                          <TableCell align="right">{formatBdt(c.sales)}</TableCell>
                          <TableCell align="right"><Chip label={`${c.percentage}%`} size="small" color="primary" /></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>পেমেন্ট পদ্ধতি</TableCell>
                        <TableCell align="right">পরিমাণ</TableCell>
                        <TableCell align="right">শতকরা</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {byMethod.length === 0 ? (
                        <TableRow><TableCell colSpan={3} align="center">কোনো পেমেন্ট তথ্য নেই</TableCell></TableRow>
                      ) : byMethod.map((m) => (
                        <TableRow key={m.method}>
                          <TableCell>{methodLabel(m.method)}</TableCell>
                          <TableCell align="right">{formatBdt(m.amount)}</TableCell>
                          <TableCell align="right"><Chip label={`${m.percentage}%`} size="small" /></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              </Paper>
            </Grid>

            <Grid item xs={12}>
              <Paper sx={{ p: 3 }}>
                <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>সময় অনুযায়ী বিক্রয় ধারা</Typography>
                {timeSeries.length === 0 ? (
                  <Typography color="text.secondary" align="center" sx={{ py: 4 }}>এই সময়ে কোনো বিক্রয় চার্ট তথ্য নেই</Typography>
                ) : (
                  <ResponsiveContainer width="100%" height={280}>
                    <AreaChart data={timeSeries}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="period" />
                      <YAxis />
                      <RechartsTooltip />
                      <Area type="monotone" dataKey="revenue" stroke="#0a6abd" fill="#0a6abd" fillOpacity={0.2} name="বিক্রয় (৳)" />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </Paper>
            </Grid>
          </Grid>
        </>
      )}
    </Box>
  );
};

export default AnalyticsPage;
