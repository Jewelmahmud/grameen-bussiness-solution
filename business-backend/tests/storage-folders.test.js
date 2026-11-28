/**
 * How a vendor's files are arranged: owner folder, shop folder, area. A folder name is chosen at the first
 * upload and saved, so renaming a shop never moves a file.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const fs = require('fs');
const pool = require('../src/config/database');
const { listMigrations } = require('../src/database/migrations');
const { folderName, productImageKey, categoryImageKey, documentKey } = require('../src/storage/folderNames');
const StorageFolders = require('../src/storage/storageFolders');
const { getStorage, resetStorage } = require('../src/storage');
const { fakeClient } = require('./helpers/fakeClient');
const { TENANT_A } = require('./helpers/auth');

const ID = 'a1b2c3d4-1111-4111-8111-111111111111';
const BIZ = 'b1111111-1111-4111-8111-111111111111';

describe('folder names', () => {
  it.each([
    ['Rahim Store', 'rahim-store-a1b2c3d4'],
    ['রহিম স্টোর', 'রহিম-স্টোর-a1b2c3d4'],
    ['../A & B / C.', 'a-b-c-a1b2c3d4'],
    ['  Shop__No  ৫ ', 'shop-no-৫-a1b2c3d4'],
    ['*** ৳', 'shop-a1b2c3d4'],
    [null, 'shop-a1b2c3d4'],
  ])('%s', (name, folder) => expect(folderName(name, ID, 'shop')).toBe(folder));

  it('is the same however the letters were typed', () => {
    const composed = 'দোকান';
    expect(composed.normalize('NFD')).not.toBe(composed.normalize('NFC'));
    expect(folderName(composed.normalize('NFD'), ID, 'shop')).toBe(folderName(composed.normalize('NFC'), ID, 'shop'));
  });

  it('keeps the name part to 40 characters and the public link within the database column', () => {
    const shopFolder = folderName('ক'.repeat(90), ID, 'shop');
    expect([...shopFolder]).toHaveLength(40 + 9);
    const saved = { ...process.env };
    Object.assign(process.env, {
      STORAGE_DRIVER: 'r2', R2_ACCOUNT_ID: 'a', R2_ACCESS_KEY_ID: 'b', R2_SECRET_ACCESS_KEY: 'c',
      R2_PUBLIC_BUCKET: 'p', R2_PRIVATE_BUCKET: 'q', R2_PUBLIC_BASE_URL: 'https://media.grameenbazaar.com',
    });
    resetStorage();
    try {
      const url = getStorage().publicUrl(productImageKey({ tenantUuid: ID, shopFolder, extension: 'webp' }));
      expect(url.length).toBeLessThanOrEqual(500);
    } finally {
      process.env = saved;
      resetStorage();
    }
  });
});

describe('keys', () => {
  const uuid = '[0-9a-f-]{36}';
  it('puts product images under the owner id and the shop, never the owner name', () => {
    expect(productImageKey({ tenantUuid: ID, shopFolder: 'rahim-store-b1111111', extension: 'jpg' }))
      .toMatch(new RegExp(`^products/${ID}/rahim-store-b1111111/${uuid}\\.jpg$`));
  });

  it('gives every public file its own random name', () => {
    expect(categoryImageKey('png')).toMatch(new RegExp(`^platform/categories/${uuid}\\.png$`));
    expect(categoryImageKey('png')).not.toBe(categoryImageKey('png'));
  });

  it('puts documents under owner, shop and area', () => {
    expect(documentKey({ ownerFolder: 'karim-aaaaaaaa', shopFolder: 'rahim-b1111111', area: 'records', fileName: 'x.pdf' }))
      .toBe('documents/karim-aaaaaaaa/rahim-b1111111/records/x.pdf');
    expect(() => documentKey({ ownerFolder: 'a', shopFolder: 'b', area: 'other', fileName: 'x.pdf' })).toThrow(/area/);
  });
});

describe('a shop\'s folders', () => {
  const OWNER_8 = TENANT_A.slice(0, 8);

  /** The database: `saved` rows of this shop, `sibling` folders of the same owner, the owner and the shop. */
  function db({ saved = null, sibling = null, owner = { first_name: 'Karim', last_name: 'Uddin' }, shop = { business_name: 'Rahim Store' } } = {}) {
    let row = saved;
    const client = fakeClient([
      [/^SELECT owner_folder, shop_folder FROM core\.storage_folders WHERE business_uuid/, () => (row ? [row] : [])],
      [/^SELECT owner_folder FROM core\.storage_folders WHERE tenant_uuid/, sibling ? [{ owner_folder: sibling }] : []],
      [/FROM business\.businesses/, shop ? [shop] : []],
      [/FROM core\.tenants/, owner ? [owner] : []],
      [/^INSERT INTO core\.storage_folders/, (params) => { row = { owner_folder: params[2], shop_folder: params[3] }; return []; }],
    ]);
    pool.connect.mockResolvedValue(client);
    return client;
  }

  beforeEach(() => pool.connect.mockReset());

  it('returns the saved names without writing', async () => {
    const client = db({ saved: { owner_folder: 'old-owner-1', shop_folder: 'old-shop-1' } });
    await expect(StorageFolders.forShop(TENANT_A, BIZ)).resolves.toEqual({ ownerFolder: 'old-owner-1', shopFolder: 'old-shop-1' });
    expect(client.find(/^INSERT/)).toEqual([]);
  });

  it('names them from the owner and the shop the first time, one owner at a time', async () => {
    const client = db();
    await expect(StorageFolders.forShop(TENANT_A, BIZ)).resolves.toEqual({
      ownerFolder: `karim-uddin-${OWNER_8}`, shopFolder: 'rahim-store-b1111111',
    });
    const [lock] = client.find(/pg_advisory_xact_lock\(hashtext\(\$1\)\)/);
    expect(lock.params).toEqual([`core.storage_folders:${TENANT_A}`]);
    const [shop] = client.find(/FROM business\.businesses/);
    expect(shop.params).toEqual([TENANT_A, BIZ]);
    const [insert] = client.find(/^INSERT INTO core\.storage_folders/);
    expect(insert.params).toEqual([BIZ, TENANT_A, `karim-uddin-${OWNER_8}`, 'rahim-store-b1111111']);
    expect(insert.sql).toContain('ON CONFLICT (business_uuid) DO NOTHING');
    expect(client.sqls()).toContain('COMMIT');
  });

  it('keeps one owner folder for all of the owner\'s shops', async () => {
    db({ sibling: 'first-name-chosen-1234' });
    await expect(StorageFolders.forShop(TENANT_A, BIZ)).resolves.toMatchObject({ ownerFolder: 'first-name-chosen-1234' });
  });

  it('falls back to "owner" when the owner has no name', async () => {
    db({ owner: { first_name: null, last_name: null } });
    await expect(StorageFolders.forShop(TENANT_A, BIZ)).resolves.toMatchObject({ ownerFolder: `owner-${OWNER_8}` });
  });

  it('answers 404 for a shop that is not this owner\'s and writes nothing', async () => {
    const client = db({ shop: null });
    await expect(StorageFolders.forShop(TENANT_A, BIZ)).rejects.toMatchObject({ statusCode: 404 });
    expect(client.find(/^INSERT/)).toEqual([]);
    expect(client.sqls()).toContain('ROLLBACK');
  });
});

describe('migration 035', () => {
  it('creates the folder table once, additively', () => {
    const migration = listMigrations().find((m) => m.version === '035_storage_folders');
    const text = fs.readFileSync(migration.file, 'utf8');
    expect(text).toMatch(/CREATE TABLE IF NOT EXISTS core\.storage_folders/);
    expect(text).toMatch(/business_uuid UUID PRIMARY KEY/);
    expect(text).not.toMatch(/\bDROP\b|\bTRUNCATE\b|\bDELETE FROM\b/i);
  });
});
