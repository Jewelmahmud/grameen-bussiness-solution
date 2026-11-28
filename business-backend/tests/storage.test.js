/**
 * Where uploaded files live: a local driver for development and tests, an R2 driver for servers. Public
 * files (product and category images) and private files (documents) never share a place.
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const { PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const { assertStorageConfig } = require('../src/storage/config');
const { createLocalDriver } = require('../src/storage/localDriver');
const { createR2Driver, r2ClientOptions } = require('../src/storage/r2Driver');
const { getStorage, resetStorage, PUBLIC, PRIVATE } = require('../src/storage');
const createApp = require('../src/app');

const R2 = {
  STORAGE_DRIVER: 'r2',
  R2_ACCOUNT_ID: 'acc',
  R2_ACCESS_KEY_ID: 'id',
  R2_SECRET_ACCESS_KEY: 'secret',
  R2_PUBLIC_BUCKET: 'pub',
  R2_PRIVATE_BUCKET: 'priv',
  R2_PUBLIC_BASE_URL: 'https://media.example.test/',
};

describe('startup settings', () => {
  it.each(['staging', 'production'])('%s needs r2 with every setting', (NODE_ENV) => {
    expect(() => assertStorageConfig({ NODE_ENV })).toThrow(/STORAGE_DRIVER/);
    expect(() => assertStorageConfig({ NODE_ENV, STORAGE_DRIVER: 'local' })).toThrow(/STORAGE_DRIVER/);
    expect(() => assertStorageConfig({ NODE_ENV, ...R2 })).not.toThrow();
  });

  it.each(Object.keys(R2).filter((name) => name !== 'STORAGE_DRIVER'))('r2 without %s is refused, naming it', (name) => {
    expect(() => assertStorageConfig({ ...R2, [name]: '' })).toThrow(name);
  });

  it('refuses one bucket for both, which would publish the documents', () => {
    expect(() => assertStorageConfig({ ...R2, R2_PRIVATE_BUCKET: ' pub ' }))
      .toThrow(/R2_PUBLIC_BUCKET and R2_PRIVATE_BUCKET/);
  });

  it('development may use local, which is the default', () => {
    expect(() => assertStorageConfig({ NODE_ENV: 'development' })).not.toThrow();
    expect(() => assertStorageConfig({ NODE_ENV: 'test', STORAGE_DRIVER: 'local' })).not.toThrow();
  });

  it('refuses a driver it does not know, such as the old s3 setting', () => {
    expect(() => assertStorageConfig({ STORAGE_DRIVER: 's3' })).toThrow(/STORAGE_DRIVER/);
  });
});

describe('local driver', () => {
  let root;
  let env;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-store-'));
    env = { UPLOAD_LOCAL_PATH: path.join(root, 'public'), ATTACHMENTS_PATH: path.join(root, 'private') };
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  const files = () => fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile());

  it.each([[PUBLIC, 'public'], [PRIVATE, 'private']])('keeps %s objects in their own folder', async (visibility, folder) => {
    const storage = createLocalDriver(env);
    await storage.put(visibility, 'a/b/c.txt', Buffer.from('hello'), 'text/plain');
    expect(fs.readFileSync(path.join(root, folder, 'a', 'b', 'c.txt'), 'utf8')).toBe('hello');
    expect((await storage.get(visibility, 'a/b/c.txt')).toString()).toBe('hello');
  });

  it('answers 404 for a missing object and removes quietly, twice', async () => {
    const storage = createLocalDriver(env);
    await expect(storage.get(PRIVATE, 'none.pdf')).rejects.toMatchObject({ statusCode: 404 });
    await storage.put(PRIVATE, 'x.pdf', Buffer.from('1'), 'application/pdf');
    await storage.remove(PRIVATE, 'x.pdf');
    await storage.remove(PRIVATE, 'x.pdf');
    expect(files()).toEqual([]);
  });

  it.each(['../x', '/x', 'a/../../x', 'a\\..\\..\\x', ''])('refuses the key %p', async (key) => {
    const storage = createLocalDriver(env);
    await expect(storage.put(PUBLIC, key, Buffer.from('1'), 'text/plain')).rejects.toMatchObject({ statusCode: 400 });
    expect(files()).toEqual([]);
  });

  it('refuses an unknown kind of storage', async () => {
    const storage = createLocalDriver(env);
    await expect(storage.put('other', 'a', Buffer.from('1'), 'text/plain')).rejects.toThrow(/visibility/);
  });

  it('never keeps private files inside the public folder', () => {
    expect(() => createLocalDriver({ ...env, ATTACHMENTS_PATH: path.join(root, 'public', 'private') })).toThrow(/outside/);
  });

  it('builds an encoded link under /uploads', () => {
    const storage = createLocalDriver({ ...env, BACKEND_URL: 'http://localhost:3040/' });
    expect(storage.publicUrl('products/a b/ক.jpg')).toBe('http://localhost:3040/uploads/products/a%20b/%E0%A6%95.jpg');
  });
});

describe('r2 driver', () => {
  const make = (send = jest.fn().mockResolvedValue({})) => ({ send, storage: createR2Driver(R2, { send }) });
  const sent = (send) => send.mock.calls[0][0];

  it('connects to the account endpoint and gives up on a request that hangs', () => {
    expect(r2ClientOptions(R2)).toEqual({
      region: 'auto',
      endpoint: 'https://acc.r2.cloudflarestorage.com',
      credentials: { accessKeyId: 'id', secretAccessKey: 'secret' },
      requestHandler: { connectionTimeout: 5000, requestTimeout: 15000, throwOnRequestTimeout: true },
    });
  });

  it('puts a public object with a long cache life', async () => {
    const { send, storage } = make();
    const body = Buffer.from('img');
    await storage.put(PUBLIC, 'products/a.png', body, 'image/png');
    expect(sent(send)).toBeInstanceOf(PutObjectCommand);
    expect(sent(send).input).toEqual({
      Bucket: 'pub', Key: 'products/a.png', Body: body, ContentType: 'image/png',
      CacheControl: 'public, max-age=31536000, immutable',
    });
  });

  it('puts a private object in the private bucket without cache headers', async () => {
    const { send, storage } = make();
    await storage.put(PRIVATE, 'documents/a.pdf', Buffer.from('d'), 'application/pdf');
    expect(sent(send).input.Bucket).toBe('priv');
    expect(sent(send).input).not.toHaveProperty('CacheControl');
  });

  it('reads an object as a buffer', async () => {
    const { send, storage } = make(jest.fn().mockResolvedValue({ Body: { transformToByteArray: async () => new Uint8Array([1, 2]) } }));
    await expect(storage.get(PRIVATE, 'k')).resolves.toEqual(Buffer.from([1, 2]));
    expect(sent(send)).toBeInstanceOf(GetObjectCommand);
    expect(sent(send).input).toEqual({ Bucket: 'priv', Key: 'k' });
  });

  it('removes an object', async () => {
    const { send, storage } = make();
    await storage.remove(PUBLIC, 'k');
    expect(sent(send)).toBeInstanceOf(DeleteObjectCommand);
    expect(sent(send).input).toEqual({ Bucket: 'pub', Key: 'k' });
  });

  it('answers 404 for a missing object', async () => {
    const { storage } = make(jest.fn().mockRejectedValue(Object.assign(new Error('nope'), { name: 'NoSuchKey' })));
    await expect(storage.get(PRIVATE, 'k')).rejects.toMatchObject({ statusCode: 404 });
  });

  it.each([
    ['put', (s) => s.put(PRIVATE, 'k', Buffer.from('1'), 'text/plain')],
    ['get', (s) => s.get(PRIVATE, 'k')],
    ['remove', (s) => s.remove(PRIVATE, 'k')],
  ])('hides the provider message when %s fails', async (_name, run) => {
    const { storage } = make(jest.fn().mockRejectedValue(new Error('AccessDenied for account acc')));
    const error = await run(storage).catch((e) => e);
    expect(error.statusCode).toBe(502);
    expect(error.message).toBe('ফাইল সংরক্ষণ সেবায় সমস্যা হয়েছে, একটু পরে আবার চেষ্টা করুন');
    expect(error.cause.message).toContain('AccessDenied');
  });

  it('links to the public domain with each part encoded', () => {
    expect(make().storage.publicUrl('products/রহিম-1/a.jpg'))
      .toBe(`https://media.example.test/products/${encodeURIComponent('রহিম-1')}/a.jpg`);
  });
});

describe('the app with the local driver', () => {
  let root;
  const saved = { ...process.env };
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-app-'));
    process.env.UPLOAD_LOCAL_PATH = path.join(root, 'public');
    process.env.ATTACHMENTS_PATH = path.join(root, 'private');
    delete process.env.STORAGE_DRIVER;
    resetStorage();
  });
  afterEach(() => {
    process.env = { ...saved };
    resetStorage();
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('builds the storage once', () => {
    expect(getStorage()).toBe(getStorage());
  });

  it('serves public objects to other origins and never private ones', async () => {
    await getStorage().put(PUBLIC, 'products/a.txt', Buffer.from('open'), 'text/plain');
    await getStorage().put(PRIVATE, 'documents/b.txt', Buffer.from('closed'), 'text/plain');
    const app = createApp();
    const open = await request(app).get('/uploads/products/a.txt');
    expect(open.status).toBe(200);
    expect(open.text).toBe('open');
    expect(open.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect((await request(app).get('/uploads/documents/b.txt')).status).toBe(404);
  });
});
