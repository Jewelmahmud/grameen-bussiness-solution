import { renderHook, waitFor, act } from '@testing-library/react';
import { useProducts, useProduct } from '../useMarketplace';

const page = (items, total = items.length, p = 1) => ({ items, total, page: p, limit: 20 });

describe('useProducts', () => {
  it('loads products for the given filters', async () => {
    const api = { listProducts: jest.fn().mockResolvedValue(page([{ id: 'p-1' }], 1)) };
    const { result } = renderHook(() => useProducts({ category: 'fresh-food', search: 'rice' }, api));
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(api.listProducts).toHaveBeenCalledWith({ category: 'fresh-food', search: 'rice', page: 1 });
    expect(result.current.items).toEqual([{ id: 'p-1' }]);
    expect(result.current.total).toBe(1);
    expect(result.current.error).toBeNull();
  });

  it('reports an error and can retry', async () => {
    const api = { listProducts: jest.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce(page([{ id: 'p-1' }])) };
    const { result } = renderHook(() => useProducts({}, api));
    await waitFor(() => expect(result.current.error).toBeTruthy());
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.items).toEqual([{ id: 'p-1' }]));
    expect(result.current.error).toBeNull();
  });

  it('loads another page when asked', async () => {
    const api = { listProducts: jest.fn().mockResolvedValue(page([], 45)) };
    const { result } = renderHook(() => useProducts({ category: 'books' }, api));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.pageCount).toBe(3);
    act(() => result.current.setPage(2));
    await waitFor(() => expect(api.listProducts).toHaveBeenLastCalledWith({ category: 'books', search: undefined, page: 2 }));
  });

  it('goes back to page 1 when the filters change', async () => {
    const api = { listProducts: jest.fn().mockResolvedValue(page([], 45)) };
    const { result, rerender } = renderHook(({ search }) => useProducts({ search }, api), { initialProps: { search: 'a' } });
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.setPage(3));
    await waitFor(() => expect(api.listProducts).toHaveBeenLastCalledWith(expect.objectContaining({ page: 3 })));
    rerender({ search: 'b' });
    await waitFor(() => expect(api.listProducts).toHaveBeenLastCalledWith({ category: undefined, search: 'b', page: 1 }));
  });

  it('ignores an answer that arrives after the filters changed', async () => {
    let resolveFirst;
    const api = {
      listProducts: jest.fn()
        .mockImplementationOnce(() => new Promise((r) => { resolveFirst = r; }))
        .mockResolvedValueOnce(page([{ id: 'new' }])),
    };
    const { result, rerender } = renderHook(({ search }) => useProducts({ search }, api), { initialProps: { search: 'old' } });
    rerender({ search: 'new' });
    await waitFor(() => expect(result.current.items).toEqual([{ id: 'new' }]));
    await act(async () => { resolveFirst(page([{ id: 'old' }])); });
    expect(result.current.items).toEqual([{ id: 'new' }]);
  });
});

describe('useProduct', () => {
  it('loads one product', async () => {
    const api = { getProduct: jest.fn().mockResolvedValue({ id: 'p-1', name: 'Rice' }) };
    const { result } = renderHook(() => useProduct('p-1', api));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.product).toEqual({ id: 'p-1', name: 'Rice' });
    expect(result.current.notFound).toBe(false);
  });

  it('marks a product that is not in the marketplace as not found', async () => {
    const api = { getProduct: jest.fn().mockResolvedValue(null) };
    const { result } = renderHook(() => useProduct('gone', api));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.notFound).toBe(true);
  });

  it('reports errors', async () => {
    const api = { getProduct: jest.fn().mockRejectedValue(new Error('down')) };
    const { result } = renderHook(() => useProduct('p-1', api));
    await waitFor(() => expect(result.current.error).toBeTruthy());
  });
});
