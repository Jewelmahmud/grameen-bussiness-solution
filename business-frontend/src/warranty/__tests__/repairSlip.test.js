import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { REPAIR_SLIP_FORMATS, buildRepairSlipHtml } from '../repairSlip';
import RepairJobsTab from '../RepairJobsTab';

const sampleJob = {
  job_uuid: 'job-1',
  job_number: 'JOB-202611-0007',
  received_date: '2026-11-28',
  promised_date: '2026-11-30',
  customer_name: 'রহিম <টেস্ট>',
  customer_phone: '01711000111',
  device_name: 'Samsung A54',
  device_model: 'SM-A546',
  serial_or_imei: '356789012345678',
  problem_description: 'ডিসপ্লে ভাঙা',
  diagnosis: 'LCD পরিবর্তন প্রয়োজন',
  technician_name: 'আরিফ',
  parts_cost: 3500,
  labor_cost: 500,
  total_cost: 4000,
  advance_paid: 1000,
  due_amount: 3000,
  status: 'in_repair',
};

describe('repairSlip HTML builder', () => {
  it('builds escaped A5 and 80mm thermal repair job slip HTML with barcode SVG and cost breakdown', () => {
    const a5 = buildRepairSlipHtml(sampleJob, {
      format: 'a5',
      business: { business_name_bn: 'গ্রামীণ সার্ভিস সেন্টার', phone: '01811000222', address: 'মিরপুর, ঢাকা' },
    });
    expect(a5).toContain('size: A5');
    expect(a5).toContain('JOB-202611-0007');
    expect(a5).toContain('রহিম &lt;টেস্ট&gt;');
    expect(a5).toContain('গ্রামীণ সার্ভিস সেন্টার');
    expect(a5).toContain('356789012345678');
    expect(a5).toContain('<svg');
    expect(a5).toContain('গ্রাহকের স্বাক্ষর');

    const thermal = buildRepairSlipHtml(sampleJob, { format: '80mm' });
    expect(thermal).toContain('size: 80mm auto');
    expect(thermal).toContain('JOB-202611-0007');
    expect(Object.keys(REPAIR_SLIP_FORMATS)).toEqual(['a5', '80mm']);
  });
});

describe('RepairJobsTab printable slip dialog', () => {
  it('opens formatted slip preview, switches format to 80mm, and prints HTML', async () => {
    const api = {
      listJobs: jest.fn().mockResolvedValue([sampleJob]),
      createJob: jest.fn(),
      updateJob: jest.fn(),
    };
    const onPrintHtml = jest.fn();

    render(<RepairJobsTab api={api} onPrintHtml={onPrintHtml} />);

    const slipBtn = await screen.findByRole('button', { name: 'স্লিপ' });
    await userEvent.click(slipBtn);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('JOB-202611-0007')).toBeInTheDocument();
    expect(within(dialog).getByText(/356789012345678/)).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('button', { name: /৮০ মিমি/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: /স্লিপ প্রিন্ট করুন/ }));

    expect(onPrintHtml).toHaveBeenCalledTimes(1);
    expect(onPrintHtml.mock.calls[0][0]).toContain('size: 80mm auto');
    expect(onPrintHtml.mock.calls[0][0]).toContain('JOB-202611-0007');
  });
});
