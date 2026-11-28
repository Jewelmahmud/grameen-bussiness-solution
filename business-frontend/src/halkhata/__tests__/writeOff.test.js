import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { financeApi } from '../../services/ErpApiService';
import { buildWriteOffPayload, eventLabel, writeOffProblem } from '../halkhataData';
import WriteOffDialog from '../WriteOffDialog';

describe('Customer due write-off helpers & WriteOffDialog', () => {
  it('validates amount, due, and reason and builds the API payload', () => {
    expect(writeOffProblem({ amount: 0, due: 100, reason: 'x' })).toBeTruthy();
    expect(writeOffProblem({ amount: 150, due: 100, reason: 'x' })).toMatch(/বেশি/);
    expect(writeOffProblem({ amount: 50, due: 100, reason: '' })).toMatch(/কারণ/);
    expect(writeOffProblem({ amount: 50, due: 100, reason: 'গ্রাহক পলাতক' })).toBeNull();
    expect(buildWriteOffPayload({ customerId: 'c-1', amount: '40.456', reason: ' পলাতক ', date: '2026-11-28' }))
      .toEqual({ customer_uuid: 'c-1', amount: 40.46, reason: 'পলাতক', payment_date: '2026-11-28' });
    expect(eventLabel('writeoff')).toBe('মওকুফ (অনাদায়ী)');
    expect(typeof financeApi.writeOffDue).toBe('function');
  });

  it('WriteOffDialog submits reason + amount and calls onSaved', async () => {
    const api = {
      writeOffDue: jest.fn().mockResolvedValue({
        payment_number: 'PAY-202611-0099', amount: 40, previous_due: 100, new_due: 60,
      }),
    };
    const onSaved = jest.fn();

    render(
      <WriteOffDialog
        customer={{ id: 'c-1', name: 'করিম', phone: '01711000111', due: 100 }}
        api={api}
        onClose={() => {}}
        onSaved={onSaved}
      />,
    );

    const dialog = await screen.findByRole('dialog');
    const amountInput = within(dialog).getByLabelText(/মওকুফের পরিমাণ/);
    await userEvent.clear(amountInput);
    await userEvent.type(amountInput, '40');
    await userEvent.type(within(dialog).getByLabelText(/মওকুফের কারণ/), 'গ্রাহক পলাতক');
    await userEvent.click(within(dialog).getByRole('button', { name: /মওকুফ নিশ্চিত করুন/ }));

    await waitFor(() => expect(api.writeOffDue).toHaveBeenCalledWith(expect.objectContaining({
      customer_uuid: 'c-1',
      amount: 40,
      reason: 'গ্রাহক পলাতক',
    })));
    expect(onSaved).toHaveBeenCalled();
  });
});
