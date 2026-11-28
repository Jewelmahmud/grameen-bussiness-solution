import React from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material';
import AttachmentsPanel from './AttachmentsPanel';

/** Files of a record that has no detail screen of its own. `target`: { type, uuid, title } or null. */
const AttachmentsDialog = ({ target, onClose }) => {
  if (!target) return null;
  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth disableScrollLock>
      <DialogTitle>ফাইল: {target.title}</DialogTitle>
      <DialogContent dividers>
        <AttachmentsPanel entityType={target.type} entityUuid={target.uuid} />
      </DialogContent>
      <DialogActions><Button onClick={onClose}>বন্ধ করুন</Button></DialogActions>
    </Dialog>
  );
};

export default AttachmentsDialog;
