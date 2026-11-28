import React, { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { warrantyFormFromProduct, warrantyPayload } from '../productWarranty';
import ProductWarrantyFields from '../ProductWarrantyFields';

describe('warrantyFormFromProduct', () => {
  it('reads API product fields', () => {
    expect(warrantyFormFromProduct({ has_warranty: true, warranty_period: 12, warranty_type: 'shop', requires_serial: true }))
      .toEqual({ hasWarranty: true, months: '12', type: 'shop', requiresSerial: true });
  });
  it('defaults to no warranty, company type', () => {
    expect(warrantyFormFromProduct({})).toEqual({ hasWarranty: false, months: '', type: 'company', requiresSerial: false });
  });
});

describe('warrantyPayload', () => {
  it('warranty on → string flags for the API and whole months', () => {
    expect(warrantyPayload({ hasWarranty: true, months: '6', type: 'company', requiresSerial: true }))
      .toEqual({ has_warranty: 'true', warranty_period: 6, warranty_type: 'company', requires_serial: 'true' });
  });
  it('warranty off → also turns serial off and sends no period', () => {
    expect(warrantyPayload({ hasWarranty: false, months: '6', type: 'company', requiresSerial: true }))
      .toEqual({ has_warranty: 'false', requires_serial: 'false' });
  });
  it('reports a missing or bad period', () => {
    expect(warrantyPayload({ hasWarranty: true, months: '', type: 'company' }).error).toBe('Warranty months must be a whole number above 0');
    expect(warrantyPayload({ hasWarranty: true, months: '1.5', type: 'company' }).error).toBeTruthy();
  });
});

describe('ProductWarrantyFields', () => {
  const Harness = ({ initial }) => {
    const [value, setValue] = useState(initial);
    return (
      <>
        <ProductWarrantyFields value={value} onChange={setValue} />
        <output data-testid="value">{JSON.stringify(value)}</output>
      </>
    );
  };
  const value = () => JSON.parse(screen.getByTestId('value').textContent);

  it('months, type and serial switch are only usable once warranty is on', async () => {
    render(<Harness initial={warrantyFormFromProduct({})} />);
    expect(screen.getByLabelText(/warranty months/i)).toBeDisabled();
    expect(screen.getByLabelText(/needs serial/i)).toBeDisabled();

    await userEvent.click(screen.getByLabelText(/has warranty/i));
    await userEvent.type(screen.getByLabelText(/warranty months/i), '12');
    await userEvent.click(screen.getByLabelText(/needs serial/i));
    expect(value()).toEqual({ hasWarranty: true, months: '12', type: 'company', requiresSerial: true });
  });
});
