/**
 * Phase 5 S8: files attached to a business's records. Kept in private storage, accepted by their content,
 * and read only by a logged-in person of the same tenant and business.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const createApp = require('../src/app');
const { FULL_PLAN } = require('./helpers/plans');
const pool = require('../src/config/database');
const rules = require('../src/attachments/attachmentRules');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const MemberModel = require('../src/models/MemberModel');
const PlanModel = require('../src/models/PlanModel');
const StorageFolders = require('../src/storage/storageFolders');
const { getStorage, resetStorage } = require('../src/storage');
const { listMigrations } = require('../src/database/migrations');
const { bearer, TENANT_A, USER_A, USER_B } = require('./helpers/auth');

const BIZ = 'b1111111-1111-4111-8111-111111111111';
const REC = 'c1111111-1111-4111-8111-111111111111';
const ATT = 'a7777777-7777-4777-8777-777777777777';

const PDF = Buffer.from('%PDF-1.7\n%test\n');
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 0, 0, 0]), Buffer.from('WEBPVP8 ')]);
const EXE = Buffer.from('MZ\x90\x00\x03\x00 this is a program');

const FOLDERS = { ownerFolder: 'karim-uddin-aaaaaaaa', shopFolder: 'rahim-store-b1111111' };
const FOLDER = `documents/${FOLDERS.ownerFolder}/${FOLDERS.shopFolder}/records`;

let root;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-att-'));
  process.env.ATTACHMENTS_PATH = root;
  resetStorage();
  jest.spyOn(StorageFolders, 'forShop').mockResolvedValue(FOLDERS);
  pool.query.mockReset();
  pool.query.mockResolvedValue({ rows: [], rowCount: 0 });
  jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
  jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ);
  jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue(FULL_PLAN);
});
afterEach(() => {
  jest.restoreAllMocks();
  delete process.env.ATTACHMENTS_PATH;
  resetStorage();
  fs.rmSync(root, { recursive: true, force: true });
});

const filesOnDisk = () => fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name);
const sql = () => pool.query.mock.calls.map(([text, params]) => ({ sql: String(text).replace(/\s+/g, ' '), params }));
const owner = () => bearer(USER_A, 'grameen_business_tenant');

/** The database: the record exists (unless `missing`), and one attachment row is stored. */
function db({ missing = false, row = null, insertError = null } = {}) {
  pool.query.mockImplementation(async (text, params) => {
    const q = String(text).replace(/\s+/g, ' ');
    if (/^INSERT INTO core\.attachments/.test(q.trim())) {
      if (insertError) throw insertError;
      return { rows: [{ attachment_uuid: ATT, file_name: params[4], mime_type: params[5], size_bytes: params[6] }] };
    }
    if (/FROM core\.attachments/.test(q)) return { rows: row ? [row] : [] };
    return { rows: missing ? [] : [{ found: 1 }] };
  });
}

const upload = (body, name = 'রশিদ.pdf', fields = { entity_type: 'purchase_order', entity_uuid: REC }, auth = owner()) => {
  let req = request(createApp()).post('/api/v1/attachments').set(auth);
  Object.entries(fields).forEach(([k, v]) => { req = req.field(k, v); });
  return req.attach('file', body, name);
};

describe('what a file really is', () => {
  it('is read from its first bytes', () => {
    expect(rules.sniffType(PDF)).toBe('application/pdf');
    expect(rules.sniffType(JPG)).toBe('image/jpeg');
    expect(rules.sniffType(PNG)).toBe('image/png');
    expect(rules.sniffType(WEBP)).toBe('image/webp');
    expect(rules.sniffType(EXE)).toBeNull();
    expect(rules.sniffType(Buffer.from('<svg xmlns="x">'))).toBeNull();
    expect(rules.sniffType(Buffer.alloc(0))).toBeNull();
  });

  it('keeps a readable name without folders or control characters, ending as the content says', () => {
    expect(rules.cleanName('..\\..\\etc/passwd', 'application/pdf')).toBe('passwd.pdf');
    expect(rules.cleanName('রশিদ ১.PDF', 'application/pdf')).toBe('রশিদ ১.PDF');
    expect(rules.cleanName('photo.jpeg', 'image/jpeg')).toBe('photo.jpeg');
    expect(rules.cleanName('bill.exe', 'image/png')).toBe('bill.png');
    expect(rules.cleanName('a\u0000b"\r\n.pdf', 'application/pdf')).toBe('ab.pdf');
    expect(rules.cleanName('', 'image/webp')).toBe('file.webp');
    expect(rules.cleanName(`${'x'.repeat(400)}.pdf`, 'application/pdf')).toHaveLength(200);
  });

  it('knows the six kinds of record and their rights', () => {
    expect(Object.keys(rules.ENTITIES)).toEqual(['purchase_order', 'supplier_bill', 'expense', 'sale', 'customer', 'supplier']);
    expect(rules.ENTITIES.expense).toMatchObject({ module: 'finance', feature: 'accounting' });
  });
});

