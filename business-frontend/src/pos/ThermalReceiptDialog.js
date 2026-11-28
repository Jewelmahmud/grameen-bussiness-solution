import React, { useEffect, useState } from 'react';
import {
  Box, Button, Dialog, DialogActions, DialogContent, DialogTitle,
  Divider, Paper, Stack, ToggleButton, ToggleButtonGroup, Typography,
} from '@mui/material';
import { Print as PrintIcon, ReceiptLong as ReceiptIcon } from '@mui/icons-material';
import {
  RECEIPT_PROFILES,
  buildThermalReceiptHtml,
  getStoredReceiptProfile,
  printHtmlDocument,
  saveReceiptProfile,
} from './thermalReceipt';
import { formatMoney } from '../utils/format';

const money = (n) => formatMoney(n, { decimals: 2 });

const ThermalReceiptDialog = ({
  open,
  receipt,
  businessId,
  onPrintHtml = printHtmlDocument,
  onClose,
}) => {
  const [profileId, setProfileId] = useState(() => getStoredReceiptProfile(businessId));

  useEffect(() => {
    setProfileId(getStoredReceiptProfile(businessId));
  }, [businessId]);

  if (!receipt) return null;

  const profile = RECEIPT_PROFILES[profileId] || RECEIPT_PROFILES['80mm'];
  const previewWidth = profile.id === '58mm' ? 240 : 320;

  const handleProfileChange = (_e, next) => {
    if (!next) return;
    setProfileId(saveReceiptProfile(businessId, next));
  };

  const handlePrint = () => {
    const html = buildThermalReceiptHtml(receipt, profileId);
    onPrintHtml(html);
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth disableScrollLock>
      <DialogTitle>
        <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1}>
          <Stack direction="row" alignItems="center" spacing={1}>
            <ReceiptIcon color="primary" />
            <Typography variant="h6" fontWeight={700}>থার্মাল রসিদ প্রিভিউ</Typography>
          </Stack>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={profileId}
            onChange={handleProfileChange}
            aria-label="পেপার সাইজ"
          >
            {Object.values(RECEIPT_PROFILES).map((p) => (
              <ToggleButton key={p.id} value={p.id}>
                {p.label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Stack>
      </DialogTitle>

      <DialogContent dividers sx={{ bgcolor: 'grey.100', display: 'flex', justifyContent: 'center', py: 3 }}>
        <Paper
          elevation={3}
          sx={{
            width: previewWidth,
            p: 2,
            bgcolor: '#fff',
            color: '#111',
            fontFamily: "'Noto Sans Bengali', 'Courier New', monospace",
            fontSize: profile.id === '58mm' ? '0.75rem' : '0.85rem',
            transition: 'width 0.2s ease',
          }}
        >
          <Box textAlign="center" mb={1}>
            <Typography variant="subtitle1" fontWeight={700} sx={{ fontFamily: 'inherit', lineHeight: 1.2 }}>
              {receipt.businessName}
            </Typography>
            {receipt.businessAddress && (
              <Typography variant="caption" display="block" sx={{ fontFamily: 'inherit' }}>
                {receipt.businessAddress}
              </Typography>
            )}
            {receipt.businessPhone && (
              <Typography variant="caption" display="block" sx={{ fontFamily: 'inherit' }}>
                ফোন: {receipt.businessPhone}
              </Typography>
            )}
            {receipt.headerNote && (
              <Typography variant="caption" display="block" sx={{ fontFamily: 'inherit', whiteSpace: 'pre-line' }}>
                {receipt.headerNote}
              </Typography>
            )}
          </Box>

          <Divider sx={{ borderStyle: 'dashed', my: 1 }} />

          <Stack spacing={0.25} mb={1}>
            <Box display="flex" justifyContent="space-between">
              <span>রসিদ নং:</span>
              <strong>{receipt.orderNumber}</strong>
            </Box>
            {receipt.createdAt && (
              <Box display="flex" justifyContent="space-between">
                <span>তারিখ:</span>
                <span>{receipt.createdAt}</span>
              </Box>
            )}
            {receipt.customerName && (
              <Box display="flex" justifyContent="space-between">
                <span>গ্রাহক:</span>
                <span>{receipt.customerName}</span>
              </Box>
            )}
          </Stack>

          <Divider sx={{ borderStyle: 'dashed', my: 1 }} />

          <Stack spacing={0.75}>
            {(receipt.items || []).map((item, idx) => (
              <Box key={item.id || idx}>
                <Box display="flex" justifyContent="space-between" gap={1}>
                  <Box sx={{ minWidth: 0 }}>
                    <Box fontWeight={600} sx={{ wordBreak: 'break-word' }}>{item.name}</Box>
                    <Box sx={{ fontSize: '0.75em', color: 'text.secondary' }}>
                      {item.quantity} × {money(item.price)}
                    </Box>
                    {item.serials && item.serials.length > 0 && (
                      <Box sx={{ fontSize: '0.72em', color: 'text.secondary' }}>
                        S/N: {item.serials.join(', ')}
                      </Box>
                    )}
                  </Box>
                  <Box sx={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{money(item.lineTotal)}</Box>
                </Box>
              </Box>
            ))}
          </Stack>

          <Divider sx={{ borderStyle: 'dashed', my: 1 }} />

          <Stack spacing={0.3}>
            <Box display="flex" justifyContent="space-between">
              <span>উপ-মোট:</span>
              <span>{money(receipt.subtotal)}</span>
            </Box>
            {receipt.discount > 0 && (
              <Box display="flex" justifyContent="space-between">
                <span>ছাড়:</span>
                <span>-{money(receipt.discount)}</span>
              </Box>
            )}
            {receipt.tax > 0 && (
              <Box display="flex" justifyContent="space-between">
                <span>ভ্যাট/কর:</span>
                <span>{money(receipt.tax)}</span>
              </Box>
            )}
            <Box display="flex" justifyContent="space-between" fontWeight={700} fontSize="1.05em" pt={0.5}>
              <span>সর্বমোট:</span>
              <span>{money(receipt.total)}</span>
            </Box>
          </Stack>

          <Divider sx={{ borderStyle: 'dashed', my: 1 }} />

          <Box display="flex" justifyContent="space-between">
            <span>পেমেন্ট:</span>
            <strong>{receipt.paymentLabel}</strong>
          </Box>
          {receipt.splitBreakdown && receipt.splitBreakdown.length > 0 && (
            <Stack spacing={0.2} pl={1} mt={0.5}>
              {receipt.splitBreakdown.map((s, idx) => (
                <Box key={idx} display="flex" justifyContent="space-between" fontSize="0.85em">
                  <span>{s.label}</span>
                  <span>{money(s.amount)}</span>
                </Box>
              ))}
            </Stack>
          )}

          <Divider sx={{ borderStyle: 'dashed', my: 1 }} />
          <Typography variant="caption" display="block" textAlign="center" sx={{ fontFamily: 'inherit', whiteSpace: 'pre-line' }}>
            {receipt.footerNote}
          </Typography>
        </Paper>
      </DialogContent>

      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose}>বন্ধ করুন</Button>
        <Button variant="contained" startIcon={<PrintIcon />} onClick={handlePrint}>
          রসিদ প্রিন্ট করুন
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default ThermalReceiptDialog;
