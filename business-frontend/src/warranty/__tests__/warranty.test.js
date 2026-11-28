import React from 'react';
import { render, screen, renderHook, act, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { normalizeWarranty, normalizeClaim, validityLabel, claimActions } from '../warrantyData';
import { useWarrantyLookup } from '../useWarrantyLookup';
import { useClaims } from '../useClaims';
import WarrantyLookup from '../WarrantyLookup';
import ClaimDialog from '../ClaimDialog';
import ClaimsTable from '../ClaimsTable';

const ROW = {
  warranty_uuid: 'w-1', warranty_number: 'WAR-1', product_uuid: 'p-1', product_name: 'স্যামসাং A15',
  order_uuid: 'o-1', order_number: 'POS-251119-12345', sale_date: '2026-01-03', warranty_type: 'company',
  warranty_period: 12, expiry_date: '2027-01-03', serial_number: null, imei: '352099001761481',
  customer_name: 'রহিম', customer_phone: '1712345678', status: 'active', valid: true, days_left: 45,
};
const EXPIRED = { ...ROW, warranty_uuid: 'w-2', valid: false, days_left: -3, expiry_date: '2026-11-16' };
const CLAIM = {
  claim_uuid: 'c-1', claim_number: 'CLM-1', claim_date: '2026-11-19', issue_description: 'স্ক্রিন কাজ করে না',
  claim_type: 'repair', resolution_type: null, cost: '0.00', status: 'pending', warranty_uuid: 'w-1',
  product_name: 'স্যামসাং A15', order_number: 'POS-1', customer_name: 'রহিম', customer_phone: '1712345678',
  imei: '352099001761481', serial_number: null,
};

describe('normalizeWarranty', () => {
  it('maps an API row to what the page shows', () => {
    expect(normalizeWarranty(ROW)).toEqual({
      id: 'w-1', number: 'WAR-1', productName: 'স্যামসাং A15', invoice: 'POS-251119-12345', saleDate: '2026-01-03',
      type: 'company', periodMonths: 12, expiryDate: '2027-01-03', serial: '', imei: '352099001761481',
      customerName: 'রহিম', customerPhone: '01712345678', valid: true, daysLeft: 45, status: 'active',
    });
  });
});

describe('normalizeClaim', () => {
  it('maps claims with numeric cost', () => {
    expect(normalizeClaim(CLAIM)).toMatchObject({ id: 'c-1', number: 'CLM-1', status: 'pending', cost: 0, warrantyId: 'w-1', issue: 'স্ক্রিন কাজ করে না' });
  });
});

describe('validityLabel', () => {
  it.each([
    [{ valid: true, daysLeft: 45 }, 'Valid · 45 days left'],
    [{ valid: true, daysLeft: 1 }, 'Valid · 1 day left'],
    [{ valid: true, daysLeft: 0 }, 'Valid · last day today'],
    [{ valid: false, daysLeft: -3 }, 'Expired · 3 days ago'],
    [{ valid: false, daysLeft: -1 }, 'Expired · 1 day ago'],
    [{ valid: false, daysLeft: 10, status: 'void' }, 'Not active (void)'],
  ])('%o → %s', (w, label) => expect(validityLabel(w)).toBe(label));
});

describe('claimActions', () => {
  it('offers only allowed moves', () => {
    expect(claimActions('pending').map((a) => a.status)).toEqual(['approved', 'rejected']);
    expect(claimActions('approved').map((a) => a.status)).toEqual(['in_progress', 'rejected']);
    expect(claimActions('in_progress').map((a) => a.status)).toEqual(['completed']);
    expect(claimActions('completed')).toEqual([]);
  });
});

describe('useWarrantyLookup', () => {
  it('does not call the API for under 2 characters', async () => {
    const api = { lookup: jest.fn() };
    const { result } = renderHook(() => useWarrantyLookup(api));
    await act(() => result.current.search(' a '));
    expect(api.lookup).not.toHaveBeenCalled();
    expect(result.current.searched).toBe(false);
  });

  it('searches the trimmed text and normalizes results', async () => {
    const api = { lookup: jest.fn().mockResolvedValue([ROW]) };
    const { result } = renderHook(() => useWarrantyLookup(api));
    await act(() => result.current.search(' 01712345678 '));
    expect(api.lookup).toHaveBeenCalledWith('01712345678');
    expect(result.current.results[0].invoice).toBe('POS-251119-12345');
    expect(result.current.searched).toBe(true);
  });

  it('keeps the error', async () => {
    const api = { lookup: jest.fn().mockRejectedValue(new Error('down')) };
    const { result } = renderHook(() => useWarrantyLookup(api));
    await act(() => result.current.search('POS-1'));
    expect(result.current.error).toBeTruthy();
  });
});

describe('useClaims', () => {
  it('loads, creates and moves claims', async () => {
    const api = {
      listClaims: jest.fn().mockResolvedValue([CLAIM]),
      createClaim: jest.fn().mockResolvedValue({ claim_uuid: 'c-2' }),
      updateClaim: jest.fn().mockResolvedValue({ claim_uuid: 'c-1', status: 'approved', cost: '0' }),
    };
    const { result } = renderHook(() => useClaims(api));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.claims[0].number).toBe('CLM-1');

    await act(() => result.current.move('c-1', { status: 'approved' }));
    expect(api.updateClaim).toHaveBeenCalledWith('c-1', { status: 'approved' });
    expect(result.current.claims[0].status).toBe('approved');

    await act(() => result.current.create('w-1', { issue_description: 'x' }));
    expect(api.createClaim).toHaveBeenCalledWith('w-1', { issue_description: 'x' });
    expect(api.listClaims).toHaveBeenCalledTimes(2); // reloaded after create
  });
});

