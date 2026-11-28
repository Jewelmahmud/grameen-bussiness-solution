import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import GeneralSettingsPage from '../GeneralSettingsPage';

describe('GeneralSettingsPage — Data Backup, Export & Import', () => {
  test('triggers real CSV or JSON export via dataService and shows completion notice', async () => {
    const dataService = {
      exportCsv: jest.fn().mockResolvedValue(true),
      exportJson: jest.fn().mockResolvedValue(true),
      importProducts: jest.fn(),
      importCustomers: jest.fn(),
      importOpeningStock: jest.fn(),
    };

    render(<GeneralSettingsPage dataService={dataService} />);

    fireEvent.click(screen.getByRole('button', { name: 'ডাটা এক্সপোর্ট করুন' }));
    await waitFor(() => expect(dataService.exportCsv).toHaveBeenCalledWith('products'));
    expect(await screen.findByText(/ডাটা সফলভাবে এক্সপোর্ট হয়েছে/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'সম্পূর্ণ ব্যাকআপ (JSON)' }));
    await waitFor(() => expect(dataService.exportJson).toHaveBeenCalledTimes(1));
  });

  test('opens DataImportDialog when clicking ডাটা ইমপোর্ট করুন', async () => {
    const dataService = {
      exportCsv: jest.fn(),
      exportJson: jest.fn(),
      importProducts: jest.fn(),
      importCustomers: jest.fn(),
      importOpeningStock: jest.fn(),
    };

    render(<GeneralSettingsPage dataService={dataService} />);

    fireEvent.click(screen.getByRole('button', { name: 'ডাটা ইমপোর্ট করুন' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'প্রারম্ভিক স্টক' })).toBeInTheDocument();
  });
});
