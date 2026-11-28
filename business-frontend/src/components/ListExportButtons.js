import React, { useState } from 'react';
import { Alert, Button, Stack } from '@mui/material';
import { Download as DownloadIcon, Print as PrintIcon } from '@mui/icons-material';
import { printReportAsPdf } from '../utils/printReport';
import { downloadCsv } from '../utils/csvExport';

/**
 * Print (or save as PDF) and CSV for the rows a list shows.
 * columns: [{ label, value(row), text?(row) }] — `value` goes into the CSV, `text` (else `value`) on paper.
 */
const ListExportButtons = ({
  title, subtitle = '', filename, columns, rows = [], print = printReportAsPdf, download = downloadCsv,
}) => {
  const [blocked, setBlocked] = useState(false);
  const empty = rows.length === 0;

  const printRows = () => {
    const opened = print({
      title,
      subtitle,
      headers: columns.map((c) => c.label),
      rows: rows.map((row) => columns.map((c) => (c.text || c.value)(row))),
    });
    setBlocked(opened === false);
  };

  return (
    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
      <Button size="small" variant="outlined" startIcon={<PrintIcon />} onClick={printRows} disabled={empty}>প্রিন্ট</Button>
      <Button size="small" variant="outlined" startIcon={<DownloadIcon />} disabled={empty}
        onClick={() => download({ filename, columns, rows })}>
        CSV
      </Button>
      {blocked && (
        <Alert severity="warning" onClose={() => setBlocked(false)} sx={{ py: 0 }}>
          ব্রাউজারের পপ-আপ বন্ধ থাকায় প্রিন্ট করা যায়নি
        </Alert>
      )}
    </Stack>
  );
};

export default ListExportButtons;
