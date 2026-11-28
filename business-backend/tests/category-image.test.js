/**
 * Module category images belong to the platform: public storage under platform/categories, accepted by
 * their content, and only from a platform admin.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const createApp = require('../src/app');
const ModuleCategoryModel = require('../src/models/ModuleCategoryModel');
const { getStorage, resetStorage } = require('../src/storage');
const { bearer, ADMIN_ID, USER_A } = require('./helpers/auth');

const CAT = 'c1111111-1111-4111-8111-111111111111';
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 0, 0, 0]), Buffer.from('WEBPVP8 ')]);
const GIF = Buffer.from('GIF89a\x01\x00\x01\x00');
const EXE = Buffer.from('MZ\x90\x00\x03\x00 this is a program');

let root;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-cat-'));
  process.env.UPLOAD_LOCAL_PATH = path.join(root, 'public');
  process.env.ATTACHMENTS_PATH = path.join(root, 'private');
  resetStorage();
  jest.spyOn(ModuleCategoryModel, 'create').mockImplementation(async (data) => ({ category_uuid: CAT, ...data }));
  jest.spyOn(ModuleCategoryModel, 'update').mockImplementation(async (id, data) => ({ category_uuid: id, ...data }));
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
const admin = () => bearer(ADMIN_ID, 'admin');
const create = (body, name = 'a.png', auth = admin(), contentType = 'image/png') =>
  request(createApp()).post('/api/v1/module-categories').set(auth)
    .field('code', 'retail').field('name', 'Retail')
    .attach('image', body, { filename: name, contentType });

describe('category images', () => {
  it.each([['JPG', JPG, 'jpg'], ['PNG', PNG, 'png'], ['WebP', WEBP, 'webp'], ['GIF', GIF, 'gif']])(
    'stores a %s in public storage and saves its link',
    async (_name, body, extension) => {
      const res = await create(body);
      expect(res.status).toBe(201);
      const [stored] = files();
      expect(stored).toMatch(new RegExp(`^public/platform/categories/[0-9a-f-]{36}\\.${extension}$`));
      const url = ModuleCategoryModel.create.mock.calls[0][0].image_url;
      expect(url.endsWith(`/uploads/${stored.slice('public/'.length)}`)).toBe(true);
    },
  );

  it('replaces the image on update', async () => {
    const res = await request(createApp()).put(`/api/v1/module-categories/${CAT}`).set(admin())
      .attach('image', PNG, { filename: 'a.png', contentType: 'image/png' });
    expect(res.status).toBe(200);
    expect(ModuleCategoryModel.update.mock.calls[0][1].image_url).toContain('/uploads/platform/categories/');
  });

  it.each([
    ['a program that calls itself a PNG', EXE],
    ['an empty file', Buffer.alloc(0)],
    ['more than 5 MB', Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)])],
  ])('refuses %s and stores nothing', async (_name, body) => {
    const res = await create(body);
    expect(res.status).toBe(400);
    expect(res.body.message).toBeTruthy();
    expect(files()).toEqual([]);
    expect(ModuleCategoryModel.create).not.toHaveBeenCalled();
  });

  it('saves nothing when storage fails', async () => {
    jest.spyOn(getStorage(), 'put').mockRejectedValue(Object.assign(new Error('সেবায় সমস্যা'), { statusCode: 502 }));
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await create(PNG);
    expect(res.status).toBe(502);
    expect(ModuleCategoryModel.create).not.toHaveBeenCalled();
  });

  it('is for platform admins only', async () => {
    const res = await create(PNG, 'a.png', bearer(USER_A, 'grameen_business_tenant'));
    expect(res.status).toBe(403);
    expect(files()).toEqual([]);
  });
});
