/**
 * Vendor verification files (NID, trade licence, TIN, other): kept in private storage, seen by the owner
 * and platform admins only, and never erased once they have been verified.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const createApp = require('../src/app');
const pool = require('../src/config/database');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const MemberModel = require('../src/models/MemberModel');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const MarketplaceSellerModel = require('../src/models/MarketplaceSellerModel');
const KycDocumentModel = require('../src/models/KycDocumentModel');
const StorageFolders = require('../src/storage/storageFolders');
const { getStorage, resetStorage } = require('../src/storage');
const { planUpload, planDelete, KINDS, MAX_OTHER } = require('../src/marketplace/kycDocumentRules');
const { listMigrations } = require('../src/database/migrations');
const { fakeClient } = require('./helpers/fakeClient');
const { bearer, TENANT_A, USER_A, USER_B, ADMIN_ID } = require('./helpers/auth');

const BIZ = 'b1111111-1111-4111-8111-111111111111';
const DOC = 'e1111111-1111-4111-8111-111111111111';
const OLD = 'e2222222-2222-4222-8222-222222222222';
const FOLDERS = { ownerFolder: 'karim-aaaaaaaa', shopFolder: 'rahim-b1111111' };
const FOLDER = `documents/${FOLDERS.ownerFolder}/${FOLDERS.shopFolder}/verification`;
const PDF = Buffer.from('%PDF-1.7\n%nid\n');
const EXE = Buffer.from('MZ this is a program');
const BASE = '/api/v1/marketplace-seller/kyc/documents';
const ADMIN_BASE = `/api/v1/admin/marketplace/kyc/${BIZ}/documents`;

const doc = (id, kind, extra = {}) => ({ document_uuid: id, kind, verified_at: null, ...extra });

describe('rules', () => {
  it.each([[null], ['new'], ['pending_verification']])('status %s: a replaced file is discarded', (status) => {
    expect(planUpload({ kind: 'tin', status, current: [doc('1', 'tin')] })).toEqual({ keep: [], discard: ['1'], nextStatus: null });
  });

  it('verified: keeps the old file and asks for a new review', () => {
    expect(planUpload({ kind: 'tin', status: 'verified', current: [doc('1', 'tin')] }))
      .toEqual({ keep: ['1'], discard: [], nextStatus: 'pending_verification' });
  });

  it('suspended: keeps the old file and the status', () => {
    expect(planUpload({ kind: 'tin', status: 'suspended', current: [doc('1', 'tin')] }))
      .toEqual({ keep: ['1'], discard: [], nextStatus: null });
  });

  it('never discards a file that was once verified', () => {
    const old = doc('1', 'tin', { verified_at: '2026-11-01' });
    expect(planUpload({ kind: 'tin', status: 'pending_verification', current: [old] }))
      .toMatchObject({ keep: ['1'], discard: [] });
    expect(planDelete({ status: 'pending_verification', document: old })).toBe('keep');
  });

  it.each([[null], ['new'], ['pending_verification']])('status %s: an unverified file can be deleted', (status) => {
    expect(planDelete({ status, document: doc('1', 'tin') })).toBe('discard');
  });

  it.each(['verified', 'suspended'])('%s files cannot be deleted', (status) => {
    expect(() => planDelete({ status, document: doc('1', 'tin') })).toThrow(expect.objectContaining({ statusCode: 409 }));
  });

  it('knows the five kinds, replaces only files of the same kind and never an "other" one', () => {
    expect(KINDS).toEqual(['nid_front', 'nid_back', 'trade_licence', 'tin', 'other']);
    expect(planUpload({ kind: 'nid_back', status: 'new', current: [doc('1', 'nid_front'), doc('2', 'other')] }))
      .toMatchObject({ keep: [], discard: [] });
    expect(planUpload({ kind: 'other', status: 'new', current: [doc('2', 'other')] })).toMatchObject({ discard: [] });
  });

  it('refuses an unknown kind and a sixth "other" file', () => {
    const others = Array.from({ length: MAX_OTHER }, (_, i) => doc(String(i), 'other'));
    expect(MAX_OTHER).toBe(5);
    expect(() => planUpload({ kind: 'passport', status: 'new', current: [] })).toThrow(expect.objectContaining({ statusCode: 400 }));
    expect(() => planUpload({ kind: 'other', status: 'new', current: others })).toThrow(expect.objectContaining({ statusCode: 400 }));
  });
});

describe('migration 038', () => {
  it('creates the table with its kinds and one current file per kind, additively', () => {
    const migration = listMigrations().find((m) => m.version === '038_kyc_documents');
    const text = fs.readFileSync(migration.file, 'utf8');
    expect(text).toMatch(/CREATE TABLE IF NOT EXISTS marketplace\.kyc_documents/);
    KINDS.forEach((kind) => expect(text).toContain(`'${kind}'`));
    expect(text).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS uq_kyc_documents_current[\s\S]*WHERE replaced_at IS NULL AND kind <> 'other'/);
    expect(text).not.toMatch(/\bDROP\b|\bTRUNCATE\b|\bDELETE FROM\b/i);
  });
});

describe('routes', () => {
  let root;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-kyc-'));
    process.env.UPLOAD_LOCAL_PATH = path.join(root, 'public');
    process.env.ATTACHMENTS_PATH = path.join(root, 'private');
    resetStorage();
    pool.query.mockReset();
    pool.query.mockResolvedValue({ rows: [] });
    pool.connect.mockReset();
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({ code: 'vendor_free', features: ['marketplace'], limits: {} });
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(StorageFolders, 'forShop').mockResolvedValue(FOLDERS);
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
  const admin = () => bearer(ADMIN_ID, 'admin');
  const stored = async (key) => getStorage().put('private', key, PDF, 'application/pdf');

  /** The transaction: the shop's status and the files it has now. */
  function tx({ status = null, current = [], insertError = null } = {}) {
    const client = fakeClient([
      [/SELECT verification_status FROM marketplace\.vendor_kyc/, status ? [{ verification_status: status }] : []],
      [/^SELECT document_uuid, kind, verified_at, storage_key FROM marketplace\.kyc_documents/, current],
      [/^INSERT INTO marketplace\.kyc_documents/, (p) => insertError
        || [{ document_uuid: DOC, kind: p[2], file_name: p[3], mime_type: p[4], size_bytes: p[5] }]],
    ]);
    pool.connect.mockResolvedValue(client);
    return client;
  }

  const upload = (body = PDF, kind = 'tin', auth = owner()) =>
    request(createApp()).post(BASE).set(auth).field('kind', kind).attach('file', body, 'টিন.pdf');

  describe('uploading', () => {
    it('stores the file privately under the shop\'s verification folder', async () => {
      const client = tx();
      const res = await upload();

      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ document_uuid: DOC, kind: 'tin', file_name: 'টিন.pdf' });
      expect(JSON.stringify(res.body)).not.toContain('storage_key');
      const [file] = files();
      expect(file).toMatch(new RegExp(`^private/${FOLDER}/[0-9a-f-]{36}\\.pdf$`));
      const [insert] = client.find(/^INSERT INTO marketplace\.kyc_documents/);
      expect(insert.params).toEqual([TENANT_A, BIZ, 'tin', 'টিন.pdf', 'application/pdf', PDF.length, file.slice('private/'.length), USER_A]);
      expect(insert.sql).not.toMatch(/RETURNING.*storage_key/);
      const [lock] = client.find(/pg_advisory_xact_lock/);
      expect(lock.params).toEqual([`marketplace.kyc_documents:${BIZ}`]);
      expect(client.find(/FROM marketplace\.vendor_kyc/)[0].sql).toContain('FOR UPDATE');
      expect(client.find(/^UPDATE marketplace\.vendor_kyc/)).toEqual([]);
    });

    it.each([
      ['a program', EXE],
      ['an empty file', Buffer.alloc(0)],
      ['more than 5 MB', Buffer.concat([PDF, Buffer.alloc(5 * 1024 * 1024)])],
    ])('refuses %s and stores nothing', async (_name, body) => {
      tx();
      expect((await upload(body)).status).toBe(400);
      expect(files()).toEqual([]);
    });

    it('refuses an unknown kind before storing anything', async () => {
      const client = tx();
      expect((await upload(PDF, 'passport')).status).toBe(400);
      expect(files()).toEqual([]);
      expect(client.log).toEqual([]);
    });

    it('discards the file it replaces', async () => {
      const key = `${FOLDER}/old.pdf`;
      await stored(key);
      const client = tx({ status: 'new', current: [doc(OLD, 'tin', { storage_key: key })] });
      expect((await upload()).status).toBe(201);
      const [gone] = client.find(/^DELETE FROM marketplace\.kyc_documents/);
      expect(gone.params).toEqual([BIZ, [OLD]]);
      expect(files()).toHaveLength(1);
      expect(files()[0]).not.toContain('old.pdf');
    });

    it('keeps the verified file and sends the shop back for review', async () => {
      const key = `${FOLDER}/old.pdf`;
      await stored(key);
      const client = tx({ status: 'verified', current: [doc(OLD, 'tin', { storage_key: key })] });
      expect((await upload()).status).toBe(201);
      const [kept] = client.find(/^UPDATE marketplace\.kyc_documents SET replaced_at = NOW\(\)/);
      expect(kept.params).toEqual([BIZ, [OLD]]);
      expect(client.find(/^UPDATE marketplace\.vendor_kyc SET verification_status = 'pending_verification'/)[0].params).toEqual([BIZ]);
      expect(client.find(/^DELETE/)).toEqual([]);
      expect(files()).toHaveLength(2);
    });

    it('removes only the new file when the row cannot be written', async () => {
      const key = `${FOLDER}/old.pdf`;
      await stored(key);
      const client = tx({ status: 'new', current: [doc(OLD, 'tin', { storage_key: key })], insertError: new Error('disk full') });
      jest.spyOn(console, 'error').mockImplementation(() => {});
      const res = await upload();
      expect(res.status).toBe(500);
      expect(res.body.message).not.toContain('disk full');
      expect(client.sqls()).toContain('ROLLBACK');
      expect(files()).toEqual([`private/${key}`]);
    });
  });

  describe('listing, downloading and deleting', () => {
    const row = { document_uuid: DOC, kind: 'tin', file_name: 'টিন.pdf', mime_type: 'application/pdf', size_bytes: PDF.length };
    const key = `${FOLDER}/one.pdf`;
    const found = (rows = [{ ...row, storage_key: key }]) => pool.query.mockResolvedValue({ rows });
    const lastQuery = () => {
      const [text, params] = pool.query.mock.calls.at(-1);
      return { sql: text.replace(/\s+/g, ' '), params };
    };
    const bytes = (req) => req.buffer(true)
      .parse((r, done) => { const parts = []; r.on('data', (c) => parts.push(c)); r.on('end', () => done(null, Buffer.concat(parts))); });

    it('lists the current files of the shop only', async () => {
      found([row]);
      const res = await request(createApp()).get(BASE).set(owner());
      expect(res.body.data).toEqual([row]);
      expect(lastQuery().sql).toContain('WHERE business_uuid = $1 AND replaced_at IS NULL');
      expect(lastQuery().sql).not.toContain('storage_key');
      expect(lastQuery().params).toEqual([BIZ]);
    });

    it('sends a file as a private download', async () => {
      await stored(key);
      found();
      const res = await bytes(request(createApp()).get(`${BASE}/${DOC}/file`).set(owner()));
      expect(res.status).toBe(200);
      expect(res.body).toEqual(PDF);
      expect(res.headers['content-disposition']).toContain('attachment;');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['cache-control']).toBe('private, no-store');
      expect(lastQuery().sql).toContain('WHERE business_uuid = $1 AND document_uuid = $2 AND replaced_at IS NULL');
      expect(lastQuery().params).toEqual([BIZ, DOC]);
    });

    it('answers 404 for another shop\'s file', async () => {
      found([]);
      expect((await request(createApp()).get(`${BASE}/${DOC}/file`).set(owner())).status).toBe(404);
    });

    it('deletes an unverified file and its object', async () => {
      await stored(key);
      const client = tx({ status: 'pending_verification', current: [doc(DOC, 'tin', { storage_key: key })] });
      const res = await request(createApp()).delete(`${BASE}/${DOC}`).set(owner());
      expect(res.status).toBe(200);
      expect(client.find(/^DELETE FROM marketplace\.kyc_documents/)[0].params).toEqual([BIZ, DOC]);
      expect(files()).toEqual([]);
    });

    it('only hides a once-verified file from the vendor', async () => {
      await stored(key);
      const client = tx({ status: 'pending_verification', current: [doc(DOC, 'tin', { storage_key: key, verified_at: '2026-11-01' })] });
      expect((await request(createApp()).delete(`${BASE}/${DOC}`).set(owner())).status).toBe(200);
      expect(client.find(/^UPDATE marketplace\.kyc_documents SET replaced_at = NOW\(\)/)[0].params).toEqual([BIZ, DOC]);
      expect(client.find(/^DELETE/)).toEqual([]);
      expect(files()).toHaveLength(1);
    });

    it('refuses to delete while the shop is verified', async () => {
      const client = tx({ status: 'verified', current: [doc(DOC, 'tin', { storage_key: key })] });
      expect((await request(createApp()).delete(`${BASE}/${DOC}`).set(owner())).status).toBe(409);
      expect(client.find(/^(DELETE|UPDATE)/)).toEqual([]);
    });

    it('answers 404 when deleting a file that is not this shop\'s', async () => {
      tx({ current: [] });
      expect((await request(createApp()).delete(`${BASE}/${DOC}`).set(owner())).status).toBe(404);
    });
  });

  describe('who may see them', () => {
    const attempts = (auth) => {
      const app = createApp();
      return Promise.all([
        request(app).get(BASE).set(auth),
        request(app).post(BASE).set(auth).field('kind', 'tin').attach('file', PDF, 'a.pdf'),
        request(app).get(`${BASE}/${DOC}/file`).set(auth),
        request(app).delete(`${BASE}/${DOC}`).set(auth),
      ]);
    };

    it.each(['manager', 'accountant', 'cashier', 'staff'])('refuses staff with the %s role', async (role) => {
      jest.spyOn(MemberModel, 'findActiveByUser').mockResolvedValue({ tenant_uuid: TENANT_A, business_uuid: BIZ, role });
      const results = await attempts(bearer(USER_B, 'customer'));
      expect(results.map((r) => r.status)).toEqual([403, 403, 403, 403]);
      expect(files()).toEqual([]);
    });

    it('refuses support roles', async () => {
      const results = await attempts(bearer(USER_B, 'grameen_bazaar_support'));
      expect(results.map((r) => r.status)).toEqual([403, 403, 403, 403]);
    });

    it('needs a login', async () => {
      expect((await request(createApp()).get(BASE)).status).toBe(401);
      expect((await request(createApp()).get(ADMIN_BASE)).status).toBe(401);
    });

    it('needs the marketplace in the plan', async () => {
      PlanModel.getForTenant.mockResolvedValue({ code: 'x', features: [], limits: {} });
      expect((await request(createApp()).get(BASE).set(owner())).status).toBe(403);
    });

    it('lets a platform admin list every file, replaced ones too, and download them', async () => {
      const key = `${FOLDER}/one.pdf`;
      await stored(key);
      pool.query.mockResolvedValue({
        rows: [{ document_uuid: DOC, kind: 'tin', file_name: 'a.pdf', mime_type: 'application/pdf', storage_key: key }],
      });
      const list = await request(createApp()).get(ADMIN_BASE).set(admin());
      expect(list.status).toBe(200);
      const sql = pool.query.mock.calls.at(-1)[0];
      expect(sql).toContain('replaced_at');
      expect(sql).not.toContain('replaced_at IS NULL');
      expect(sql).not.toContain('storage_key');
      expect((await request(createApp()).get(`${ADMIN_BASE}/${DOC}/file`).set(admin())).status).toBe(200);
      expect(pool.query.mock.calls.at(-1)[1]).toEqual([BIZ, DOC]);
    });

    it('refuses the vendor on the admin routes', async () => {
      expect((await request(createApp()).get(ADMIN_BASE).set(owner())).status).toBe(403);
      expect((await request(createApp()).get(`${ADMIN_BASE}/${DOC}/file`).set(owner())).status).toBe(403);
    });
  });

  describe('review', () => {
    const answer = () => pool.query.mockResolvedValue({ rows: [{ business_uuid: BIZ }] });

    it('marks the current files verified when the shop is verified', async () => {
      answer();
      await MarketplaceSellerModel.reviewVendorKyc(BIZ, { action: 'verify' });
      const [text, params] = pool.query.mock.calls.find(([t]) => /marketplace\.kyc_documents/.test(t));
      expect(text.replace(/\s+/g, ' '))
        .toContain('UPDATE marketplace.kyc_documents SET verified_at = NOW() WHERE business_uuid = $1 AND replaced_at IS NULL');
      expect(params).toEqual([BIZ]);
    });

    it.each(['reject', 'suspend'])('marks nothing on %s', async (action) => {
      answer();
      const mark = jest.spyOn(KycDocumentModel, 'markVerified');
      await MarketplaceSellerModel.reviewVendorKyc(BIZ, { action, reason: 'অস্পষ্ট' });
      expect(mark).not.toHaveBeenCalled();
    });
  });
});
