import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, List, ListItem, ListItemText,
  Stack, Typography,
} from '@mui/material';
import { AttachFile as AttachIcon, Delete as DeleteIcon, Download as DownloadIcon } from '@mui/icons-material';
import { attachmentApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { formatDate, formatNumber } from '../utils/format';

/** The server's limit, checked here too so a large file is not sent at all. */
export const MAX_BYTES = 5 * 1024 * 1024;

const sizeText = (bytes) => (bytes >= 1024 * 1024
  ? `${formatNumber(bytes / (1024 * 1024), { maximumFractionDigits: 1 })} এমবি`
  : `${formatNumber(Math.max(1, Math.round((bytes || 0) / 1024)))} কেবি`);

/** Hands a downloaded file to the browser to save. */
function saveBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/** Files of one record: PDF, JPG, PNG or WebP, up to 5 MB. The server decides who may add or delete. */
const AttachmentsPanel = ({ entityType, entityUuid, api = attachmentApi, save = saveBlob }) => {
  const [files, setFiles] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(null);

  const load = useCallback(async () => {
    try {
      const list = await api.list(entityType, entityUuid);
      setFiles(Array.isArray(list) ? list : []);
    } catch (e) {
      setError(apiMessage(e, 'ফাইলের তালিকা লোড করা যায়নি'));
    }
  }, [api, entityType, entityUuid]);

  useEffect(() => { setFiles(null); setError(''); load(); }, [load]);

  const run = async (work, fallback) => {
    setBusy(true); setError('');
    try {
      await work();
    } catch (e) {
      setError(apiMessage(e, fallback));
    } finally {
      setBusy(false);
    }
  };

  const add = (event) => {
    const file = event.target.files?.[0];
    event.target.value = ''; // the same file can be chosen again
    if (!file) return;
    if (file.size > MAX_BYTES) { setError('ফাইল ৫ এমবি-র বেশি হতে পারবে না'); return; }
    run(async () => { await api.upload({ entityType, entityUuid, file }); await load(); }, 'ফাইল যোগ করা যায়নি');
  };

  const download = (f) => run(async () => save(await api.download(f.attachment_uuid), f.file_name), 'ফাইল নামানো যায়নি');

  const remove = () => {
    const f = removing;
    setRemoving(null);
    run(async () => { await api.remove(f.attachment_uuid); await load(); }, 'ফাইল মোছা যায়নি');
  };

  return (
    <Box sx={{ mt: 2 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
        <Typography variant="subtitle2">সংযুক্ত ফাইল</Typography>
        <Button component="label" size="small" variant="outlined" startIcon={<AttachIcon />} disabled={busy}>
          ফাইল যোগ করুন
          <input hidden type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" aria-label="ফাইল যোগ করুন" onChange={add} />
        </Button>
      </Stack>
      <Typography variant="caption" color="text.secondary">PDF, JPG, PNG বা WebP, সর্বোচ্চ ৫ এমবি</Typography>
      {error && <Alert severity="error" sx={{ my: 1 }} onClose={() => setError('')}>{error}</Alert>}
      {files && files.length === 0 && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>কোনো ফাইল নেই</Typography>}
      <List dense disablePadding>
        {(files || []).map((f) => (
          <ListItem key={f.attachment_uuid} disableGutters sx={{ pr: 11 }}
            secondaryAction={(
              <>
                <IconButton size="small" aria-label={`ডাউনলোড: ${f.file_name}`} disabled={busy} onClick={() => download(f)}>
                  <DownloadIcon fontSize="small" />
                </IconButton>
                <IconButton size="small" aria-label={`মুছুন: ${f.file_name}`} disabled={busy} onClick={() => setRemoving(f)}>
                  <DeleteIcon fontSize="small" />
                </IconButton>
              </>
            )}>
            <ListItemText primary={f.file_name} sx={{ wordBreak: 'break-word' }}
              secondary={[sizeText(f.size_bytes), formatDate(f.created_at)].filter(Boolean).join(' · ')} />
          </ListItem>
        ))}
      </List>
      {removing && (
        <Dialog open onClose={() => setRemoving(null)} maxWidth="xs" fullWidth>
          <DialogTitle>ফাইল মুছবেন?</DialogTitle>
          <DialogContent><Typography variant="body2">{removing.file_name} স্থায়ীভাবে মুছে যাবে।</Typography></DialogContent>
          <DialogActions>
            <Button onClick={() => setRemoving(null)}>ফিরে যান</Button>
            <Button color="error" variant="contained" onClick={remove}>ফাইল মুছুন</Button>
          </DialogActions>
        </Dialog>
      )}
    </Box>
  );
};

export default AttachmentsPanel;
