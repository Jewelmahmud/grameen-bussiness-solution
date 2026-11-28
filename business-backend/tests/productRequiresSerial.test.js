jest.mock('../src/config/database', () => require('./helpers/noDb'));
jest.mock('../src/utils/safeQuery', () => ({ execute: jest.fn().mockResolvedValue({ rows: [{}] }) }));

const SafeQuery = require('../src/utils/safeQuery');
const ProductModel = require('../src/models/ProductModel');

const T = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const P = '33333333-3333-4333-8333-333333333333';

beforeEach(() => SafeQuery.execute.mockClear());

const lastCall = () => SafeQuery.execute.mock.calls[SafeQuery.execute.mock.calls.length - 1];
const columnsOf = (sql) => sql.match(/INSERT INTO catalog\.products \(([\s\S]*?)\) VALUES/)[1]
  .split(',').map((c) => c.trim()).filter(Boolean);
const placeholdersOf = (sql) => sql.match(/VALUES \(([\s\S]*?)\)/)[1].match(/\$\d+/g);

describe('ProductModel requires_serial', () => {
  it('create: columns, placeholders and values line up', async () => {
    await ProductModel.createProduct({ tenant_uuid: T, business_uuid: B, name: 'ফোন', sku: 'F1', selling_price: 100 });
    const [sql, params] = lastCall();
    const cols = columnsOf(sql);
    expect(placeholdersOf(sql)).toHaveLength(cols.length);
    expect(params).toHaveLength(cols.length);
  });

  it.each([['true', true], [true, true], ['false', false], [undefined, false]])(
    'create stores requires_serial=%p as %p', async (input, stored) => {
      await ProductModel.createProduct({
        tenant_uuid: T, business_uuid: B, name: 'ফোন', sku: 'F1', selling_price: 100, requires_serial: input,
      });
      const [sql, params] = lastCall();
      expect(params[columnsOf(sql).indexOf('requires_serial')]).toBe(stored);
    },
  );

  // Review finding: the page replaces the row with what create/update return; missing fields read as "off".
  const RETURNED = ['has_warranty', 'warranty_period', 'warranty_type', 'requires_serial', 'cost_price', 'alert_quantity', 'description'];
  const returningOf = (sql) => sql.match(/RETURNING([\s\S]*)$/)[1].split(',').map((c) => c.trim()).filter(Boolean);

  it('create returns the warranty and form fields', async () => {
    await ProductModel.createProduct({ tenant_uuid: T, business_uuid: B, name: 'ফোন', sku: 'F1', selling_price: 100 });
    expect(returningOf(lastCall()[0])).toEqual(expect.arrayContaining(RETURNED));
  });

  it('update returns the warranty and form fields', async () => {
    await ProductModel.updateProduct(P, { name: 'x' });
    expect(returningOf(lastCall()[0])).toEqual(expect.arrayContaining(RETURNED));
  });

  it('product list returns the warranty fields so the edit form shows them', async () => {
    await ProductModel.getProducts({ tenantUuid: T });
    const [sql] = lastCall();
    ['p.has_warranty', 'p.warranty_period', 'p.warranty_type', 'p.requires_serial'].forEach((c) => expect(sql).toContain(c));
  });

  it('update sets requires_serial when given and leaves it alone otherwise', async () => {
    await ProductModel.updateProduct(P, { requires_serial: false });
    let [sql, params] = lastCall();
    expect(sql).toMatch(/requires_serial = COALESCE\(\$(\d+), requires_serial\)/);
    const n = Number(sql.match(/requires_serial = COALESCE\(\$(\d+)/)[1]);
    expect(params[n - 1]).toBe(false);

    await ProductModel.updateProduct(P, { name: 'x' });
    [sql, params] = lastCall();
    expect(params[n - 1]).toBeNull();
  });
});
