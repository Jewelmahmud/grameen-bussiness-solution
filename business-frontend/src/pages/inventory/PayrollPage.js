import React, { useState } from 'react';
import { Box, Tab, Tabs, Typography } from '@mui/material';
import AttendanceTab from '../../hr/AttendanceTab';
import PayrollRunsTab from '../../hr/PayrollRunsTab';

/** Pay and daily attendance. Both follow the business's weekly off days and holidays. */
const PayrollPage = () => {
  const [tab, setTab] = useState('payroll');
  return (
    <Box>
      <Typography variant="h4" sx={{ fontWeight: 600, mb: 2 }}>বেতন ও উপস্থিতি</Typography>
      <Tabs value={tab} onChange={(e, value) => setTab(value)} sx={{ mb: 2 }}>
        <Tab value="payroll" label="বেতন" />
        <Tab value="attendance" label="উপস্থিতি" />
      </Tabs>
      {tab === 'payroll' ? <PayrollRunsTab /> : <AttendanceTab />}
    </Box>
  );
};

export default PayrollPage;
