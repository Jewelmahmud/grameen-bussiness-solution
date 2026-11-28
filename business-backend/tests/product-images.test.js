/**
 * Product images: re-saved without metadata, kept in public storage under the owner id and shop folder,
 * at most eight per product. The first one is the product's main image.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const sharp = require('sharp');
const createApp = require('../src/app');
const pool = require('../src/config/database');
const CatalogOwnership = require('../src/utils/catalogOwnership');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const MemberModel = require('../src/models/MemberModel');
const ProductModel = require('../src/models/ProductModel');
const MarketplaceProductModel = require('../src/models/MarketplaceProductModel');
const StorageFolders = require('../src/storage/storageFolders');
const { getStorage, resetStorage } = require('../src/storage');
const { cleanProductImage } = require('../src/storage/imageProcessing');
const { listMigrations } = require('../src/database/migrations');
const { fakeClient } = require('./helpers/fakeClient');
const { bearer, TENANT_A, TENANT_B, USER_A, USER_B } = require('./helpers/auth');

const PRODUCT = 'd1111111-1111-4111-8111-111111111111';
const BIZ = 'b1111111-1111-4111-8111-111111111111';
const OTHER_BIZ = 'b2222222-2222-4222-8222-222222222222';
const SHOP = 'rahim-store-b1111111';
const FULL = 'একটি পণ্যে সর্বোচ্চ ৮টি ছবি দেওয়া যায়';
const BASE = `/api/v1/catalog/products/${PRODUCT}/images`;

const picture = (format = 'png', width = 4, height = 2) =>
  sharp({ create: { width, height, channels: 3, background: '#f00' } })[format]().toBuffer();

let PNG;
beforeAll(async () => { PNG = await picture(); });

let root;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-img-'));
  process.env.UPLOAD_LOCAL_PATH = path.join(root, 'public');
  process.env.ATTACHMENTS_PATH = path.join(root, 'private');
  resetStorage();
  pool.query.mockReset();
  pool.connect.mockReset();
  jest.spyOn(CatalogOwnership, 'ownerTenant').mockResolvedValue(TENANT_A);
  jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
  jest.spyOn(StorageFolders, 'forShop').mockResolvedValue({ ownerFolder: 'karim-aaaaaaaa', shopFolder: SHOP });
});
afterEach(() => {
  jest.restoreAllMocks();
  delete process.env.UPLOAD_LOCAL_PATH;
  delete process.env.ATTACHMENTS_PATH;
  resetStorage();
  fs.rmSync(root, { recursive: true, force: true });
});

const files = () => fs.readdirSync(root, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => path.relative(root, path.join(e.parentPath, e.name)).replace(/\\/g, '/'));
const owner = () => bearer(USER_A, 'grameen_business_tenant');
const staff = (role, business = BIZ) => {
  jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue({ tenant_uuid: TENANT_A, business_uuid: business, role });
  return bearer(USER_B, 'customer');
};

/**
 * The database: the product, `count` images already on it (`lockedCount` once the product row is locked),
 * and the ids it has.
 */
function db({ count = 0, lockedCount = count, ids = ['1', '2'], insertError = null, removed = 'products/x/old.png' } = {}) {
  pool.query.mockImplementation(async (text) => {
    const q = String(text).replace(/\s+/g, ' ');
    if (/FROM catalog\.products WHERE product_uuid/.test(q)) {
      return { rows: [{ product_uuid: PRODUCT, tenant_uuid: TENANT_A, business_uuid: BIZ }] };
    }
    if (/count\(\*\)/.test(q)) return { rows: [{ n: count }] };
    if (/FROM catalog\.product_images/.test(q)) {
      return { rows: ids.map((id, i) => ({ image_id: id, image_url: `u${id}`, display_order: i + 1 })) };
    }
    return { rows: [] };
  });
  const client = fakeClient([
    [/FOR UPDATE/, [{ product_uuid: PRODUCT }]],
    [/count\(\*\)/, [{ n: lockedCount, last: lockedCount }]],
    [/^INSERT INTO catalog\.product_images/, (p) => {
      if (insertError) return insertError;
      return [{ image_id: '9', image_url: p[1], display_order: p[2] }];
    }],
    [/^DELETE FROM catalog\.product_images/, removed ? [{ storage_key: removed }] : []],
    [/^SELECT id::text AS image_id FROM/, ids.map((id) => ({ image_id: id }))],
    [/^SELECT id::text AS image_id, image_url/, ids.map((id) => ({ image_id: id, image_url: `u${id}` }))],
  ]);
  pool.connect.mockResolvedValue(client);
  return client;
}

