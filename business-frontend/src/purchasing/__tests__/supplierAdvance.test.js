import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SupplierAdvanceDialog from '../SupplierAdvanceDialog';
import ApplyAdvancePanel from '../ApplyAdvancePanel';
import SupplierPayablesTab from '../SupplierPayablesTab';
import { purchasingApi } from '../../services/ErpApiService';

const S = '88888888-8888-4888-8888-888888888888';
const PO = '66666666-6666-4666-8666-666666666666';
const suppliers = { items: [{ supplier_uuid: S, name: 'করিম ট্রেডার্স' }], total: 1 };

describe('purchasingApi', () => {
  it('has the advance calls the screens use', () => {
    ['getSupplierAdvances', 'paySupplierAdvance', 'applyAdvance', 'listSuppliers'].forEach((fn) => {
      expect(typeof purchasingApi[fn]).toBe('function');
    });
  });
});

describe('SupplierAdvanceDialog', () => {
  it('pays an advance to the chosen supplier', async () => {
    const api = {
      listSuppliers: jest.fn().mockResolvedValue(suppliers),
      paySupplierAdvance: jest.fn().mockResolvedValue({ payment_number: 'PAY-1', advance_balance: 500 }),
    };
    const onSaved = jest.fn();
    render(<SupplierAdvanceDialog open api={api} onClose={() => {}} onSaved={onSaved} />);
    await screen.findByRole('option', { name: 'করিম ট্রেডার্স' });
    expect(screen.getByRole('button', { name: 'অগ্রিম দিন' })).toBeDisabled();
    await userEvent.selectOptions(screen.getByLabelText('সরবরাহকারী'), S);
    await userEvent.type(screen.getByLabelText('পরিমাণ'), '500');
    await userEvent.click(screen.getByRole('button', { name: 'অগ্রিম দিন' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.paySupplierAdvance).toHaveBeenCalledWith(S, { amount: 500, method: 'cash' });
  });

  it('shows the server message when refused', async () => {
    const api = {
      listSuppliers: jest.fn().mockResolvedValue(suppliers),
      paySupplierAdvance: jest.fn().mockRejectedValue({ response: { data: { message: 'সরবরাহকারী পাওয়া যায়নি' } } }),
    };
    render(<SupplierAdvanceDialog open api={api} onClose={() => {}} onSaved={() => {}} />);
    await screen.findByRole('option', { name: 'করিম ট্রেডার্স' });
    await userEvent.selectOptions(screen.getByLabelText('সরবরাহকারী'), S);
    await userEvent.type(screen.getByLabelText('পরিমাণ'), '5');
    await userEvent.click(screen.getByRole('button', { name: 'অগ্রিম দিন' }));
    expect(await screen.findByText('সরবরাহকারী পাওয়া যায়নি')).toBeInTheDocument();
  });
});

describe('ApplyAdvancePanel', () => {
  const order = { id: PO, supplierId: S, payable: 200 };
  it('offers the smaller of advance and payable, then reports back', async () => {
    const api = {
      getSupplierAdvances: jest.fn().mockResolvedValue({ advance_balance: 500, advances: [] }),
      applyAdvance: jest.fn().mockResolvedValue({ applied: 200 }),
    };
    const onApplied = jest.fn();
    render(<ApplyAdvancePanel order={order} api={api} onApplied={onApplied} />);
    await userEvent.click(await screen.findByRole('button', { name: /অগ্রিম থেকে সমন্বয়/ }));
    await waitFor(() => expect(onApplied).toHaveBeenCalledWith({ applied: 200 }));
    expect(api.applyAdvance).toHaveBeenCalledWith(PO, { amount: 200 });
  });

  it('shows nothing when there is no advance or nothing owed', async () => {
    const api = { getSupplierAdvances: jest.fn().mockResolvedValue({ advance_balance: 0 }) };
    const { rerender } = render(<ApplyAdvancePanel order={order} api={api} onApplied={() => {}} />);
    await waitFor(() => expect(api.getSupplierAdvances).toHaveBeenCalled());
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    rerender(<ApplyAdvancePanel order={{ ...order, payable: 0 }} api={api} onApplied={() => {}} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(api.getSupplierAdvances).toHaveBeenCalledTimes(1);
  });
});

describe('SupplierPayablesTab advances', () => {
  it('shows the advance column and opens the pay-advance dialog', async () => {
    const api = {
      getSupplierBalances: jest.fn().mockResolvedValue({
        items: [{ supplier_uuid: S, name: 'করিম ট্রেডার্স', total: 0, advance: 380, current: 0 }],
        totals: { count: 1, total: 0, advance: 380 },
      }),
      listSuppliers: jest.fn().mockResolvedValue(suppliers),
    };
    render(<SupplierPayablesTab api={api} />);
    await screen.findByText('করিম ট্রেডার্স');
    expect(screen.getByRole('columnheader', { name: 'অগ্রিম' })).toBeInTheDocument();
    expect(screen.getByTestId('payables-advance').textContent).toMatch(/৩৮০|380/);
    await userEvent.click(screen.getByRole('button', { name: 'সরবরাহকারীকে অগ্রিম' }));
    expect(await screen.findByLabelText('সরবরাহকারী')).toBeInTheDocument();
  });
});