describe('WarrantyLookup', () => {
  it('shows sale date, invoice and validity for each unit, and opens a claim', async () => {
    const api = { lookup: jest.fn().mockResolvedValue([ROW, EXPIRED]) };
    const onOpenClaim = jest.fn();
    render(<WarrantyLookup api={api} onOpenClaim={onOpenClaim} />);
    await userEvent.type(screen.getByLabelText(/invoice, phone, serial or imei/i), '01712345678{enter}');

    expect(await screen.findByText('Valid · 45 days left')).toBeInTheDocument();
    expect(screen.getByText('Expired · 3 days ago')).toBeInTheDocument();
    const first = screen.getAllByTestId('warranty-result')[0];
    expect(within(first).getByText(/POS-251119-12345/)).toBeInTheDocument();
    expect(within(first).getByText(/2026-01-03/)).toBeInTheDocument();
    expect(within(first).getByText(/Company warranty · 12 months/)).toBeInTheDocument();

    await userEvent.click(within(first).getByRole('button', { name: /open claim/i }));
    expect(onOpenClaim).toHaveBeenCalledWith(expect.objectContaining({ id: 'w-1' }));
  });

  it('says when nothing is found', async () => {
    const api = { lookup: jest.fn().mockResolvedValue([]) };
    render(<WarrantyLookup api={api} onOpenClaim={jest.fn()} />);
    await userEvent.type(screen.getByLabelText(/invoice, phone, serial or imei/i), 'SN-404{enter}');
    expect(await screen.findByText('No warranty found for "SN-404"')).toBeInTheDocument();
  });

  it('a one-character search does nothing', async () => {
    const api = { lookup: jest.fn() };
    render(<WarrantyLookup api={api} onOpenClaim={jest.fn()} />);
    await userEvent.type(screen.getByLabelText(/invoice, phone, serial or imei/i), 'a{enter}');
    expect(api.lookup).not.toHaveBeenCalled();
  });
});