const upload = (body, auth = owner(), name = 'photo.png') =>
  request(createApp()).post(BASE).set(auth).attach('image', body, name);

const SYNC = /UPDATE catalog\.products SET primary_image_url = \(SELECT image_url FROM catalog\.product_images WHERE product_uuid = \$1 ORDER BY display_order, id LIMIT 1\), updated_at = NOW\(\) WHERE product_uuid = \$1/;

describe('cleaning a product image', () => {
  it('removes metadata and applies the rotation', async () => {
    const photo = await sharp({ create: { width: 4, height: 2, channels: 3, background: '#f00' } })
      .jpeg().withExif({ IFD0: { Copyright: 'x' } }).withMetadata({ orientation: 6 }).toBuffer();
    const before = await sharp(photo).metadata();
    expect(before.orientation).toBe(6);
    expect(before.exif).toBeDefined();

    const out = await cleanProductImage(photo);
    const meta = await sharp(out.buffer).metadata();
    expect([meta.width, meta.height, meta.exif, meta.orientation]).toEqual([2, 4, undefined, undefined]);
    expect(out).toMatchObject({ mimeType: 'image/jpeg', extension: 'jpg' });
  });

  it.each([['png', 'image/png', 'png'], ['webp', 'image/webp', 'webp']])('keeps a %s a %s at the same size', async (format, mimeType, extension) => {
    const out = await cleanProductImage(await picture(format, 6, 3));
    const meta = await sharp(out.buffer).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual([format, 6, 3]);
    expect(out).toMatchObject({ mimeType, extension });
  });

  it.each([
    ['a PDF', async () => Buffer.from('%PDF-1.7')],
    ['a GIF', async () => picture('gif')],
    ['JPG first bytes followed by junk', async () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 7)])],
    ['more than 40 million pixels', async () => picture('png', 7000, 6000)],
  ])('refuses %s', async (_name, make) => {
    await expect(cleanProductImage(await make())).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe('how many pictures are worked on at once', () => {
  const BUSY = 'এখন অনেক ছবি আপলোড হচ্ছে, একটু পরে আবার চেষ্টা করুন';
  const together = (count) => Promise.allSettled(Array.from({ length: count }, () => cleanProductImage(PNG)));

  // A large photo needs hundreds of MB while it is decoded, on a machine shared with the auth server.
  it('re-saves one picture at a time, however many arrive together', async () => {
    const real = sharp.prototype.toBuffer;
    let running = 0;
    let most = 0;
    jest.spyOn(sharp.prototype, 'toBuffer').mockImplementation(async function counted(...args) {
      running += 1;
      most = Math.max(most, running);
      try {
        return await real.apply(this, args);
      } finally {
        running -= 1;
      }
    });
    const results = await together(4);
    expect(results.map((r) => r.status)).toEqual(Array(4).fill('fulfilled'));
    expect(most).toBe(1);
  });

  it('turns pictures away once twenty are waiting, and takes them again afterwards', async () => {
    const results = await together(23);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(21);
    const refused = results.filter((r) => r.status === 'rejected').map((r) => r.reason);
    expect(refused).toHaveLength(2);
    refused.forEach((reason) => expect(reason).toMatchObject({ statusCode: 503, message: BUSY }));
    await expect(cleanProductImage(PNG)).resolves.toMatchObject({ extension: 'png' });
  });

  it('moves on to the next picture after a broken one', async () => {
    const broken = Buffer.concat([PNG.subarray(0, 8), Buffer.from('junk')]);
    const [first, second] = await Promise.allSettled([cleanProductImage(broken), cleanProductImage(PNG)]);
    expect(first.reason).toMatchObject({ statusCode: 400 });
    expect(second.status).toBe('fulfilled');
  });
});

describe('migration 037', () => {
  it('adds the storage columns and index once, additively', () => {
    const migration = listMigrations().find((m) => m.version === '037_product_image_storage');
    const text = fs.readFileSync(migration.file, 'utf8');
    ['storage_key VARCHAR\\(500\\)', 'size_bytes INTEGER', 'mime_type VARCHAR\\(100\\)', 'uploaded_by_uuid UUID']
      .forEach((column) => expect(text).toMatch(new RegExp(`ADD COLUMN IF NOT EXISTS ${column}`)));
    expect(text).toMatch(/CREATE INDEX IF NOT EXISTS \w+\s+ON catalog\.product_images \(product_uuid, display_order\)/);
    expect(text).not.toMatch(/\bDROP\b|\bTRUNCATE\b|\bDELETE FROM\b/i);
  });
});

describe('uploading', () => {
  it('stores the image publicly and makes the first one the main image', async () => {
    const client = db({ count: 2 });
    const res = await upload(PNG);

    expect(res.status).toBe(201);
    const [stored] = files();
    expect(stored).toMatch(new RegExp(`^public/products/${TENANT_A}/${SHOP}/[0-9a-f-]{36}\\.png$`));
    expect(StorageFolders.forShop).toHaveBeenCalledWith(TENANT_A, BIZ);
    const key = stored.slice('public/'.length);
    const [insert] = client.find(/^INSERT INTO catalog\.product_images/);
    expect(insert.params).toEqual([
      PRODUCT, getStorage().publicUrl(key), 3, key, fs.statSync(path.join(root, stored)).size, 'image/png', USER_A,
    ]);
    expect(res.body.data).toMatchObject({ image_id: '9', image_url: getStorage().publicUrl(key), display_order: 3 });
    expect(client.find(SYNC)).toHaveLength(1);
    const order = client.sqls().findIndex((s) => /FOR UPDATE/.test(s));
    expect(order).toBeLessThan(client.sqls().findIndex((s) => /count\(\*\)/.test(s)));
    expect(client.sqls()).toContain('COMMIT');
  });

  it('refuses a ninth image and stores nothing', async () => {
    db({ count: 8 });
    const res = await upload(PNG);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe(FULL);
    expect(files()).toEqual([]);
  });

  it('counts again behind the lock and removes the object if the product filled up meanwhile', async () => {
    const client = db({ count: 7, lockedCount: 8 });
    const res = await upload(PNG);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe(FULL);
    expect(client.find(/^INSERT/)).toEqual([]);
    expect(client.sqls()).toContain('ROLLBACK');
    expect(files()).toEqual([]);
  });

  it('removes the object when the row cannot be written, without repeating the reason', async () => {
    db({ insertError: new Error('disk full') });
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await upload(PNG);
    expect(res.status).toBe(500);
    expect(res.body.message).not.toContain('disk full');
    expect(files()).toEqual([]);
  });

  it('writes no row when storage fails', async () => {
    const client = db();
    jest.spyOn(getStorage(), 'put').mockRejectedValue(Object.assign(new Error('সেবায় সমস্যা'), { statusCode: 502 }));
    jest.spyOn(console, 'error').mockImplementation(() => {});
    expect((await upload(PNG)).status).toBe(502);
    expect(client.log).toEqual([]);
  });

  it.each([
    ['a corrupt picture', Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 7)])],
    ['a renamed program', Buffer.from('MZ this is a program')],
    ['more than 5 MB', Buffer.alloc(5 * 1024 * 1024 + 1, 1)],
  ])('refuses %s and stores nothing', async (_name, body) => {
    db();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    expect((await upload(body)).status).toBe(400);
    expect(files()).toEqual([]);
  });

  it('refuses a request without a file', async () => {
    db();
    expect((await request(createApp()).post(BASE).set(owner())).status).toBe(400);
  });
});

