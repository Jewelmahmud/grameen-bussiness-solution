import React, { useState } from 'react';
import { Box, Tab, Tabs, Typography } from '@mui/material';
import { financeApi } from '../services/ErpApiService';
import AccountsTab from './AccountsTab';
import JournalTab from './JournalTab';
import {
  AccountStatementView, BalanceSheetView, ProfitLossView, TrialBalanceView,
} from './LedgerReports';
import CashFlowView from './CashFlowView';
import AccountingControlsTab from './AccountingControlsTab';

const TABS = ['হিসাবের খাতা', 'জার্নাল', 'রেওয়ামিল', 'লাভ-ক্ষতি', 'ব্যালেন্স শিট', 'অ্যাকাউন্ট বিবরণী', 'নগদ প্রবাহ', 'ব্যাংক, চেক ও মেয়াদ'];
const STATEMENT_TAB = 5;
const CASH_FLOW_TAB = 6;
const CONTROLS_TAB = 7;

/** Accounting: chart of accounts, journal and the reports read from the ledger. */
const AccountingPage = ({ api = financeApi }) => {
  const [tab, setTab] = useState(0);
  const [statementAccount, setStatementAccount] = useState('');

  const openStatement = (accountId) => {
    setStatementAccount(accountId);
    setTab(STATEMENT_TAB);
  };

  return (
    <Box sx={{ p: { xs: 1, md: 3 } }}>
      <Typography variant="h5" fontWeight={700} sx={{ mb: 2 }}>হিসাব (অ্যাকাউন্টিং)</Typography>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" scrollButtons="auto" sx={{ mb: 2 }}>
        {TABS.map((label) => <Tab key={label} label={label} />)}
      </Tabs>
      {tab === 0 && <AccountsTab api={api} onOpenStatement={openStatement} />}
      {tab === 1 && <JournalTab api={api} />}
      {tab === 2 && <TrialBalanceView api={api} />}
      {tab === 3 && <ProfitLossView api={api} />}
      {tab === 4 && <BalanceSheetView api={api} />}
      {tab === STATEMENT_TAB && <AccountStatementView api={api} accountId={statementAccount} />}
      {tab === CASH_FLOW_TAB && <CashFlowView api={api} />}
      {tab === CONTROLS_TAB && <AccountingControlsTab api={api} />}
    </Box>
  );
};

export default AccountingPage;
