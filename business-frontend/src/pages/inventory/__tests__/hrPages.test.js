import { render, screen, fireEvent } from '@testing-library/react';
import PayrollPage from '../PayrollPage';
import HRPage from '../HRPage';
import { hrApi, businessSettingsApi } from '../../../services/ErpApiService';

jest.mock('../../../services/ErpApiService', () => ({
  hrApi: {
    listEmployees: jest.fn(), listAttendance: jest.fn(), markAttendance: jest.fn(),
    listPayrollRuns: jest.fn(), getPayrollItems: jest.fn(), processPayroll: jest.fn(),
  },
  businessSettingsApi: { get: jest.fn() },
}));

beforeEach(() => {
  hrApi.listEmployees.mockResolvedValue([{
    employee_uuid: 'e1', employee_code: 'EMP-0001', name: 'রহিম', designation: 'বিক্রয়কর্মী', base_salary: '26000', status: 'active', join_date: '2026-01-05',
  }]);
  hrApi.listAttendance.mockResolvedValue([]);
  hrApi.listPayrollRuns.mockResolvedValue([]);
  hrApi.getPayrollItems.mockResolvedValue([]);
  businessSettingsApi.get.mockResolvedValue({ settings: { weekly_off_days: [] }, holidays: [] });
});

describe('PayrollPage', () => {
  it('has a payroll tab and an attendance tab', async () => {
    render(<PayrollPage />);
    expect(await screen.findByText('কোনো পে-রোল প্রক্রিয়া হয়নি')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'উপস্থিতি' }));

    expect(await screen.findByLabelText('অবস্থা: রহিম')).toBeInTheDocument();
  });
});

describe('HRPage', () => {
  it('shows the designation and salary the server sends', async () => {
    render(<HRPage />);
    expect(await screen.findByText('বিক্রয়কর্মী')).toBeInTheDocument();
    expect(screen.getAllByText('৳২৬,০০০').length).toBeGreaterThan(0);
  });
});
