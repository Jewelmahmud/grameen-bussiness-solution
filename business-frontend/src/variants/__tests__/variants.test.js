import React from 'react';
import { render, screen, renderHook, act, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { normalizeVariant, buildVariantPayload, validateVariant } from '../variantsData';
import { useVariants } from '../useVariants';
import VariantsPanel from '../VariantsPanel';

const ROW = {
  variant_uuid: 'v-1', variant_name: 'লাল / L', sku: 'SH-RED-L', barcode: '123',
  cost_price: '400.00', selling_price: '550.00', variant_attributes: { color: 'লাল', size: 'L' },
  expiry_date: null, batch_number: null, is_active: true,
};

describe('normalizeVariant', () => {
  it('maps an API variant to what the page shows', () => {
    expect(normalizeVariant(ROW)).toEqual({
      id: 'v-1', name: 'লাল / L', sku: 'SH-RED-L', barcode: '123',
      costPrice: 400, sellingPrice: 550, attributes: { color: 'লাল', size: 'L' }, isActive: true,
    });
  });

  it('tolerates missing optional fields', () => {
    const v = normalizeVariant({ variant_uuid: 'v-2', variant_name: 'X', sku: 'X', selling_price: '1' });
    expect(v).toMatchObject({ barcode: '', costPrice: 0, attributes: {}, isActive: true });
  });
});

describe('validateVariant', () => {
  it('requires name, sku and a positive selling price', () => {
    expect(validateVariant({ name: '', sku: '', sellingPrice: '' })).toEqual({
      name: 'Name is required', sku: 'SKU is required', sellingPrice: 'Selling price must be above zero',
    });
    expect(validateVariant({ name: 'a', sku: 'b', sellingPrice: '0' }).sellingPrice).toBeTruthy();
    expect(validateVariant({ name: 'a', sku: 'b', sellingPrice: '10' })).toEqual({});
  });
});

describe('buildVariantPayload', () => {
  it('builds the API body with numeric prices and optional fields omitted', () => {
    expect(buildVariantPayload({ name: ' লাল ', sku: 'S1', sellingPrice: '550', costPrice: '', barcode: '' }))
      .toEqual({ variant_name: 'লাল', sku: 'S1', selling_price: 550, cost_price: 0 });
    expect(buildVariantPayload({ name: 'a', sku: 'b', sellingPrice: '5', costPrice: '3', barcode: '99' }))
      .toEqual({ variant_name: 'a', sku: 'b', selling_price: 5, cost_price: 3, barcode: '99' });
  });
});

const makeApi = (overrides = {}) => ({
  listVariants: jest.fn().mockResolvedValue([ROW]),
  createVariant: jest.fn().mockResolvedValue({ ...ROW, variant_uuid: 'v-2', variant_name: 'নীল', sku: 'N' }),
  updateVariant: jest.fn().mockResolvedValue({ ...ROW, selling_price: '600.00' }),
  deleteVariant: jest.fn().mockResolvedValue(null),
  ...overrides,
});

describe('useVariants', () => {
  it('does not load until a product is chosen', () => {
    const api = makeApi();
    const { result } = renderHook(() => useVariants(null, api));
    expect(api.listVariants).not.toHaveBeenCalled();
    expect(result.current.variants).toEqual([]);
  });

  it('loads the variants of the chosen product', async () => {
    const api = makeApi();
    const { result } = renderHook(() => useVariants('p-1', api));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(api.listVariants).toHaveBeenCalledWith('p-1');
    expect(result.current.variants.map((v) => v.sku)).toEqual(['SH-RED-L']);
  });

  it('create appends, update replaces, remove drops', async () => {
    const api = makeApi();
    const { result } = renderHook(() => useVariants('p-1', api));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() => result.current.create({ name: 'নীল', sku: 'N', sellingPrice: '5' }));
    expect(api.createVariant).toHaveBeenCalledWith('p-1', expect.objectContaining({ variant_name: 'নীল', sku: 'N', selling_price: 5 }));
    expect(result.current.variants).toHaveLength(2);

    await act(() => result.current.update('v-1', { name: 'লাল / L', sku: 'SH-RED-L', sellingPrice: '600' }));
    expect(api.updateVariant).toHaveBeenCalledWith('p-1', 'v-1', expect.objectContaining({ selling_price: 600 }));
    expect(result.current.variants.find((v) => v.id === 'v-1').sellingPrice).toBe(600);

    await act(() => result.current.remove('v-1'));
    expect(api.deleteVariant).toHaveBeenCalledWith('p-1', 'v-1');
    expect(result.current.variants.map((v) => v.id)).toEqual(['v-2']);
  });

  it('reports load errors', async () => {
    const api = makeApi({ listVariants: jest.fn().mockRejectedValue(new Error('down')) });
    const { result } = renderHook(() => useVariants('p-1', api));
    await waitFor(() => expect(result.current.error).toBeTruthy());
  });
});

describe('VariantsPanel', () => {
  const products = [{ product_uuid: 'p-1', name: 'শার্ট' }, { product_uuid: 'p-2', name: 'প্যান্ট' }];
  const setup = (apiOverrides) => {
    const api = makeApi(apiOverrides);
    const listProducts = jest.fn().mockResolvedValue(products);
    render(<VariantsPanel api={api} listProducts={listProducts} />);
    return api;
  };

  it('asks for a product first, then lists its variants', async () => {
    const api = setup();
    expect(await screen.findByText(/choose a product/i)).toBeInTheDocument();
    await userEvent.selectOptions(await screen.findByLabelText(/product/i), 'p-1');
    expect(await screen.findByText('SH-RED-L')).toBeInTheDocument();
    expect(api.listVariants).toHaveBeenCalledWith('p-1');
  });

  it('adds a variant through the dialog', async () => {
    const api = setup();
    await userEvent.selectOptions(await screen.findByLabelText(/product/i), 'p-1');
    await screen.findByText('SH-RED-L');
    await userEvent.click(screen.getByRole('button', { name: /add variant/i }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/name/i), 'নীল');
    await userEvent.type(within(dialog).getByLabelText(/sku/i), 'N-1');
    await userEvent.type(within(dialog).getByLabelText(/selling price/i), '700');
    await userEvent.click(within(dialog).getByRole('button', { name: /save/i }));
    await waitFor(() => expect(api.createVariant).toHaveBeenCalledWith('p-1',
      expect.objectContaining({ variant_name: 'নীল', sku: 'N-1', selling_price: 700 })));
  });

  it('shows validation errors and does not call the API', async () => {
    const api = setup();
    await userEvent.selectOptions(await screen.findByLabelText(/product/i), 'p-1');
    await screen.findByText('SH-RED-L');
    await userEvent.click(screen.getByRole('button', { name: /add variant/i }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: /save/i }));
    expect(await within(dialog).findByText('SKU is required')).toBeInTheDocument();
    expect(api.createVariant).not.toHaveBeenCalled();
  });

  it('deletes a variant after confirmation', async () => {
    const api = setup();
    await userEvent.selectOptions(await screen.findByLabelText(/product/i), 'p-1');
    await screen.findByText('SH-RED-L');
    await userEvent.click(screen.getByRole('button', { name: /delete lal|delete.*SH-RED-L/i }));
    await userEvent.click(await screen.findByRole('button', { name: /^confirm$/i }));
    await waitFor(() => expect(api.deleteVariant).toHaveBeenCalledWith('p-1', 'v-1'));
  });
});
