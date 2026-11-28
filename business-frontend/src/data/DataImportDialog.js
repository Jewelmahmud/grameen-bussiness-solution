import React, { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  List,
  ListItem,
  ListItemText,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import {
  CloudUpload as UploadIcon,
  Download as DownloadIcon,
} from '@mui/icons-material';
import { dataApi } from './dataApi';
import { IMPORT_TYPES, downloadImportTemplate } from './importTemplates';

const IMPORTER_KEY = {
  products: 'importProducts',
  customers: 'importCustomers',
  opening_stock: 'importOpeningStock',
};

const toBanglaCount = (n) => Number(n || 0).toLocaleString('bn-BD');

/**
 * 3-tab bulk CSV import dialog (Products, Customers, Opening Stock) with
 * template download, dry-run validation preview, and atomic import feedback.
 */
const DataImportDialog = ({ open, onClose, dataService = dataApi, onImported }) => {
  const [activeType, setActiveType] = useState('products');
  const [csvText, setCsvText] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const handleTabChange = (event, nextType) => {
    setActiveType(nextType);
    setPreview(null);
    setResult(null);
    setError('');
  };

  const handleFileChange = (event) => {
    const file = event.target.files?.[0] || null;
    setSelectedFile(file);
    setPreview(null);
    setResult(null);
    setError('');
  };

  const runAction = async (dryRun) => {
    setBusy(true);
    setError('');
    try {
      const fn = dataService[IMPORTER_KEY[activeType]];
      const payload = selectedFile ? { file: selectedFile, dryRun } : { csvText, dryRun };
      const res = await fn(payload);
      if (dryRun) {
        setPreview(res);
        setResult(null);
      } else {
        setResult(res);
        setPreview(null);
        if (onImported) onImported(res);
      }
    } catch (e) {
      setError(e?.response?.data?.message || 'ইমপোর্ট প্রক্রিয়া ব্যর্থ হয়েছে');
    } finally {
      setBusy(false);
    }
  };

  const hasInput = Boolean(selectedFile || csvText.trim());

  return (
    <Dialog open={open} onClose={() => !busy && onClose()} maxWidth="md" fullWidth>
      <DialogTitle>ডাটা ইমপোর্ট করুন (CSV / Excel)</DialogTitle>
      <DialogContent dividers>
        <Tabs value={activeType} onChange={handleTabChange} sx={{ mb: 2 }}>
          {IMPORT_TYPES.map((t) => (
            <Tab key={t.id} value={t.id} label={t.label} />
          ))}
        </Tabs>

        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1, mb: 2 }}>
          <Button
            size="small"
            variant="outlined"
            startIcon={<DownloadIcon />}
            onClick={() => downloadImportTemplate(activeType)}
          >
            নমুনা টেমপ্লেট ডাউনলোড
          </Button>
          <Button size="small" variant="outlined" component="label" startIcon={<UploadIcon />}>
            {selectedFile ? selectedFile.name : 'CSV ফাইল নির্বাচন'}
            <input type="file" hidden accept=".csv,text/csv" onChange={handleFileChange} />
          </Button>
        </Box>

        <TextField
          label="CSV ডাটা পেস্ট করুন"
          multiline
          minRows={5}
          fullWidth
          value={csvText}
          onChange={(e) => {
            setCsvText(e.target.value);
            setSelectedFile(null);
            setPreview(null);
            setResult(null);
          }}
          placeholder="name,sku,selling_price,cost_price"
        />

        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}

        {preview && (
          <Box sx={{ mt: 2 }}>
            <Alert severity={preview.errorCount > 0 ? 'warning' : 'success'}>
              {`${toBanglaCount(preview.validCount)}টি সঠিক সারি পাওয়া গেছে এবং ${toBanglaCount(preview.errorCount)}টি সারিতে ত্রুটি আছে।`}
            </Alert>
            {Array.isArray(preview.errors) && preview.errors.length > 0 && (
              <List dense sx={{ maxHeight: 160, overflow: 'auto' }}>
                {preview.errors.map((err, idx) => (
                  <ListItem key={`${err.row}-${idx}`}>
                    <ListItemText primary={`সারি ${err.row}: ${err.message}`} />
                  </ListItem>
                ))}
              </List>
            )}
          </Box>
        )}

        {result && (
          <Box sx={{ mt: 2 }}>
            <Alert severity="success">
              {`${toBanglaCount(result.imported)}টি সারি সফলভাবে ইমপোর্ট হয়েছে (এড়ানো হয়েছে: ${toBanglaCount(result.skipped)}টি)।`}
            </Alert>
            {Array.isArray(result.errors) && result.errors.length > 0 && (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                {result.errors.map((err) => `সারি ${err.row}: ${err.message}`).join(' • ')}
              </Typography>
            )}
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>বন্ধ করুন</Button>
        <Button
          variant="outlined"
          disabled={!hasInput || busy}
          onClick={() => runAction(true)}
          startIcon={busy ? <CircularProgress size={16} /> : null}
        >
          যাচাই করুন
        </Button>
        <Button
          variant="contained"
          disabled={!hasInput || busy}
          onClick={() => runAction(false)}
          startIcon={busy ? <CircularProgress size={16} color="inherit" /> : null}
        >
          ইমপোর্ট করুন
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default DataImportDialog;