describe('ordering and removing', () => {
  const order = (ids, auth = owner()) => request(createApp()).put(`${BASE}/order`).set(auth).send({ image_ids: ids });
  const remove = (id, auth = owner()) => request(createApp()).delete(`${BASE}/${id}`).set(auth);

  it('lists the images in order', async () => {
    db();
    const res = await request(createApp()).get(BASE).set(owner());
    expect(res.status).toBe(200);
    expect(res.body.data.map((i) => i.image_id)).toEqual(['1', '2']);
    const list = pool.query.mock.calls.find(([t]) => /FROM catalog\.product_images/.test(t));
    expect(list[0].replace(/\s+/g, ' ')).toContain('ORDER BY display_order, id');
  });

  it('saves a new order and updates the main image', async () => {
    const client = db();
    const res = await order(['2', '1']);
    expect(res.status).toBe(200);
    const [update] = client.find(/^UPDATE catalog\.product_images/);
    expect(update.params).toEqual([PRODUCT, ['2', '1']]);
    expect(client.find(SYNC)).toHaveLength(1);
  });

  it.each([
    ['a missing id', ['1']],
    ['an extra id', ['1', '2', '3']],
    ['another product\'s id', ['1', '7']],
    ['a repeated id', ['1', '1']],
    ['no list', undefined],
  ])('refuses %s', async (_name, ids) => {
    const client = db();
    expect((await order(ids)).status).toBe(400);
    expect(client.find(/^UPDATE/)).toEqual([]);
  });

  it('removes the row and the object, and updates the main image', async () => {
    const key = `products/${TENANT_A}/${SHOP}/gone.png`;
    const client = db({ removed: key });
    await getStorage().put('public', key, PNG, 'image/png');
    const res = await remove('2');
    expect(res.status).toBe(200);
    const [del] = client.find(/^DELETE FROM catalog\.product_images/);
    expect(del.params).toEqual([PRODUCT, '2']);
    expect(client.find(SYNC)).toHaveLength(1);
    expect(files()).toEqual([]);
  });

  it.each(['77', 'abc'])('answers 404 for image %s that is not this product\'s', async (id) => {
    db({ removed: null });
    expect((await remove(id)).status).toBe(404);
  });
});

