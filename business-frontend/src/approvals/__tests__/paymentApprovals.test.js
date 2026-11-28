import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ApprovalRulesForm from '../ApprovalRulesForm';
import { KINDS, kindLabel } from '../approvalData';
import ExpenseDialog from '../../finance/ExpenseDialog';
import PayPurchaseDialog from '../../purchasing/PayPurchaseDialog';

const queued = { queued: true, approval: { approval_uuid: 'a-1', status: 'pending' } };

it('names the two new kinds', () => {
  expect(KINDS).toEqual(['purchase_order', 'stock_adjustment', 'expense', 'supplier_payment']);
  expect([kindLabel('expense'), kindLabel('supplier_payment')]).toEqual(['খরচ', 'সরবরাহকারী পেমেন্ট']);
});

it('offers a rule card for expenses and supplier payments with what waiting means', () => {
  const rules = KINDS.map((kind) => ({ kind, enabled: false, threshold: 0, manager_can_approve: false }));
  render(<ApprovalRulesForm rules={rules} api={{}} onSaved={() => {}} />);
  expect(screen.getByRole('group', { name: 'খরচ' })).toHaveTextContent('অনুমোদন না হওয়া পর্যন্ত খরচ কোথাও লেখা হয় না');
  expect(screen.getByRole('group', { name: 'সরবরাহকারী পেমেন্ট' })).toHaveTextContent('পেমেন্ট বা অগ্রিম');
});

it('an expense that waits tells the page so', async () => {
  const api = { createExpense: jest.fn().mockResolvedValue(queued), listAccounts: jest.fn().mockResolvedValue([]) };
  const onSaved = jest.fn();
  render(<ExpenseDialog open api={api} onClose={() => {}} onSaved={onSaved} />);
  await userEvent.type(screen.getByLabelText('পরিমাণ'), '900');
  await userEvent.click(screen.getByRole('button', { name: 'খরচ যোগ করুন' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(queued));
});

it('a payment that waits tells the page so', async () => {
  const api = { payPurchaseOrder: jest.fn().mockResolvedValue(queued) };
  const onPaid = jest.fn();
  render(<PayPurchaseDialog open po={{ id: 'po-1', number: 'PO-1', total: 1000, paid: 0, payable: 1000 }} api={api} onClose={() => {}} onPaid={onPaid} />);
  await userEvent.click(screen.getByRole('button', { name: /পেমেন্ট করুন|পরিশোধ করুন/ }));
  await waitFor(() => expect(onPaid).toHaveBeenCalledWith(queued));
});
