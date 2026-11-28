import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import DataImportDialog from '../DataImportDialog';

const makeService = () => ({
  importProducts: jest.fn()
    .mockResolvedValueOnce({
      dryRun: true,
      validCount: 1,
      errorCount: 1,
      errors: [{ row: 3, message: 'সঠিক বিক্রয় মূল্য (০ বা বেশি) প্রয়োজন' }],
      preview: [{ _rowNumber: 2, name: 'Rice', sku: 'RICE-1', selling_price: 85 }],
      totalRows: 2,
    })
    .mockResolvedValueOnce({
      dryRun: false,
      imported: 1,
      skipped: 1,
      errors: [{ row: 3, message: 'সঠিক বিক্রয় মূল্য (০ বা বেশি) প্রয়োজন' }],
      totalRows: 2,
    }),
  importCustomers: jest.fn().mockResolvedValue({
    dryRun: true,
    validCount: 1,
    errorCount: 0,
    errors: [],
    preview: [{ _rowNumber: 2, name: 'Karim', phone: '01711000001' }],
    totalRows: 1,
  }),
  importOpeningStock: jest.fn().mockResolvedValue({
    dryRun: true,
    validCount: 1,
    errorCount: 0,
    errors: [],
    preview: [{ _rowNumber: 2, sku: 'RICE-1', quantity: 20 }],
    totalRows: 1,
  }),
});

describe('DataImportDialog', () => {
  test('switches between product, customer, and opening stock tabs', () => {
    render(<DataImportDialog open onClose={jest.fn()} dataService={makeService()} />);

    expect(screen.getByRole('tab', { name: 'পণ্য' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: 'গ্রাহক' }));
    expect(screen.getByRole('tab', { name: 'গ্রাহক' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: 'প্রারম্ভিক স্টক' }));
    expect(screen.getByRole('tab', { name: 'প্রারম্ভিক স্টক' })).toHaveAttribute('aria-selected', 'true');
  });

  test('previews CSV with dryRun then commits real import cleanly', async () => {
    const svc = makeService();
    render(<DataImportDialog open onClose={jest.fn()} dataService={svc} />);

    const input = screen.getByLabelText(/CSV ডাটা/);
    fireEvent.change(input, {
      target: { value: 'name,sku,selling_price\nRice,RICE-1,85\nBad,B1,-5\n' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'যাচাই করুন' }));
    expect(await screen.findByText(/১টি সঠিক সারি পাওয়া গেছে/)).toBeInTheDocument();
    expect(screen.getByText(/সঠিক বিক্রয় মূল্য/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'ইমপোর্ট করুন' }));
    await waitFor(() => expect(svc.importProducts).toHaveBeenCalledTimes(2));
    expect(svc.importProducts).toHaveBeenLastCalledWith(expect.objectContaining({ dryRun: false }));
    expect(await screen.findByText(/১টি সারি সফলভাবে ইমপোর্ট হয়েছে/)).toBeInTheDocument();
  });
});
