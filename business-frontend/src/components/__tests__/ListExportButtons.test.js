import { render, screen, fireEvent } from '@testing-library/react';
import ListExportButtons from '../ListExportButtons';

const columns = [
  { label: 'নম্বর', value: (r) => r.number },
  { label: 'মোট', value: (r) => r.total, text: (r) => `৳${r.total}` },
];
const rows = [{ number: 'SO-1', total: 120 }, { number: 'SO-2', total: 0 }];

describe('ListExportButtons', () => {
  it('prints the shown rows with the written values', () => {
    const print = jest.fn(() => true);
    render(<ListExportButtons title="বিক্রয় অর্ডার" subtitle="নভেম্বর" filename="orders" columns={columns} rows={rows} print={print} />);
    fireEvent.click(screen.getByRole('button', { name: 'প্রিন্ট' }));
    expect(print).toHaveBeenCalledWith({
      title: 'বিক্রয় অর্ডার',
      subtitle: 'নভেম্বর',
      headers: ['নম্বর', 'মোট'],
      rows: [['SO-1', '৳120'], ['SO-2', '৳0']],
    });
  });

  it('gives the CSV the plain values, so amounts stay numbers', () => {
    const download = jest.fn();
    render(<ListExportButtons title="বিক্রয় অর্ডার" filename="orders" columns={columns} rows={rows} download={download} />);
    fireEvent.click(screen.getByRole('button', { name: 'CSV' }));
    const sent = download.mock.calls[0][0];
    expect(sent.filename).toBe('orders');
    expect(sent.rows).toBe(rows);
    expect(sent.columns.map((c) => c.value(rows[0]))).toEqual(['SO-1', 120]);
  });

  it('has nothing to print or export without rows', () => {
    render(<ListExportButtons title="x" filename="x" columns={columns} rows={[]} />);
    expect(screen.getByRole('button', { name: 'প্রিন্ট' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'CSV' })).toBeDisabled();
  });

  it('says so when the browser blocks the print window', () => {
    render(<ListExportButtons title="x" filename="x" columns={columns} rows={rows} print={() => false} />);
    fireEvent.click(screen.getByRole('button', { name: 'প্রিন্ট' }));
    expect(screen.getByRole('alert')).toHaveTextContent('পপ-আপ');
  });
});
