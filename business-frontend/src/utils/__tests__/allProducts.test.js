import { listAllProducts } from '../allProducts';

/** The catalog answers at most 100 products per page and refuses a larger limit with 400. */
const page = (from, size) => Array.from({ length: size }, (_, i) => ({ product_uuid: `p-${from + i}` }));

it('reads every page, never asking for more than 100', async () => {
  const catalog = { listProducts: jest.fn().mockResolvedValueOnce(page(0, 100)).mockResolvedValueOnce(page(100, 7)) };
  await expect(listAllProducts(catalog)).resolves.toHaveLength(107);
  expect(catalog.listProducts.mock.calls).toEqual([[{ limit: 100, page: 1 }], [{ limit: 100, page: 2 }]]);
});

it('also takes an { items } answer and stops after 30 pages', async () => {
  const one = { listProducts: jest.fn().mockResolvedValue({ items: page(0, 2) }) };
  await expect(listAllProducts(one)).resolves.toHaveLength(2);
  const endless = { listProducts: jest.fn().mockResolvedValue(page(0, 100)) };
  await expect(listAllProducts(endless)).resolves.toHaveLength(3000);
});