describe('migration 034', () => {
  it('creates the table once, additively', () => {
    const migration = listMigrations().find((m) => m.version === '034_attachments');
    const text = fs.readFileSync(migration.file, 'utf8');
    expect(text).toMatch(/CREATE TABLE IF NOT EXISTS core\.attachments/);
    Object.keys(rules.ENTITIES).forEach((type) => expect(text).toContain(`'${type}'`));
    expect(text).not.toMatch(/\bDROP\b|\bTRUNCATE\b|\bDELETE FROM\b/i);
  });
});

describe('migration 036', () => {
  it('adds the storage key once, additively', () => {
    const migration = listMigrations().find((m) => m.version === '036_attachment_storage_key');
    const text = fs.readFileSync(migration.file, 'utf8');
    expect(text).toMatch(/ADD COLUMN IF NOT EXISTS storage_key VARCHAR\(500\)/);
    expect(text).not.toMatch(/\bDROP\b|\bTRUNCATE\b|\bDELETE FROM\b/i);
  });
});

describe('uploading', () => {
  it('stores the file privately under the owner and shop folders and saves its key', async () => {
    db();
    const res = await upload(PDF);

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ attachment_uuid: ATT, file_name: 'রশিদ.pdf', mime_type: 'application/pdf', size_bytes: PDF.length });
    const [stored] = filesOnDisk();
    expect(stored).toMatch(/^[0-9a-f-]{36}\.pdf$/);
    expect(fs.readFileSync(path.join(root, ...FOLDER.split('/'), stored))).toEqual(PDF);
    expect(StorageFolders.forShop).toHaveBeenCalledWith(TENANT_A, BIZ);
    const check = sql().find((c) => /FROM purchasing\.purchase_orders/.test(c.sql));
    expect(check.params).toEqual([TENANT_A, BIZ, REC]);
    const insert = sql().find((c) => /INSERT INTO core\.attachments/.test(c.sql));
    expect(insert.params).toEqual([TENANT_A, BIZ, 'purchase_order', REC, 'রশিদ.pdf', 'application/pdf', PDF.length, stored, USER_A, `${FOLDER}/${stored}`]);
  });

  it.each([
    ['a renamed program', EXE, 'bill.pdf'],
    ['an empty file', Buffer.alloc(0), 'empty.pdf'],
    ['more than 5 MB', Buffer.concat([PDF, Buffer.alloc(5 * 1024 * 1024)]), 'big.pdf'],
  ])('refuses %s and stores nothing', async (_name, body, fileName) => {
    db();
    const res = await upload(body, fileName);
    expect(res.status).toBe(400);
    expect(res.body.message).toBeTruthy();
    expect(filesOnDisk()).toEqual([]);
    expect(sql().some((c) => /INSERT INTO core\.attachments/.test(c.sql))).toBe(false);
  });

  it('refuses a request without a file or with an unknown kind of record', async () => {
    db();
    const none = await request(createApp()).post('/api/v1/attachments').set(owner()).field('entity_type', 'sale').field('entity_uuid', REC);
    expect(none.status).toBe(400);
    expect((await upload(PDF, 'a.pdf', { entity_type: 'user', entity_uuid: REC })).status).toBe(400);
    expect((await upload(PDF, 'a.pdf', { entity_type: 'sale', entity_uuid: 'x' })).status).toBe(400);
    expect(filesOnDisk()).toEqual([]);
  });

  it("answers 404 for a record that is not this business's", async () => {
    db({ missing: true });
    const res = await upload(PDF);
    expect(res.status).toBe(404);
    expect(filesOnDisk()).toEqual([]);
  });

  it('leaves no file behind when the row cannot be written', async () => {
    db({ insertError: new Error('disk full') });
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await upload(PDF);
    expect(res.status).toBe(500);
    expect(res.body.message).not.toContain('disk full');
    expect(filesOnDisk()).toEqual([]);
  });

  it('writes no row when storage refuses the file', async () => {
    db();
    const message = 'ফাইল সংরক্ষণ সেবায় সমস্যা হয়েছে, একটু পরে আবার চেষ্টা করুন';
    jest.spyOn(getStorage(), 'put').mockRejectedValue(Object.assign(new Error(message), { statusCode: 502 }));
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await upload(PDF);
    expect(res.status).toBe(502);
    expect(res.body.message).toBe(message);
    expect(sql().some((c) => /INSERT INTO core\.attachments/.test(c.sql))).toBe(false);
  });
});