describe('ClaimDialog', () => {
  it('creates a claim with the issue and type', async () => {
    const onSubmit = jest.fn().mockResolvedValue({});
    render(<ClaimDialog open warranty={normalizeWarranty(ROW)} onSubmit={onSubmit} onClose={jest.fn()} />);
    await userEvent.type(screen.getByLabelText(/problem/i), 'স্ক্রিন কাজ করে না');
    await userEvent.click(screen.getByRole('button', { name: /save claim/i }));
    expect(onSubmit).toHaveBeenCalledWith('w-1', { issue_description: 'স্ক্রিন কাজ করে না', claim_type: 'repair' });
  });

  it('expired warranty needs the override box and a note', async () => {
    const onSubmit = jest.fn().mockResolvedValue({});
    render(<ClaimDialog open warranty={normalizeWarranty(EXPIRED)} onSubmit={onSubmit} onClose={jest.fn()} />);
    await userEvent.type(screen.getByLabelText(/problem/i), 'x');
    const save = screen.getByRole('button', { name: /save claim/i });
    expect(save).toBeDisabled();
    await userEvent.click(screen.getByLabelText(/accept although expired/i));
    expect(save).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/reason/i), 'পুরনো গ্রাহক');
    await userEvent.click(save);
    expect(onSubmit).toHaveBeenCalledWith('w-2', {
      issue_description: 'x', claim_type: 'repair', override_expired: true, notes: 'পুরনো গ্রাহক',
    });
  });

  it('shows the server message when saving fails', async () => {
    const onSubmit = jest.fn().mockRejectedValue({ response: { data: { message: 'Warranty has expired' } } });
    render(<ClaimDialog open warranty={normalizeWarranty(ROW)} onSubmit={onSubmit} onClose={jest.fn()} />);
    await userEvent.type(screen.getByLabelText(/problem/i), 'x');
    await userEvent.click(screen.getByRole('button', { name: /save claim/i }));
    expect(await screen.findByText('Warranty has expired')).toBeInTheDocument();
  });
});

describe('ClaimsTable', () => {
  const claims = [
    normalizeClaim(CLAIM),
    normalizeClaim({ ...CLAIM, claim_uuid: 'c-2', claim_number: 'CLM-2', status: 'in_progress' }),
  ];

  it('shows only allowed actions per status', () => {
    render(<ClaimsTable claims={claims} onMove={jest.fn()} />);
    const [pending, inProgress] = screen.getAllByTestId('claim-row');
    expect(within(pending).getByRole('button', { name: /approve/i })).toBeInTheDocument();
    expect(within(pending).getByRole('button', { name: /reject/i })).toBeInTheDocument();
    expect(within(pending).queryByRole('button', { name: /complete/i })).toBeNull();
    expect(within(inProgress).getByRole('button', { name: /complete/i })).toBeInTheDocument();
    expect(within(inProgress).queryByRole('button', { name: /approve/i })).toBeNull();
  });

  it('approve moves straight away', async () => {
    const onMove = jest.fn().mockResolvedValue({});
    render(<ClaimsTable claims={claims} onMove={onMove} />);
    await userEvent.click(within(screen.getAllByTestId('claim-row')[0]).getByRole('button', { name: /approve/i }));
    expect(onMove).toHaveBeenCalledWith('c-1', { status: 'approved' });
  });

  it('complete asks for resolution and cost', async () => {
    const onMove = jest.fn().mockResolvedValue({});
    render(<ClaimsTable claims={claims} onMove={onMove} />);
    await userEvent.click(within(screen.getAllByTestId('claim-row')[1]).getByRole('button', { name: /complete/i }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByLabelText(/replace/i));
    await userEvent.type(within(dialog).getByLabelText(/cost/i), '450');
    await userEvent.type(within(dialog).getByLabelText(/notes/i), 'নতুন দেওয়া হলো');
    await userEvent.click(within(dialog).getByRole('button', { name: /^complete claim$/i }));
    expect(onMove).toHaveBeenCalledWith('c-2', {
      status: 'completed', resolution_type: 'replace', cost: 450, resolution_notes: 'নতুন দেওয়া হলো',
    });
  });

  it('empty list says so', () => {
    render(<ClaimsTable claims={[]} onMove={jest.fn()} />);
    expect(screen.getByText(/no claims yet/i)).toBeInTheDocument();
  });
});
