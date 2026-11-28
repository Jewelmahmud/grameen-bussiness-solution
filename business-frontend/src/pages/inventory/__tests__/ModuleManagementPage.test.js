import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ModuleManagementPage from '../ModuleManagementPage';
import { useModules } from '../../../contexts/ModuleContext';

jest.mock('../../../contexts/ModuleContext');
jest.mock('../../../components/ModuleIcon', () => () => null);

const setup = (enabled, extra = {}) => {
  const api = {
    isModuleEnabled: (id) => enabled.includes(id),
    enableModule: jest.fn().mockResolvedValue(true),
    disableModule: jest.fn().mockResolvedValue(true),
    loading: false,
    ...extra,
  };
  useModules.mockReturnValue(api);
  render(<ModuleManagementPage />);
  return api;
};
const sw = (nameBn) => screen.getByRole('checkbox', { name: nameBn });

const CRM = 'গ্রাহক সম্পর্ক ব্যবস্থাপনা';
const HR = 'মানব সম্পদ';
const PAYROLL = 'বেতন';
const ACCOUNTING = 'হিসাবনিকাশ';
const PAYABLE = 'প্রদেয় হিসাব';
const INVENTORY = 'ইনভেন্টরি ব্যবস্থাপনা';

describe('ModuleManagementPage switches', () => {
  it('shows each module switched on or off as the business has it', () => {
    setup(['inventory', 'crm']);
    expect(sw(CRM)).toBeChecked();
    expect(sw(HR)).not.toBeChecked();
  });

  it('keeps the core inventory module on and locked', () => {
    setup(['inventory']);
    expect(sw(INVENTORY)).toBeChecked();
    expect(sw(INVENTORY)).toBeDisabled();
  });

  it('switching an enabled module off asks to disable it', async () => {
    const api = setup(['inventory', 'crm']);
    fireEvent.click(sw(CRM));
    await waitFor(() => expect(api.disableModule).toHaveBeenCalledWith('crm'));
  });

  it('switching a disabled module on asks to enable it', async () => {
    const api = setup(['inventory']);
    fireEvent.click(sw(HR));
    await waitFor(() => expect(api.enableModule).toHaveBeenCalledWith('hr'));
  });

  it('blocks a module whose required module is off and says which one', () => {
    setup(['inventory']);
    expect(sw(PAYROLL)).toBeDisabled();
    expect(screen.getByText(`আগে চালু করুন: ${HR}`)).toBeInTheDocument();
  });

  it('blocks switching off a module another enabled module uses and says which', () => {
    setup(['inventory', 'accounting', 'accounts_payable']);
    expect(sw(ACCOUNTING)).toBeDisabled();
    expect(screen.getByText(`ব্যবহার করছে: ${PAYABLE}`)).toBeInTheDocument();
  });

  it('shows the reason when the server refuses', async () => {
    setup(['inventory', 'crm'], { disableModule: jest.fn().mockRejectedValue(new Error('সার্ভার মানেনি')) });
    fireEvent.click(sw(CRM));
    expect(await screen.findByText('সার্ভার মানেনি')).toBeInTheDocument();
  });

  it('no longer claims every module is always on', () => {
    setup(['inventory']);
    expect(screen.queryByText(/ম্যানুয়ালি অন বা অফ করতে হবে না/)).not.toBeInTheDocument();
  });
});
