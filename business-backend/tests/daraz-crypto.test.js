jest.mock('../src/config/database', () => require('./helpers/noDb'));

const { loadDarazConfig } = require('../src/daraz/config');
const { encryptToken, decryptToken } = require('../src/daraz/tokenCipher');
const { signRequest } = require('../src/daraz/signing');

const key = Buffer.alloc(32, 7);
const full = {
  DARAZ_ENABLED: 'true',
  DARAZ_APP_KEY: 'k',
  DARAZ_APP_SECRET: 's',
  DARAZ_REDIRECT_URI: 'https://erp.test/cb',
  DARAZ_TOKEN_KEY: key.toString('base64'),
};

describe('signRequest', () => {
  it('matches the example in the Daraz "HTTP request sample" guide', () => {
    expect(signRequest('/order/get', {
      timestamp: '1517820392000', order_id: '1234', sign_method: 'sha256', app_key: '123456', access_token: 'test',
    }, 'helloworld')).toBe('4190D32361CFB9581350222F345CB77F3B19F0E31D162316848A2C1FFD5FAB4A');
  });

  it('leaves out "sign" and empty values', () => {
    expect(signRequest('/a', { x: '1', sign: 'zz', y: '', z: undefined, n: null }, 's'))
      .toBe(signRequest('/a', { x: '1' }, 's'));
  });

  it('keeps zero and false, which are real values', () => {
    expect(signRequest('/a', { offset: 0 }, 's')).toBe(signRequest('/a', { offset: '0' }, 's'));
    expect(signRequest('/a', { offset: 0 }, 's')).not.toBe(signRequest('/a', {}, 's'));
    expect(signRequest('/a', { flag: false }, 's')).toBe(signRequest('/a', { flag: 'false' }, 's'));
  });

  it('sorts names by code unit order, upper case before lower case', () => {
    const expected = require('crypto').createHmac('sha256', 's').update('/aB2a1').digest('hex').toUpperCase();
    expect(signRequest('/a', { a: '1', B: '2' }, 's')).toBe(expected);
  });
});

describe('token cipher', () => {
  it('encrypts with a fresh IV each time and decrypts back', () => {
    const a = encryptToken('tok-123', key);
    expect(a).toMatch(/^v1\./);
    expect(a).not.toContain('tok-123');
    expect(encryptToken('tok-123', key)).not.toBe(a);
    expect(decryptToken(a, key)).toBe('tok-123');
  });

  it('uses the format v1.<iv>.<tag>.<data> with a 12-byte IV and a 16-byte tag', () => {
    const parts = encryptToken('টোকেন-123', key).split('.');
    expect(parts).toHaveLength(4);
    expect(Buffer.from(parts[1], 'base64')).toHaveLength(12);
    expect(Buffer.from(parts[2], 'base64')).toHaveLength(16);
    expect(decryptToken(parts.join('.'), key)).toBe('টোকেন-123');
  });

  it('rejects another key and changed data', () => {
    const a = encryptToken('tok-123', key);
    expect(() => decryptToken(a, Buffer.alloc(32, 8))).toThrow();
    expect(() => decryptToken(a.slice(0, -4) + 'AAAA', key)).toThrow();
  });

  it('rejects a shortened authentication tag', () => {
    const [version, iv, tag, data] = encryptToken('tok-123', key).split('.');
    const short = Buffer.from(tag, 'base64').subarray(0, 4).toString('base64');
    expect(() => decryptToken([version, iv, short, data].join('.'), key)).toThrow();
  });

  it('rejects an unknown format without repeating the input', () => {
    const [, iv, tag, data] = encryptToken('tok-123', key).split('.');
    for (const blob of ['plain-secret-token', `v2.${iv}.${tag}.${data}`, `v1.${iv}.${tag}`, '']) {
      expect(() => decryptToken(blob, key)).toThrow('Unreadable encrypted token');
    }
  });
});

describe('loadDarazConfig', () => {
  it('is off with no settings and names what is missing', () => {
    expect(loadDarazConfig({})).toMatchObject({
      enabled: false,
      ready: false,
      tokenKey: null,
      missing: ['DARAZ_APP_KEY', 'DARAZ_APP_SECRET', 'DARAZ_REDIRECT_URI', 'DARAZ_TOKEN_KEY'],
    });
  });

  it('is ready with every setting, using the fixed Daraz addresses', () => {
    const config = loadDarazConfig(full);
    expect(config).toMatchObject({
      enabled: true,
      ready: true,
      missing: [],
      appKey: 'k',
      appSecret: 's',
      redirectUri: 'https://erp.test/cb',
      apiBase: 'https://api.daraz.com.bd/rest',
      authApiBase: 'https://api.daraz.com.bd/rest',
      authUrl: 'https://api.daraz.com.bd/oauth/authorize',
    });
    expect(config.tokenKey.equals(key)).toBe(true);
  });

  it.each([undefined, '', 'false', '1', 'yes'])('stays off when DARAZ_ENABLED is %p', (value) => {
    expect(loadDarazConfig({ ...full, DARAZ_ENABLED: value }))
      .toMatchObject({ enabled: false, ready: false, missing: [] });
  });

  it.each([
    'c2hvcnQ=',
    Buffer.alloc(33, 7).toString('base64'),
    `${key.toString('base64')}!!`,
    'not base64 at all',
  ])('reports a token key that is not base64 of 32 bytes: %p', (value) => {
    expect(loadDarazConfig({ ...full, DARAZ_TOKEN_KEY: value }))
      .toMatchObject({ ready: false, tokenKey: null, missing: ['DARAZ_TOKEN_KEY'] });
  });

  it('treats a blank setting as missing', () => {
    expect(loadDarazConfig({ ...full, DARAZ_APP_SECRET: '   ' }))
      .toMatchObject({ ready: false, missing: ['DARAZ_APP_SECRET'] });
  });

  it('lets the API addresses be changed, the auth one following the API one by default', () => {
    expect(loadDarazConfig({ ...full, DARAZ_API_BASE: 'https://api.test/rest' }))
      .toMatchObject({ apiBase: 'https://api.test/rest', authApiBase: 'https://api.test/rest' });
    expect(loadDarazConfig({ ...full, DARAZ_AUTH_API_BASE: 'https://auth.test/rest' }))
      .toMatchObject({ apiBase: 'https://api.daraz.com.bd/rest', authApiBase: 'https://auth.test/rest' });
  });

  it('lets the authorise address be changed', () => {
    expect(loadDarazConfig({ ...full, DARAZ_AUTH_URL: ' https://sign-in.test/oauth/authorize ' }).authUrl)
      .toBe('https://sign-in.test/oauth/authorize');
    expect(loadDarazConfig({ ...full, DARAZ_AUTH_URL: '  ' }).authUrl)
      .toBe('https://api.daraz.com.bd/oauth/authorize');
  });

  it('reads process.env when no env is given', () => {
    const before = process.env.DARAZ_ENABLED;
    process.env.DARAZ_ENABLED = 'true';
    try {
      expect(loadDarazConfig().enabled).toBe(true);
    } finally {
      if (before === undefined) delete process.env.DARAZ_ENABLED;
      else process.env.DARAZ_ENABLED = before;
    }
  });
});
