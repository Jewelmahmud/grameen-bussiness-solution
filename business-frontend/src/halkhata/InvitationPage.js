import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Chip, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography,
} from '@mui/material';
import { Add as AddIcon } from '@mui/icons-material';
import { financeApi } from '../services/ErpApiService';
import { apiMessage } from '../purchasing/purchaseData';
import { money } from './halkhataData';
import { EVENT_STATUS } from './eventData';
import EventDialog from './EventDialog';
import EventDetail from './EventDetail';

const bn = (n) => Number(n || 0).toLocaleString('bn-BD');

/** Halkhata invitations: the business's events; open one to invite, send and take attendance. */
const InvitationPage = ({ api = financeApi }) => {
  const [events, setEvents] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [openUuid, setOpenUuid] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const rows = await api.listHalkhataEvents();
      setEvents(Array.isArray(rows) ? rows : []);
      setLoaded(true);
    } catch (e) {
      setEvents([]);
      setLoaded(false);
      setError(apiMessage(e, 'হালখাতার তালিকা লোড করা যায়নি'));
    }
  }, [api]);

  useEffect(() => { if (!openUuid) load(); }, [load, openUuid]);

  return (
    <Box sx={{ p: { xs: 1, md: 3 } }}>
      {openUuid ? (
        <EventDetail eventUuid={openUuid} api={api} onBack={() => setOpenUuid(null)} />
      ) : (
        <>
          <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2} sx={{ mb: 2 }}>
            <Typography variant="h5" fontWeight={700}>হালখাতা আমন্ত্রণ</Typography>
            <Button variant="contained" startIcon={<AddIcon />} onClick={() => setCreating(true)}>নতুন হালখাতা</Button>
          </Stack>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          <TableContainer component={Paper}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>নাম</TableCell><TableCell>তারিখ</TableCell><TableCell>অবস্থা</TableCell>
                  <TableCell align="right">আমন্ত্রিত</TableCell><TableCell align="right">উপস্থিত</TableCell>
                  <TableCell align="right">আদায়</TableCell><TableCell />
                </TableRow>
              </TableHead>
              <TableBody>
                {loaded && events.length === 0 && (
                  <TableRow><TableCell colSpan={7} align="center">এখনো কোনো হালখাতা তৈরি করা হয়নি</TableCell></TableRow>
                )}
                {events.map((e) => (
                  <TableRow key={e.event_uuid}>
                    <TableCell>{e.event_name}</TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{e.event_date}</TableCell>
                    <TableCell><Chip size="small" color={EVENT_STATUS[e.status]?.color} label={EVENT_STATUS[e.status]?.label || e.status} /></TableCell>
                    <TableCell align="right">{bn(e.invited)}</TableCell>
                    <TableCell align="right">{bn(e.attended)}</TableCell>
                    <TableCell align="right">{money(e.collected)}</TableCell>
                    <TableCell align="right">
                      <Button size="small" aria-label={`খুলুন: ${e.event_name}`} onClick={() => setOpenUuid(e.event_uuid)}>খুলুন</Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      )}
      <EventDialog open={creating} api={api} onClose={() => setCreating(false)}
        onSaved={(saved) => { setCreating(false); if (saved?.event_uuid) setOpenUuid(saved.event_uuid); else load(); }} />
    </Box>
  );
};

export default InvitationPage;
