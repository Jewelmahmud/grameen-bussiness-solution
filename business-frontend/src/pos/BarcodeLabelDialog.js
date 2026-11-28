import React, { useMemo, useState } from 'react';
import {
  Alert, Box, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle,
  FormControl, FormControlLabel, IconButton, InputLabel, MenuItem, Paper, Select,
  Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import {
  Add as AddIcon,
  Delete as DeleteIcon,
  Print as PrintIcon,
  QrCode2 as BarcodeIcon,
  ShoppingCartCheckout as CartLoadIcon,
} from '@mui/icons-material';
import {
  LABEL_PRESETS,
  buildBarcodeSheetHtml,
  expandLabelBatch,
  renderCode128Svg,
  resolveProductBarcode,
} from './barcodeLabels';
import { printHtmlDocument } from './thermalReceipt';

const bnNum = (n) => Number(n || 0).toLocaleString('bn-BD');

const BarcodeLabelDialog = ({
  open,
  products = [],
  cart = [],
  businessName = '',
  onPrintHtml = printHtmlDocument,
  onClose,
}) => {
  const [selectedProductId, setSelectedProductId] = useState('');
  const [batch, setBatch] = useState([]);
  const [presetId, setPresetId] = useState('thermal_50x25');
  const [showPrice, setShowPrice] = useState(true);
  const [showBusinessName, setShowBusinessName] = useState(true);

  const encodableProducts = useMemo(
    () => (products || []).filter((p) => Boolean(resolveProductBarcode(p))),
    [products],
  );

  const expandedLabels = useMemo(() => expandLabelBatch(batch), [batch]);
  const previewLabel = expandedLabels[0] || null;
  const previewSvg = useMemo(
    () => (previewLabel ? renderCode128Svg(previewLabel.code, { height: 34, showText: true }) : ''),
    [previewLabel],
  );

  const addProductToBatch = (product, copies = 1) => {
    if (!product || !resolveProductBarcode(product)) return;
    setBatch((prev) => {
      const idx = prev.findIndex((r) => r.product.id === product.id);
      if (idx >= 0) {
        return prev.map((r, i) => (i === idx ? { ...r, copies: Math.min(200, r.copies + copies) } : r));
      }
      return [...prev, { product, copies: Math.min(200, Math.max(1, copies)) }];
    });
  };

  const handleAddSelected = () => {
    const prod = encodableProducts.find((p) => String(p.id) === String(selectedProductId));
    if (prod) {
      addProductToBatch(prod, 1);
      setSelectedProductId('');
    }
  };

  const handleLoadFromCart = () => {
    for (const item of cart || []) {
      addProductToBatch(item, Number(item.quantity || 1));
    }
  };

  const handleCopiesChange = (productId, rawVal) => {
    const parsed = Math.floor(Number(rawVal));
    const copies = Number.isFinite(parsed) ? Math.min(200, Math.max(0, parsed)) : 0;
    setBatch((prev) => prev.map((r) => (r.product.id === productId ? { ...r, copies } : r)));
  };

  const handleRemove = (productId) => {
    setBatch((prev) => prev.filter((r) => r.product.id !== productId));
  };

  const handlePrint = () => {
    if (expandedLabels.length === 0) return;
    const html = buildBarcodeSheetHtml(expandedLabels, {
      presetId,
      businessName,
      showPrice,
      showBusinessName,
    });
    onPrintHtml(html);
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth disableScrollLock>
      <DialogTitle>
        <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1}>
          <Stack direction="row" alignItems="center" spacing={1}>
            <BarcodeIcon color="primary" />
            <Typography variant="h6" fontWeight={700}>বারকোড লেবেল ব্যাচ প্রিন্ট</Typography>
          </Stack>
          <Chip
            color={expandedLabels.length > 0 ? 'primary' : 'default'}
            label={`মোট লেবেল: ${bnNum(expandedLabels.length)}`}
          />
        </Stack>
      </DialogTitle>

      <DialogContent dividers>
        <Stack spacing={2.5}>
          {/* Product Picker & Cart Quick-Load */}
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
            <FormControl size="small" fullWidth>
              <InputLabel id="barcode-product-select-label">পণ্য নির্বাচন করুন</InputLabel>
              <Select
                labelId="barcode-product-select-label"
                label="পণ্য নির্বাচন করুন"
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
              >
                {encodableProducts.map((p) => (
                  <MenuItem key={p.id} value={String(p.id)}>
                    {p.name} ({resolveProductBarcode(p)}) — ৳{p.price}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              onClick={handleAddSelected}
              disabled={!selectedProductId}
              sx={{ whiteSpace: 'nowrap' }}
            >
              যোগ করুন
            </Button>
            {cart.length > 0 && (
              <Button
                variant="outlined"
                startIcon={<CartLoadIcon />}
                onClick={handleLoadFromCart}
                sx={{ whiteSpace: 'nowrap' }}
              >
                কার্ট থেকে যোগ করুন ({bnNum(cart.length)})
              </Button>
            )}
          </Stack>

          {/* Print Preset & Options */}
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }}>
            <FormControl size="small" sx={{ minWidth: 260 }}>
              <InputLabel id="barcode-preset-label">লেবেল সাইজ / শিট</InputLabel>
              <Select
                labelId="barcode-preset-label"
                label="লেবেল সাইজ / শিট"
                value={presetId}
                onChange={(e) => setPresetId(e.target.value)}
              >
                {Object.values(LABEL_PRESETS).map((preset) => (
                  <MenuItem key={preset.id} value={preset.id}>{preset.label}</MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControlLabel
              control={<Checkbox checked={showPrice} onChange={(e) => setShowPrice(e.target.checked)} />}
              label="দাম দেখান"
            />
            <FormControlLabel
              control={<Checkbox checked={showBusinessName} onChange={(e) => setShowBusinessName(e.target.checked)} />}
              label="দোকানের নাম দেখান"
            />
          </Stack>

          {/* Batch Table */}
          {batch.length === 0 ? (
            <Alert severity="info">
              প্রিন্ট করার জন্য উপরে থেকে পণ্য নির্বাচন করুন অথবা বর্তমান কার্টের পণ্য যোগ করুন।
            </Alert>
          ) : (
            <TableContainer component={Paper} variant="outlined">
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700 }}>পণ্য</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>বারকোড / SKU</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>দাম</TableCell>
                    <TableCell align="center" sx={{ fontWeight: 700, width: 130 }}>কপি সংখ্যা</TableCell>
                    <TableCell align="center" sx={{ fontWeight: 700, width: 64 }}>মুছুন</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {batch.map((row) => (
                    <TableRow key={row.product.id}>
                      <TableCell>{row.product.name}</TableCell>
                      <TableCell sx={{ fontFamily: 'monospace' }}>{resolveProductBarcode(row.product)}</TableCell>
                      <TableCell align="right">৳{bnNum(row.product.price)}</TableCell>
                      <TableCell align="center">
                        <TextField
                          size="small"
                          type="number"
                          value={row.copies}
                          onChange={(e) => handleCopiesChange(row.product.id, e.target.value)}
                          inputProps={{ min: 0, max: 200, 'aria-label': `${row.product.name} কপি` }}
                          sx={{ width: 90 }}
                        />
                      </TableCell>
                      <TableCell align="center">
                        <IconButton size="small" color="error" onClick={() => handleRemove(row.product.id)}>
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}

          {/* Live Single-Label Preview */}
          {previewLabel && (
            <Paper variant="outlined" sx={{ p: 2, bgcolor: 'grey.50', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <Typography variant="caption" color="text.secondary" sx={{ mb: 1 }}>
                নমুনা লেবেল প্রিভিউ ({LABEL_PRESETS[presetId]?.label})
              </Typography>
              <Paper
                elevation={1}
                sx={{
                  width: 220,
                  p: 1.25,
                  bgcolor: '#fff',
                  textAlign: 'center',
                  border: '1px dashed',
                  borderColor: 'grey.400',
                }}
              >
                {showBusinessName && businessName && (
                  <Typography variant="caption" fontWeight={700} display="block" noWrap>
                    {businessName}
                  </Typography>
                )}
                <Typography variant="caption" fontWeight={600} display="block" noWrap>
                  {previewLabel.name}
                </Typography>
                <Box
                  sx={{ my: 0.5 }}
                  dangerouslySetInnerHTML={{ __html: previewSvg }}
                />
                {showPrice && (
                  <Typography variant="body2" fontWeight={700}>
                    ৳{bnNum(previewLabel.price)}
                  </Typography>
                )}
              </Paper>
            </Paper>
          )}
        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose}>বন্ধ করুন</Button>
        <Button
          variant="contained"
          startIcon={<PrintIcon />}
          disabled={expandedLabels.length === 0}
          onClick={handlePrint}
        >
          লেবেল প্রিন্ট করুন ({bnNum(expandedLabels.length)})
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default BarcodeLabelDialog;
