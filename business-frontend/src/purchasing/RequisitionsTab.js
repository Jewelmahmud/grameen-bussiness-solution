import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Chip, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography,
} from '@mui/material';
import { Add as AddIcon } from '@mui/icons-material';
import { catalogApi, inventoryApi, purchasingApi } from '../services/ErpApiService';
import { apiMessage } from './purchaseData';
import { REQUISITION_STATUS, quantityText } from './documentData';
import NewRequisitionDialog from './NewRequisitionDialog';
import RequisitionDialog from './RequisitionDialog';
import { orderedMessage } from '../approvals/approvalData';
import ListExportButtons from '../components/ListExportButtons';
import { formatDate } from '../utils/format';

/** Requisitions and the order come from purchasing, warehouses from inventory, products from the catalog. */
export const defaultRequisitionApi = {
  ...purchasingApi,
  listWarehouses: inventoryApi.listWarehouses,
  listProducts: catalogApi.listProducts,
};

const COLUMNS = [
  { label: 'নম্বর', value: (r) => r.requisition_number },
  { label: 'কে চাইলেন', value: (r) => r.requested_by_name || '' },
  { label: 'কবে দরকার', value: (r) => r.needed_by || '', text: (r) => formatDate(r.needed_by) },
  { label: 'পণ্য', value: (r) => Number(r.item_count || 0), text: (r) => quantityText(r.item_count) },
  { label: 'অবস্থা', value: (r) => REQUISITION_STATUS[r.status]?.label || r.status || '' },
  { label: 'ক্রয় আদেশ', value: (r) => r.po_number || '' },
];

/** Requests to buy: ask, decide, and turn an approved one into a purchase order. */
const RequisitionsTab = ({ api = defaultRequisitionApi, onOrdered }) => {
  const [rows, setRows] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [creating, setCreating] = useState(false);
  const [openUuid, setOpenUuid] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const data = await api.listRequisitions();
      setRows(Array.isArray(data) ? data : []);
      setLoaded(true);
    } catch (e) {
      setRows([]);
      setLoaded(false);
      setError(apiMessage(e, 'চাহিদাপত্রের তালিকা লোড করা যায়নি'));
    }
  }, [api]);

  useEffect(() => { load(); }, [load]);

  const done = (message) => { setNotice(message); load(); };

  return (
    <Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2} sx={{ mb: 2 }}>
        <Typography variant="body2" color="text.secondary">কোন পণ্য লাগবে তা জানান; অনুমোদনের পর সেখান থেকেই ক্রয় আদেশ হবে।</Typography>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <ListExportButtons title="চাহিদাপত্র" filename="requisitions" columns={COLUMNS} rows={rows} />
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setCreating(true)}>নতুন চাহিদাপত্র</Button>
        </Stack>
      </Stack>
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>নম্বর</TableCell><TableCell>কে চাইলেন</TableCell><TableCell>কবে দরকার</TableCell>
              <TableCell align="right">পণ্য</TableCell><TableCell>অবস্থা</TableCell><TableCell>ক্রয় আদেশ</TableCell><TableCell />
            </TableRow>
          </TableHead>
          <TableBody>
            {loaded && rows.length === 0 && <TableRow><TableCell colSpan={7} align="center">কোনো চাহিদাপত্র নেই</TableCell></TableRow>}
            {rows.map((r) => (
              <TableRow key={r.requisition_uuid} hover>
                <TableCell>{r.requisition_number}</TableCell>
                <TableCell>{r.requested_by_name || '—'}</TableCell>
                <TableCell>{formatDate(r.needed_by) || '—'}</TableCell>
                <TableCell align="right">{quantityText(r.item_count)}</TableCell>
                <TableCell>
                  <Chip size="small" color={REQUISITION_STATUS[r.status]?.color} label={REQUISITION_STATUS[r.status]?.label || r.status} />
                </TableCell>
                <TableCell>{r.po_number || '—'}</TableCell>
                <TableCell align="right">
                  <Button size="small" aria-label={`দেখুন: ${r.requisition_number}`} onClick={() => setOpenUuid(r.requisition_uuid)}>দেখুন</Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <NewRequisitionDialog open={creating} api={api} onClose={() => setCreating(false)}
        onCreated={(made) => { setCreating(false); done(`চাহিদাপত্র পাঠানো হয়েছে${made?.requisition_number ? ` (${made.requisition_number})` : ''}`); }} />
      <RequisitionDialog requisitionUuid={openUuid} api={api} onClose={() => setOpenUuid(null)}
        onDecided={(message) => { setOpenUuid(null); done(message); }}
        onOrdered={(result) => {
          setOpenUuid(null);
          done(orderedMessage(result));
          if (onOrdered) onOrdered();
        }} />
    </Box>
  );
};

export default RequisitionsTab;
