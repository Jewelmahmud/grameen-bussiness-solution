jest.mock('../src/config/database', () => require('./helpers/noDb'));

const SafeQuery = require('../src/utils/safeQuery');
const CatalogOwnership = require('../src/utils/catalogOwnership');

afterEach(() => jest.restoreAllMocks());

const ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const T = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

describe('CatalogOwnership.ownerTenant', () => {
  it.each([
    ['product', 'catalog.products', 'product_uuid'],
    ['brand', 'catalog.brands', 'brand_uuid'],
    ['category', 'catalog.categories', 'category_uuid'],
    ['unit', 'catalog.units', 'unit_uuid'],
  ])('looks up the owning tenant of a %s', async (resource, table, column) => {
    const exec = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [{ tenant_uuid: T }] });
    await expect(CatalogOwnership.ownerTenant(resource, ID)).resolves.toBe(T);
    const [sql, params] = exec.mock.calls[0];
    expect(sql).toContain(`FROM ${table}`);
    expect(sql).toContain(`${column} = $1`);
    expect(params).toEqual([ID]);
  });

  it('looks up unit conversions by numeric id', async () => {
    const exec = jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [{ tenant_uuid: T }] });
    await expect(CatalogOwnership.ownerTenant('unitConversion', '42')).resolves.toBe(T);
    expect(exec.mock.calls[0][0]).toContain('FROM catalog.unit_conversions');
    expect(exec.mock.calls[0][1]).toEqual([42]);
  });

  it('returns null when the row does not exist', async () => {
    jest.spyOn(SafeQuery, 'execute').mockResolvedValue({ rows: [] });
    await expect(CatalogOwnership.ownerTenant('product', ID)).resolves.toBeNull();
  });

  it('returns null without querying for an invalid id', async () => {
    const exec = jest.spyOn(SafeQuery, 'execute');
    await expect(CatalogOwnership.ownerTenant('product', 'not-a-uuid')).resolves.toBeNull();
    await expect(CatalogOwnership.ownerTenant('unitConversion', 'abc')).resolves.toBeNull();
    expect(exec).not.toHaveBeenCalled();
  });

  it('rejects an unknown resource type', async () => {
    await expect(CatalogOwnership.ownerTenant('orders', ID)).rejects.toThrow(/unknown/i);
  });
});
