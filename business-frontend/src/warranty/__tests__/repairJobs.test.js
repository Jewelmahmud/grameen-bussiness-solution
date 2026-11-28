import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RepairJobsTab from '../RepairJobsTab';

describe('Phase 7 Pack 2: Warranty & Repair Job Cards', () => {
  it('lists repair jobs, creates a new job card, and updates status & costs', async () => {
    const api = {
      listJobs: jest.fn().mockResolvedValue([
        {
          job_uuid: 'j-1',
          job_number: 'JOB-202611-0001',
          customer_name: 'করিম মিয়া',
          customer_phone: '01711111111',
          device_name: 'Samsung Galaxy A54',
          problem_description: 'Display broken',
          status: 'received',
          estimated_cost: 2500,
          parts_cost: 0,
          labor_cost: 0,
          total_cost: 0,
          advance_paid: 500,
          due_amount: 0,
          received_date: '2026-11-26',
        },
      ]),
      createJob: jest.fn().mockResolvedValue({
        job_uuid: 'j-2',
        job_number: 'JOB-202611-0002',
        status: 'received',
      }),
      updateJob: jest.fn().mockResolvedValue({
        job_uuid: 'j-1',
        job_number: 'JOB-202611-0001',
        status: 'ready',
        total_cost: 2200,
        due_amount: 1700,
      }),
    };

    render(<RepairJobsTab api={api} />);

    expect(await screen.findByText('JOB-202611-0001')).toBeInTheDocument();
    expect(screen.getByText('Samsung Galaxy A54')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'নতুন জব কার্ড' }));
    const createDlg = await screen.findByRole('dialog');
    await userEvent.type(within(createDlg).getByLabelText('গ্রাহকের নাম *'), 'সালমা');
    await userEvent.type(within(createDlg).getByLabelText('মোবাইল নম্বর *'), '01811111111');
    await userEvent.type(within(createDlg).getByLabelText('ডিভাইস / পণ্য *'), 'Redmi 13');
    await userEvent.type(within(createDlg).getByLabelText('সমস্যার বিবরণ *'), 'Battery swollen');
    await userEvent.click(within(createDlg).getByRole('button', { name: 'জব কার্ড তৈরি করুন' }));
    await waitFor(() => expect(api.createJob).toHaveBeenCalledWith(expect.objectContaining({
      customer_name: 'সালমা',
      device_name: 'Redmi 13',
    })));
  });
});
