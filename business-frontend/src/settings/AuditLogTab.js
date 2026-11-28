import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Chip, MenuItem, Paper, Stack, Table,
  TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { Download as DownloadIcon } from '@mui/icons-material';
import { auditApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { downloadCsv } from '../utils/csvExport';

const ACTION_LABELS = {
  pos_discount_override: 'পিওএস ছাড় অনুমোদন',
  staff_added: 'স্টাফ যোগ',
  staff_updated: 'স্টাফ পরিবর্তন',
  staff_removed: 'স্টাফ অপসারণ',
};

const AuditLogTab = ({ api = auditApi }) => {
  const [actionFilter, setActionFilter] = useState('');
  const [logs, setLogs] = useState([]);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const rows = await api.list({ action: actionFilter || undefined, limit: 100 });
      setLogs(Array.isArray(rows) ? rows : []);
    } catch (e) {
      setError(apiMessage(e, 'অডিট লগ লোড করা যায়নি'));
    }
  }, [api, actionFilter]);

  useEffect(() => { load(); }, [load]);

  const summarize = (details) => {
    if (!details || typeof details !== 'object') return '—';
    const parts = [];
    if (details.discount_pct !== undefined) parts.push(`${details.discount_pct}% ছাড়`);
    if (details.reason) parts.push(details.reason);
    if (details.role) parts.push(`ভূমিকা: ${details.role}`);
    return parts.join(' · ') || JSON.stringify(details);
  };

  return (
    <Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2} sx={{ mb: 2 }}>
        <TextField select size="small" label="কার্যক্রম ফিল্টার" value={actionFilter} onChange={(e) => setActionFilter(e.target.value)} sx={{ minWidth: 220 }}>
          <MenuItem value="">সকল</MenuItem>
          <MenuItem value="pos_discount_override">পিওএস ছাড় অনুমোদন</MenuItem>
          <MenuItem value="staff_added">স্টাফ যোগ</MenuItem>
          <MenuItem value="staff_updated">স্টাফ পরিবর্তন</MenuItem>
        </TextField>
        <Button
          size="small"
          variant="outlined"
          startIcon={<DownloadIcon />}
          onClick={() => downloadCsv(
            'audit-logs.csv',
            ['তারিখ', 'কার্যক্রম', 'বিস্তারিত'],
            logs.map((l) => [l.log_date, ACTION_LABELS[l.action] || l.action, summarize(l.details)]),
          )}
        >
          এক্সপোর্ট
        </Button>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>তারিখ</TableCell>
              <TableCell>কার্যক্রম</TableCell>
              <TableCell>কারা করেছে</TableCell>
              <TableCell>বিবরণ</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {logs.length === 0 ? (
              <TableRow><TableCell colSpan={4} align="center" sx={{ py: 3 }}><Typography variant="body2" color="text.secondary">কোনো অডিট রেকর্ড নেই</Typography></TableCell></TableRow>
            ) : logs.map((l) => (
              <TableRow key={l.audit_uuid}>
                <TableCell>{l.log_date}</TableCell>
                <TableCell><Chip size="small" label={ACTION_LABELS[l.action] || l.action} /></TableCell>
                <TableCell>{l.actor_name || 'সিস্টেম'}</TableCell>
                <TableCell>{summarize(l.details)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
};

export default AuditLogTab;
