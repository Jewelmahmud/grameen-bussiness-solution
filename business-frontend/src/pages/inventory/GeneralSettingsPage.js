import React, { useState } from 'react';
import { Alert, Box, Button, Card, CardContent, Grid, Snackbar, TextField, Typography } from '@mui/material';
import {
  Language as LanguageIcon,
  Backup as BackupIcon,
  CloudUpload as CloudUploadIcon,
  CloudDownload as CloudDownloadIcon,
} from '@mui/icons-material';
import { dataApi } from '../../data/dataApi';
import { EXPORT_ENTITY_OPTIONS } from '../../data/importTemplates';
import DataImportDialog from '../../data/DataImportDialog';

const native = { native: true };

const Heading = ({ icon, children }) => (
  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 3 }}>
    {icon}
    <Typography variant="h6" sx={{ fontWeight: 600 }}>{children}</Typography>
  </Box>
);

/**
 * Only settings that take effect: the language of this device, and the business's data export,
 * backup and import. Company, branding and billing live in their own settings pages.
 */
const GeneralSettingsPage = ({ dataService = dataApi }) => {
  const [language, setLanguage] = useState(() => localStorage.getItem('preferredLanguage') || 'bn');
  const [format, setFormat] = useState('csv');
  const [exportEntity, setExportEntity] = useState('products');
  const [exporting, setExporting] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const say = (message, severity = 'success') => setSnackbar({ open: true, message, severity });

  const changeLanguage = (value) => {
    setLanguage(value);
    localStorage.setItem('preferredLanguage', value);
    window.dispatchEvent(new Event('preferredLanguageChanged'));
    say('এই ডিভাইসে ভাষা সংরক্ষণ হয়েছে');
  };

  const exportData = async (asBackup) => {
    setExporting(true);
    try {
      if (asBackup || format === 'json') await dataService.exportJson();
      else await dataService.exportCsv(exportEntity);
      say('ডাটা সফলভাবে এক্সপোর্ট হয়েছে');
    } catch (error) {
      say(error?.response?.data?.message || 'ডাটা এক্সপোর্ট করতে সমস্যা হয়েছে', 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <Box>
      <Typography variant="h4" sx={{ fontWeight: 600, mb: 3 }}>জেনারেল সেটিংস</Typography>

      <Grid container spacing={3}>
        <Grid item xs={12} md={6}>
          <Card>
            <CardContent>
              <Heading icon={<LanguageIcon color="primary" />}>ভাষা</Heading>
              <TextField select fullWidth label="ভাষা" SelectProps={native} value={language}
                onChange={(e) => changeLanguage(e.target.value)}
                helperText="শুধু এই ডিভাইসের জন্য।">
                <option value="bn">বাংলা (Bengali)</option>
                <option value="en">English</option>
              </TextField>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={6}>
          <Card>
            <CardContent>
              <Heading icon={<BackupIcon color="primary" />}>ডাটা ব্যবস্থাপনা</Heading>
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <TextField select label="ডাটা এক্সপোর্ট ফরম্যাট" SelectProps={native} value={format}
                  onChange={(e) => setFormat(e.target.value)}>
                  <option value="csv">CSV</option>
                  <option value="json">JSON</option>
                </TextField>
                <TextField select label="ডাটা এক্সপোর্ট ধরন" SelectProps={native} value={exportEntity}
                  onChange={(e) => setExportEntity(e.target.value)} disabled={format === 'json'}>
                  {EXPORT_ENTITY_OPTIONS.map((opt) => <option key={opt.id} value={opt.id}>{opt.label}</option>)}
                </TextField>
                <Button variant="outlined" startIcon={<CloudDownloadIcon />} disabled={exporting} onClick={() => exportData(false)}>
                  ডাটা এক্সপোর্ট করুন
                </Button>
                <Button variant="outlined" startIcon={<BackupIcon />} disabled={exporting} onClick={() => exportData(true)}>
                  সম্পূর্ণ ব্যাকআপ (JSON)
                </Button>
                <Button variant="outlined" startIcon={<CloudUploadIcon />} onClick={() => setImportOpen(true)}>
                  ডাটা ইমপোর্ট করুন
                </Button>
              </Box>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <DataImportDialog open={importOpen} onClose={() => setImportOpen(false)} dataService={dataService} />

      <Snackbar
        open={snackbar.open}
        autoHideDuration={6000}
        onClose={() => setSnackbar((s) => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert onClose={() => setSnackbar((s) => ({ ...s, open: false }))} severity={snackbar.severity}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};

export default GeneralSettingsPage;