describe('rights of staff follow the record', () => {
  const as = (role) => {
    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue({ tenant_uuid: TENANT_A, business_uuid: BIZ, role });
    return bearer(USER_B, 'customer');
  };

  it('a cashier may attach to a sale but not to a purchase order', async () => {
    db();
    const auth = as('cashier');
    expect((await upload(PDF, 'a.pdf', { entity_type: 'sale', entity_uuid: REC }, auth)).status).toBe(201);
    expect((await upload(PDF, 'a.pdf', { entity_type: 'purchase_order', entity_uuid: REC }, auth)).status).toBe(403);
    expect(filesOnDisk()).toHaveLength(1);
  });

  it('warehouse staff may read a purchase order\'s files but not add or delete them', async () => {
    db({ row: { attachment_uuid: ATT, entity_type: 'purchase_order', file_name: 'a.pdf', mime_type: 'application/pdf', stored_name: `${REC}.pdf`, storage_key: `${FOLDER}/${REC}.pdf` } });
    const auth = as('staff');
    const app = createApp();
    expect((await request(app).get(`/api/v1/attachments?entity_type=purchase_order&entity_uuid=${REC}`).set(auth)).status).toBe(200);
    expect((await upload(PDF, 'a.pdf', undefined, auth)).status).toBe(403);
    expect((await request(app).delete(`/api/v1/attachments/${ATT}`).set(auth)).status).toBe(403);
    expect(sql().some((c) => /DELETE FROM core\.attachments/.test(c.sql))).toBe(false);
  });

  it('a person who is not the tenant\'s is refused', async () => {
    db();
    jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue(null);
    expect((await upload(PDF, 'a.pdf', undefined, bearer(USER_B, 'customer'))).status).toBe(403);
  });
});

describe('reading and deleting', () => {
  const stored = `${REC}.png`;
  const row = { attachment_uuid: ATT, entity_type: 'expense', entity_uuid: REC, file_name: 'ভাড়া.png', mime_type: 'image/png', size_bytes: PNG.length, stored_name: stored, storage_key: `${FOLDER}/${stored}` };
  const put = () => {
    fs.mkdirSync(path.join(root, ...FOLDER.split('/')), { recursive: true });
    fs.writeFileSync(path.join(root, ...FOLDER.split('/'), stored), PNG);
  };

  it('needs a login', async () => {
    expect((await request(createApp()).get(`/api/v1/attachments/${ATT}/file`)).status).toBe(401);
  });

  it('lists a record\'s files without the stored names', async () => {
    db({ row: { attachment_uuid: ATT, file_name: 'a.pdf', mime_type: 'application/pdf', size_bytes: 10 } });
    const res = await request(createApp()).get(`/api/v1/attachments?entity_type=expense&entity_uuid=${REC}`).set(owner());
    expect(res.body.data).toEqual([{ attachment_uuid: ATT, file_name: 'a.pdf', mime_type: 'application/pdf', size_bytes: 10 }]);
    const list = sql().find((c) => /FROM core\.attachments/.test(c.sql));
    expect(list.sql).not.toContain('stored_name');
    expect(list.sql).not.toContain('storage_key');
    expect(list.params).toEqual([TENANT_A, BIZ, 'expense', REC]);
  });

  it('sends the file as a download to its tenant and business', async () => {
    put();
    db({ row });
    const res = await request(createApp()).get(`/api/v1/attachments/${ATT}/file`).set(owner()).buffer(true)
      .parse((r, done) => { const parts = []; r.on('data', (c) => parts.push(c)); r.on('end', () => done(null, Buffer.concat(parts))); });
    expect(res.status).toBe(200);
    expect(res.body).toEqual(PNG);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['content-disposition']).toBe(`attachment; filename="file.png"; filename*=UTF-8''${encodeURIComponent('ভাড়া.png')}`);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cache-control']).toBe('private, no-store');
    const find = sql().find((c) => /FROM core\.attachments/.test(c.sql));
    expect(find.params).toEqual([TENANT_A, BIZ, ATT]);
    expect(find.sql).toContain('tenant_uuid = $1 AND business_uuid = $2 AND attachment_uuid = $3');
  });

  it('answers 404 for a row that has no stored object', async () => {
    db({ row: { ...row, storage_key: null } });
    expect((await request(createApp()).get(`/api/v1/attachments/${ATT}/file`).set(owner())).status).toBe(404);
  });

  it("answers 404 for another business's file and when the file is gone from storage", async () => {
    db({ row: null });
    expect((await request(createApp()).get(`/api/v1/attachments/${ATT}/file`).set(owner())).status).toBe(404);
    db({ row });
    expect((await request(createApp()).get(`/api/v1/attachments/${ATT}/file`).set(owner())).status).toBe(404);
  });

  it('removes the row and the file', async () => {
    put();
    pool.query.mockImplementation(async (text) => (
      /FROM core\.attachments|DELETE FROM core\.attachments/.test(String(text)) ? { rows: [row], rowCount: 1 } : { rows: [] }
    ));
    const res = await request(createApp()).delete(`/api/v1/attachments/${ATT}`).set(owner());
    expect(res.status).toBe(200);
    expect(sql().some((c) => /DELETE FROM core\.attachments WHERE tenant_uuid = \$1 AND business_uuid = \$2 AND attachment_uuid = \$3/.test(c.sql))).toBe(true);
    expect(filesOnDisk()).toEqual([]);
  });
});
