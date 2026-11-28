import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Paper, Stack, Tab, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, Tabs, TextField, Typography,
} from '@mui/material';
import ApprovalRulesForm from './ApprovalRulesForm';
import { canDecide, kindLabel, statusColor, statusLabel } from './approvalData';
import { approvalApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { formatMoney } from '../utils/format';

const ACTIONS = {
  approve: { label: 'অনুমোদন দিন', done: 'অনুমোদন দেওয়া হয়েছে', color: 'success' },
  reject: { label: 'প্রত্যাখ্যান', done: 'প্রত্যাখ্যান করা হয়েছে', color: 'error' },
};

const money = (v) => formatMoney(v);

/** The approval queue of the active business. `member` is the staff membership, or null for the owner. */
const ApprovalsPage = ({ api = approvalApi, member = null }) => {
  const [tab, setTab] = useState(0);
  const [requests, setRequests] = useState(null);
  const [rules, setRules] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [deciding, setDeciding] = useState(null);
  const [note, setNote] = useState('');
  const [decideError, setDecideError] = useState('');
  const [saving, setSaving] = useState(false);
  const owner = !member;

  const load = useCallback(async () => {
    setError('');
    try {
      const [list, ruleList] = await Promise.all([api.listApprovalRequests(), api.listApprovalRules()]);
      setRequests(Array.isArray(list) ? list : []);
      setRules(Array.isArray(ruleList) ? ruleList : []);
    } catch (e) {
      setError(apiMessage(e, 'অনুমোদনের তালিকা লোড করা যায়নি'));
    }
  }, [api]);

  useEffect(() => { load(); }, [load]);

  const open = (request, action) => {
    setDeciding({ request, action });
    setNote('');
    setDecideError('');
    setNotice('');
  };

  const decide = async () => {
    const { request, action } = deciding;
    setSaving(true);
    setDecideError('');
    try {
      await api.decideApproval(request.approval_uuid, action, { note: note.trim() });
      setDeciding(null);
      setNotice(ACTIONS[action].done);
      await load();
    } catch (e) {
      setDecideError(apiMessage(e, 'সিদ্ধান্ত সংরক্ষণ করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box sx={{ p: { xs: 1, md: 2 } }}>
      <Typography variant="h5" fontWeight={700} sx={{ mb: 2 }}>অনুমোদন</Typography>
      {owner && (
        <Tabs value={tab} onChange={(e, v) => setTab(v)} sx={{ mb: 2 }}>
          <Tab label="অনুরোধ" />
          <Tab label="নিয়ম" />
        </Tabs>
      )}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}

      {owner && tab === 1 ? (
        <ApprovalRulesForm rules={rules} api={api} onSaved={load} />
      ) : (
        <TableContainer component={Paper}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>ধরন</TableCell>
                <TableCell>বিবরণ</TableCell>
                <TableCell align="right">টাকা</TableCell>
                <TableCell>অনুরোধকারী</TableCell>
                <TableCell>অবস্থা</TableCell>
                <TableCell align="right">কার্যক্রম</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {requests && requests.length === 0 && (
                <TableRow><TableCell colSpan={6} align="center">কোনো অনুরোধ নেই</TableCell></TableRow>
              )}
              {(requests || []).map((r) => (
                <TableRow key={r.approval_uuid}>
                  <TableCell>{kindLabel(r.kind)}</TableCell>
                  <TableCell>
                    {r.subject_number && <Typography variant="body2" fontWeight={600}>{r.subject_number}</Typography>}
                    {r.summary && <Typography variant="body2" color="text.secondary">{r.summary}</Typography>}
                  </TableCell>
                  <TableCell align="right">{money(r.amount)}</TableCell>
                  <TableCell>
                    <Typography variant="body2">{r.requested_by_name || '—'}</Typography>
                    <Typography variant="caption" color="text.secondary">{String(r.requested_at || '').slice(0, 10)}</Typography>
                  </TableCell>
                  <TableCell>
                    <Chip size="small" color={statusColor(r.status)} label={statusLabel(r.status)} />
                    {r.decided_by_name && <Typography variant="caption" display="block">{r.decided_by_name}</Typography>}
                    {r.decision_note && <Typography variant="caption" display="block" color="text.secondary">{r.decision_note}</Typography>}
                  </TableCell>
                  <TableCell align="right">
                    {canDecide(r, rules, member) && (
                      <Stack direction="row" spacing={1} justifyContent="flex-end">
                        {Object.entries(ACTIONS).map(([action, a]) => (
                          <Button key={action} size="small" variant="outlined" color={a.color} onClick={() => open(r, action)}>
                            {a.label}
                          </Button>
                        ))}
                      </Stack>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {deciding && (
        <Dialog open onClose={() => setDeciding(null)} maxWidth="xs" fullWidth>
          <DialogTitle>
            {kindLabel(deciding.request.kind)} {deciding.request.subject_number || ''}: {money(deciding.request.amount)}
          </DialogTitle>
          <DialogContent>
            {decideError && <Alert severity="error" sx={{ mb: 2 }}>{decideError}</Alert>}
            <TextField
              fullWidth
              multiline
              minRows={2}
              margin="dense"
              label="মন্তব্য (ঐচ্ছিক)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              inputProps={{ maxLength: 1000 }}
            />
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setDeciding(null)}>ফিরে যান</Button>
            <Button variant="contained" color={ACTIONS[deciding.action].color} onClick={decide} disabled={saving}>
              {ACTIONS[deciding.action].label}
            </Button>
          </DialogActions>
        </Dialog>
      )}
    </Box>
  );
};

export default ApprovalsPage;
