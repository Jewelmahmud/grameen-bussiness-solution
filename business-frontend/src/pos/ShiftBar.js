import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle,
  List, ListItem, ListItemText, Paper, Stack, TextField, Typography,
} from '@mui/material';
import {
  PauseCircleOutline as HoldIcon,
  RestorePage as RecallIcon,
  LockOpen as OpenShiftIcon,
  Assessment as ZReportIcon,
} from '@mui/icons-material';
import { posApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { holdBill, listHeldBills, removeHeldBill } from './heldBills';
import ZReportDialog from './ZReportDialog';
import { formatMoney } from '../utils/format';

const bnNum = (n) => Number(n || 0).toLocaleString('bn-BD');

/** Top bar inside Web POS for Shift open/close + Z-Report + Held Bills hold/recall. */
const ShiftBar = ({
  api = posApi,
  businessId,
  cart = [],
  discountAmount = 0,
  onRecallCart,
  onHoldClear,
}) => {
  const [session, setSession] = useState(null);
  const [held, setHeld] = useState(() => listHeldBills(businessId));
  const [openDlg, setOpenDlg] = useState(false);
  const [heldDlg, setHeldDlg] = useState(false);
  const [zDlg, setZDlg] = useState(false);
  const [openingCash, setOpeningCash] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const loadSession = useCallback(async () => {
    try {
      const s = await api.getCurrentSession();
      setSession(s && s.session_uuid ? s : null);
    } catch {
      setSession(null);
    }
  }, [api]);

  useEffect(() => {
    loadSession();
    setHeld(listHeldBills(businessId));
  }, [loadSession, businessId]);

  const handleOpenShift = async () => {
    const val = Number(openingCash || 0);
    if (!Number.isFinite(val) || val < 0) {
      setError('প্রারম্ভিক নগদ ব্যালেন্স সঠিক নয়');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await api.openSession({ opening_balance: val });
      setOpenDlg(false);
      await loadSession();
    } catch (e) {
      setError(apiMessage(e, 'শিফট চালু করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  const handleHoldCurrent = () => {
    if (!cart.length) return;
    holdBill(businessId, { cart, discountAmount });
    setHeld(listHeldBills(businessId));
    if (onHoldClear) onHoldClear();
  };

  const handleRecall = (bill) => {
    removeHeldBill(businessId, bill.holdId);
    setHeld(listHeldBills(businessId));
    setHeldDlg(false);
    if (onRecallCart) onRecallCart(bill);
  };

  return (
    <Paper variant="outlined" sx={{ p: 1.5, mb: 2, borderRadius: 2 }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1}>
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
          {session ? (
            <Chip color="success" size="small" label={`শিফট চালু · ${session.session_number}`} />
          ) : (
            <Chip color="default" size="small" label="শিফট বন্ধ" />
          )}
          {session?.warehouse_name && (
            <Typography variant="caption" color="text.secondary">{session.warehouse_name}</Typography>
          )}
        </Stack>

        <Stack direction="row" spacing={1} flexWrap="wrap">
          <Button size="small" variant="outlined" startIcon={<HoldIcon />} onClick={handleHoldCurrent} disabled={!cart.length}>
            হোল্ড করুন
          </Button>
          <Button size="small" variant="outlined" startIcon={<RecallIcon />} onClick={() => setHeldDlg(true)}>
            {`হোল্ড বিল (${bnNum(held.length)})`}
          </Button>
          {!session ? (
            <Button size="small" variant="contained" startIcon={<OpenShiftIcon />} onClick={() => { setOpeningCash(''); setError(''); setOpenDlg(true); }}>
              শিফট খুলুন
            </Button>
          ) : (
            <Button size="small" variant="contained" color="secondary" startIcon={<ZReportIcon />} onClick={() => setZDlg(true)}>
              Z-রিপোর্ট / শিফট বন্ধ
            </Button>
          )}
        </Stack>
      </Stack>

      <Dialog open={openDlg} onClose={() => setOpenDlg(false)} maxWidth="xs" fullWidth>
        <DialogTitle>নতুন পিওএস শিফট খুলুন</DialogTitle>
        <DialogContent dividers>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          <TextField
            fullWidth
            type="number"
            label="প্রারম্ভিক নগদ (৳)"
            value={openingCash}
            onChange={(e) => setOpeningCash(e.target.value)}
            inputProps={{ min: 0, step: 'any' }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpenDlg(false)}>বাতিল</Button>
          <Button variant="contained" onClick={handleOpenShift} disabled={saving}>চালু করুন</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={heldDlg} onClose={() => setHeldDlg(false)} maxWidth="sm" fullWidth>
        <DialogTitle>হোল্ড করা বিল ({bnNum(held.length)})</DialogTitle>
        <DialogContent dividers>
          {held.length === 0 ? (
            <Typography variant="body2" color="text.secondary">কোনো হোল্ড বিল নেই</Typography>
          ) : (
            <List dense>
              {held.map((b) => (
                <ListItem
                  key={b.holdId}
                  secondaryAction={
                    <Stack direction="row" spacing={1}>
                      <Button size="small" variant="contained" onClick={() => handleRecall(b)}>পুনরুদ্ধার</Button>
                      <Button size="small" color="error" onClick={() => setHeld(removeHeldBill(businessId, b.holdId))}>মুছুন</Button>
                    </Stack>
                  }
                >
                  <ListItemText
                    primary={`${b.note} (${b.itemCount} টি আইটেম)`}
                    secondary={`মোট: ${formatMoney(Number(b.subtotal || 0))}`}
                  />
                </ListItem>
              ))}
            </List>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setHeldDlg(false)}>বন্ধ করুন</Button>
        </DialogActions>
      </Dialog>

      <ZReportDialog
        open={zDlg}
        sessionUuid={session?.session_uuid}
        api={api}
        onClose={() => setZDlg(false)}
        onClosed={() => { setZDlg(false); loadSession(); }}
      />
    </Paper>
  );
};

export default ShiftBar;
