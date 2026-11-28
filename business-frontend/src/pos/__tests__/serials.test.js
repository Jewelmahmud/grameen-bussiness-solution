import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { linesNeedingSerials, validateSerialEntries, cartHasWarranty } from '../serials';
import SerialEntryDialog from '../SerialEntryDialog';

const IMEI = '352099001761481';
const cart = [
  { id: 'p-1', name: 'ফোন', quantity: 2, requiresSerial: true, hasWarranty: true },
  { id: 'p-2', name: 'চাল', quantity: 1, requiresSerial: false, hasWarranty: false },
  { id: 'p-3', name: 'ফ্যান', quantity: 1, requiresSerial: false, hasWarranty: true },
];

describe('linesNeedingSerials', () => {
  it('returns only lines that need a serial or IMEI', () => {
    expect(linesNeedingSerials(cart)).toEqual([{ productId: 'p-1', name: 'ফোন', quantity: 2 }]);
  });
});

describe('cartHasWarranty', () => {
  it('is true when any line has a warranty', () => {
    expect(cartHasWarranty(cart)).toBe(true);
    expect(cartHasWarranty([cart[1]])).toBe(false);
  });
});

describe('validateSerialEntries', () => {
  it('needs one entry per unit with a serial or a 15-digit IMEI', () => {
    expect(validateSerialEntries([{ serial_number: 'A' }, { imei: '35-209900-176148-1' }], 2)).toBeNull();
    expect(validateSerialEntries([{ serial_number: 'A' }], 2)).toBe('Enter a serial or IMEI for unit 2');
    expect(validateSerialEntries([{ serial_number: ' ' }], 1)).toBe('Enter a serial or IMEI for unit 1');
    expect(validateSerialEntries([{ imei: '123' }], 1)).toBe('IMEI must be 15 digits (unit 1)');
    expect(validateSerialEntries([{ imei: IMEI }, { imei: IMEI }], 2)).toBe('Same IMEI entered twice');
  });
});

describe('SerialEntryDialog', () => {
  const lines = [{ productId: 'p-1', name: 'ফোন', quantity: 2 }];

  it('shows one row per unit and confirms only when every unit is filled', async () => {
    const onConfirm = jest.fn();
    render(<SerialEntryDialog open lines={lines} askCustomer={false} onConfirm={onConfirm} onCancel={jest.fn()} />);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getAllByLabelText(/^IMEI/)).toHaveLength(2);
    const confirm = within(dialog).getByRole('button', { name: /confirm/i });
    expect(confirm).toBeDisabled();

    await userEvent.type(within(dialog).getAllByLabelText(/^IMEI/)[0], IMEI);
    expect(confirm).toBeDisabled();
    await userEvent.type(within(dialog).getAllByLabelText(/^Serial/)[1], 'SN-2');
    expect(confirm).toBeEnabled();

    await userEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledWith({
      serials: { 'p-1': [{ serial_number: '', imei: IMEI }, { serial_number: 'SN-2', imei: '' }] },
      customer: null,
    });
  });

  it('keeps typed values when the parent re-renders with an equal lines array', async () => {
    const props = { open: true, onConfirm: jest.fn(), onCancel: jest.fn() };
    const { rerender } = render(<SerialEntryDialog {...props} lines={[{ productId: 'p-1', name: 'ফোন', quantity: 1 }]} />);
    await userEvent.type(screen.getAllByLabelText(/^Serial/)[0], 'SN-1');
    rerender(<SerialEntryDialog {...props} lines={[{ productId: 'p-1', name: 'ফোন', quantity: 1 }]} />);
    expect(screen.getAllByLabelText(/^Serial/)[0]).toHaveValue('SN-1');
  });

  it('shows an IMEI error and keeps confirm disabled', async () => {
    render(<SerialEntryDialog open lines={[{ productId: 'p-1', name: 'ফোন', quantity: 1 }]} onConfirm={jest.fn()} onCancel={jest.fn()} />);
    await userEvent.type(screen.getAllByLabelText(/^IMEI/)[0], '123');
    expect(screen.getByText('IMEI must be 15 digits (unit 1)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /confirm/i })).toBeDisabled();
  });

  it('asks for the customer contact on warranty sales; phone must look like a phone', async () => {
    const onConfirm = jest.fn();
    render(<SerialEntryDialog open lines={[]} askCustomer onConfirm={onConfirm} onCancel={jest.fn()} />);
    const phone = screen.getByLabelText(/customer phone/i);
    await userEvent.type(phone, '123');
    expect(screen.getByRole('button', { name: /confirm/i })).toBeDisabled();
    await userEvent.clear(phone);
    await userEvent.type(phone, '01712345678');
    await userEvent.type(screen.getByLabelText(/customer name/i), 'রহিম');
    await userEvent.click(screen.getByRole('button', { name: /confirm/i }));
    expect(onConfirm).toHaveBeenCalledWith({ serials: {}, customer: { name: 'রহিম', phone: '01712345678' } });
  });

  it('phone is optional', async () => {
    const onConfirm = jest.fn();
    render(<SerialEntryDialog open lines={[]} askCustomer onConfirm={onConfirm} onCancel={jest.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: /confirm/i }));
    expect(onConfirm).toHaveBeenCalledWith({ serials: {}, customer: null });
  });
});