describe('who may do it', () => {
  it('needs a login', async () => {
    expect((await request(createApp()).get(BASE)).status).toBe(401);
  });

  it('answers 404 for another owner\'s product', async () => {
    db();
    CatalogOwnership.ownerTenant.mockResolvedValue(TENANT_B);
    expect((await upload(PNG)).status).toBe(404);
    expect(files()).toEqual([]);
  });

  it('refuses a cashier', async () => {
    db();
    expect((await upload(PNG, staff('cashier'))).status).toBe(403);
    expect(files()).toEqual([]);
  });

  it('lets a manager of the shop upload', async () => {
    db();
    expect((await upload(PNG, staff('manager'))).status).toBe(201);
  });

  it('lets a manager without a fixed shop upload', async () => {
    db();
    expect((await upload(PNG, staff('manager', null))).status).toBe(201);
  });

  it('refuses a manager tied to another shop for every change', async () => {
    const client = db();
    const auth = staff('manager', OTHER_BIZ);
    const app = createApp();
    expect((await upload(PNG, auth)).status).toBe(403);
    expect((await request(app).put(`${BASE}/order`).set(auth).send({ image_ids: ['2', '1'] })).status).toBe(403);
    expect((await request(app).delete(`${BASE}/1`).set(auth)).status).toBe(403);
    expect(client.log).toEqual([]);
    expect(files()).toEqual([]);
  });
});

describe('deleting a product', () => {
  const KEY = `products/${TENANT_A}/${SHOP}/one.png`;
  const keys = () => pool.query.mockImplementation(async (text) => (
    /storage_key/.test(text) ? { rows: [{ storage_key: KEY }] } : { rows: [] }
  ));
  const erase = () => request(createApp()).delete(`/api/v1/catalog/products/${PRODUCT}`).set(owner());
  const rowsDeleted = () => pool.query.mock.calls.some(([t]) => /DELETE FROM catalog\.product_images WHERE product_uuid = \$1/.test(t));

  it('removes its image rows and objects afterwards', async () => {
    keys();
    await getStorage().put('public', KEY, PNG, 'image/png');
    jest.spyOn(ProductModel, 'deleteProduct').mockResolvedValue({ product_uuid: PRODUCT });
    expect((await erase()).status).toBe(200);
    expect(rowsDeleted()).toBe(true);
    expect(files()).toEqual([]);
  });

  it('keeps the images when the product cannot be deleted', async () => {
    keys();
    await getStorage().put('public', KEY, PNG, 'image/png');
    jest.spyOn(ProductModel, 'deleteProduct').mockRejectedValue(new Error('still referenced'));
    jest.spyOn(console, 'error').mockImplementation(() => {});
    expect((await erase()).status).toBe(500);
    expect(rowsDeleted()).toBe(false);
    expect(files()).toHaveLength(1);
  });
});

describe('the public product page', () => {
  const detail = (primary, uploaded) => {
    pool.query.mockImplementation(async (text) => {
      if (/FROM catalog\.product_images/.test(text)) return { rows: uploaded.map((image_url) => ({ image_url })) };
      return { rows: [{ product_uuid: PRODUCT, primary_image_url: primary, selling_price: '10' }] };
    });
    return MarketplaceProductModel.getProduct(PRODUCT);
  };

  it.each([
    ['uploaded images in order', 'u1', ['u1', 'u2'], ['u1', 'u2']],
    ['the main image when none was uploaded', 'typed', [], ['typed']],
    ['nothing when there is no image', null, [], []],
  ])('lists %s', async (_name, primary, uploaded, images) => {
    await expect(detail(primary, uploaded)).resolves.toMatchObject({ images, primary_image_url: primary });
  });
});
