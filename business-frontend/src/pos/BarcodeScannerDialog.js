import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Box,
  Button,
  IconButton,
  TextField,
  Alert,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Typography,
  Stack,
  CircularProgress,
} from '@mui/material';
import {
  Close as CloseIcon,
  QrCodeScanner as ScannerIcon,
  Refresh as RefreshIcon,
} from '@mui/icons-material';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';

const SCANNER_ELEMENT_ID = 'pos-barcode-qr-reader';

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.CODABAR,
].filter((fmt) => fmt !== undefined);

function pickPreferredCamera(cameras) {
  if (!Array.isArray(cameras) || cameras.length === 0) return null;
  const back = cameras.find((c) => /back|rear|environment/i.test(c.label || ''));
  return (back || cameras[0]).id;
}

/**
 * Camera + manual fallback dialog for scanning 1D barcodes and QR codes in POS.
 */
export default function BarcodeScannerDialog({ open, onClose, onScan }) {
  const scannerRef = useRef(null);
  const handledRef = useRef(false);
  const [cameras, setCameras] = useState([]);
  const [selectedCameraId, setSelectedCameraId] = useState('');
  const [starting, setStarting] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [manualCode, setManualCode] = useState('');

  const stopScanner = useCallback(async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (!instance) return;
    try {
      if (instance.isScanning) {
        await instance.stop();
      }
    } catch {
      // Ignore stop errors if stream already ended
    }
    try {
      instance.clear();
    } catch {
      // Ignore clear errors
    }
  }, []);

  const handleDecoded = useCallback(
    (decodedText) => {
      if (handledRef.current) return;
      const trimmed = String(decodedText || '').trim();
      if (!trimmed) return;
      handledRef.current = true;
      stopScanner();
      if (onScan) onScan(trimmed);
      if (onClose) onClose();
    },
    [onClose, onScan, stopScanner],
  );

  const startScanner = useCallback(
    async (preferredId) => {
      setStarting(true);
      setCameraError('');
      await stopScanner();

      try {
        const available = await Html5Qrcode.getCameras();
        setCameras(available || []);
        const camId = preferredId || pickPreferredCamera(available);
        if (!camId) {
          setCameraError('কোনো ক্যামেরা পাওয়া যায়নি। নিচে কোড লিখে যোগ করুন।');
          setStarting(false);
          return;
        }
        setSelectedCameraId(camId);

        const qr = new Html5Qrcode(SCANNER_ELEMENT_ID, {
          formatsToSupport: SUPPORTED_FORMATS,
          verbose: false,
        });
        scannerRef.current = qr;

        await qr.start(
          camId,
          { fps: 10, qrbox: { width: 250, height: 180 } },
          (decodedText) => handleDecoded(decodedText),
          () => {},
        );
      } catch {
        setCameraError('ক্যামেরা চালু করা যায়নি। ব্রাউজারে ক্যামেরা অনুমতি দিন অথবা নিচে কোড লিখুন।');
      } finally {
        setStarting(false);
      }
    },
    [handleDecoded, stopScanner],
  );

  useEffect(() => {
    if (!open) {
      stopScanner();
      return undefined;
    }
    handledRef.current = false;
    setManualCode('');
    const timer = setTimeout(() => {
      startScanner('');
    }, 50);

    return () => {
      clearTimeout(timer);
      stopScanner();
    };
  }, [open, startScanner, stopScanner]);

  const handleCameraChange = (event) => {
    const nextId = event.target.value;
    setSelectedCameraId(nextId);
    startScanner(nextId);
  };

  const handleManualSubmit = (event) => {
    event.preventDefault();
    const trimmed = manualCode.trim();
    if (!trimmed) return;
    handleDecoded(trimmed);
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <ScannerIcon color="primary" />
          <Typography variant="h6" component="span" sx={{ fontWeight: 700 }}>
            বারকোড / QR কোড স্ক্যানার
          </Typography>
        </Stack>
        <IconButton onClick={onClose} aria-label="বন্ধ করুন" size="small">
          <CloseIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers>
        {cameras.length > 1 && (
          <FormControl fullWidth size="small" sx={{ mb: 2 }}>
            <InputLabel id="pos-camera-select-label">ক্যামেরা নির্বাচন করুন</InputLabel>
            <Select
              labelId="pos-camera-select-label"
              value={selectedCameraId}
              label="ক্যামেরা নির্বাচন করুন"
              onChange={handleCameraChange}
            >
              {cameras.map((cam, index) => (
                <MenuItem key={cam.id} value={cam.id}>
                  {cam.label || `ক্যামেরা ${index + 1}`}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        )}

        {cameraError && (
          <Alert
            severity="warning"
            sx={{ mb: 2 }}
            action={
              <Button
                color="inherit"
                size="small"
                startIcon={<RefreshIcon />}
                onClick={() => startScanner(selectedCameraId)}
              >
                আবার চেষ্টা করুন
              </Button>
            }
          >
            {cameraError}
          </Alert>
        )}

        <Box
          sx={{
            position: 'relative',
            minHeight: 220,
            borderRadius: 2,
            overflow: 'hidden',
            bgcolor: '#111827',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            mb: 2,
          }}
        >
          {starting && (
            <Box sx={{ position: 'absolute', zIndex: 2, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1, color: '#fff' }}>
              <CircularProgress color="inherit" size={28} />
              <Typography variant="caption">ক্যামেরা চালু হচ্ছে...</Typography>
            </Box>
          )}
          <Box id={SCANNER_ELEMENT_ID} sx={{ width: '100%' }} />
        </Box>

        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          পণ্যের বারকোড বা QR কোড ক্যামেরার সামনে ধরুন, অথবা নিচে কোডটি লিখুন:
        </Typography>

        <Box component="form" onSubmit={handleManualSubmit} sx={{ display: 'flex', gap: 1 }}>
          <TextField
            fullWidth
            size="small"
            label="বারকোড বা QR কোড লিখুন"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="যেমন: 8901234567890"
          />
          <Button type="submit" variant="contained" disabled={!manualCode.trim()}>
            যোগ করুন
          </Button>
        </Box>
      </DialogContent>

      <DialogActions>
        <Button onClick={onClose}>বন্ধ করুন</Button>
      </DialogActions>
    </Dialog>
  );
}
