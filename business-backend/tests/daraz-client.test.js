jest.mock('../src/config/database', () => require('./helpers/noDb'));

const { createDarazClient, DarazError } = require('../src/daraz/client');
const { signRequest } = require('../src/daraz/signing');

const NOW = 1700000000000;
const config = {
  appKey: '123456',
  appSecret: 'app-secret-value',
  apiBase: 'https://api.daraz.com.bd/rest',
  authApiBase: 'https://auth.daraz.test/rest',
};

const reply = (body, status = 200) => jest.fn(async () => new Response(
  typeof body === 'string' ? body : JSON.stringify(body),
  { status },
));

const ok = () => reply({ code: '0', data: { seller_id: '9' }, request_id: 'req-1' });

const build = (fetchFn, extra = {}) => createDarazClient({ config, fetchFn, now: () => NOW, ...extra });

const failure = async (promise) => {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected the call to fail');
};

const sentTo = (fetchFn) => {
  const [url, options] = fetchFn.mock.calls[0];
  return { url, options };
};

afterEach(() => jest.restoreAllMocks());

describe('requests', () => {
  it('sends a signed GET with the common parameters in the URL', async () => {
    const fetchFn = ok();
    await build(fetchFn).call({ path: '/seller/get', accessToken: 'access-token-value' });

    expect(fetchFn).toHaveBeenCalledTimes(1);
    const { url, options } = sentTo(fetchFn);
    expect(url.startsWith('https://api.daraz.com.bd/rest/seller/get?')).toBe(true);
    expect(options.method).toBe('GET');
    expect(options.body).toBeUndefined();

    const { sign, ...others } = Object.fromEntries(new URL(url).searchParams);
    expect(others).toEqual({
      app_key: '123456',
      timestamp: String(NOW),
      sign_method: 'sha256',
      access_token: 'access-token-value',
    });
    expect(sign).toBe(signRequest('/seller/get', others, config.appSecret));
    expect(url).not.toContain(config.appSecret);
  });

  it('sends POST parameters as a form body and none in the URL', async () => {
    const fetchFn = ok();
    await build(fetchFn).call({
      path: '/product/create',
      method: 'POST',
      params: { payload: '<Request>a & b = শার্ট</Request>' },
      accessToken: 'access-token-value',
    });

    const { url, options } = sentTo(fetchFn);
    expect(url).toBe('https://api.daraz.com.bd/rest/product/create');
    expect(options.method).toBe('POST');
    expect(options.headers['content-type']).toMatch(/^application\/x-www-form-urlencoded/);

    const { sign, ...others } = Object.fromEntries(new URLSearchParams(options.body));
    expect(others).toEqual({
      payload: '<Request>a & b = শার্ট</Request>',
      app_key: '123456',
      timestamp: String(NOW),
      sign_method: 'sha256',
      access_token: 'access-token-value',
    });
    expect(sign).toBe(signRequest('/product/create', others, config.appSecret));
  });

  it('sends exactly what it signs: empty values are left out, zero and false are kept', async () => {
    const fetchFn = ok();
    await build(fetchFn).call({
      path: '/orders/get',
      params: { a: '', b: undefined, c: null, offset: 0, flag: false },
    });

    const { sign, ...others } = Object.fromEntries(new URL(sentTo(fetchFn).url).searchParams);
    expect(others).toEqual({
      offset: '0', flag: 'false', app_key: '123456', timestamp: String(NOW), sign_method: 'sha256',
    });
    expect(sign).toBe(signRequest('/orders/get', others, config.appSecret));
  });

  it('does not let a caller replace the common parameters', async () => {
    const fetchFn = ok();
    await build(fetchFn).call({
      path: '/seller/get',
      params: { app_key: 'other', timestamp: 1, sign_method: 'md5', sign: 'forged', access_token: 'other' },
    });

    const { sign, ...others } = Object.fromEntries(new URL(sentTo(fetchFn).url).searchParams);
    expect(others).toEqual({ app_key: '123456', timestamp: String(NOW), sign_method: 'sha256' });
    expect(sign).toBe(signRequest('/seller/get', others, config.appSecret));
  });

  it.each([
    ['an object', { id: 1 }],
    ['an array', [1, 2]],
    ['a function', () => 'x'],
  ])('refuses %s as a parameter value without sending anything', async (_label, value) => {
    const fetchFn = ok();
    const error = await failure(build(fetchFn).call({ path: '/orders/get', params: { filter: value } }));

    expect(error).toBeInstanceOf(TypeError);
    expect(error.message).toBe('Daraz parameter "filter" must be a string, number or boolean');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('uses the auth address for a path starting with /auth/', async () => {
    const fetchFn = ok();
    await build(fetchFn).call({ path: '/auth/token/create', params: { code: 'auth-code-value' } });
    expect(sentTo(fetchFn).url.startsWith('https://auth.daraz.test/rest/auth/token/create?')).toBe(true);
  });

  it('does not double the slash when a base address ends with one', async () => {
    const fetchFn = jest.fn(async () => new Response(JSON.stringify({ code: '0' })));
    const client = createDarazClient({
      config: { ...config, apiBase: 'https://api.test/rest/', authApiBase: 'https://auth.test/rest//' },
      fetchFn,
    });
    await client.call({ path: '/seller/get', method: 'POST' });
    await client.call({ path: '/auth/token/create', method: 'POST' });

    expect(fetchFn.mock.calls.map(([url]) => url)).toEqual([
      'https://api.test/rest/seller/get',
      'https://auth.test/rest/auth/token/create',
    ]);
  });

  it('uses the global fetch and the clock when none is given', async () => {
    const spy = jest.spyOn(global, 'fetch').mockImplementation(ok());
    const before = Date.now();
    await createDarazClient({ config }).call({ path: '/seller/get' });

    const timestamp = Number(new URL(spy.mock.calls[0][0]).searchParams.get('timestamp'));
    expect(timestamp).toBeGreaterThanOrEqual(before);
    expect(timestamp).toBeLessThanOrEqual(Date.now());
  });
});

describe('answers', () => {
  it('resolves to the whole body when the code is "0"', async () => {
    const body = { code: '0', data: { name: 'shop' }, request_id: 'req-1' };
    await expect(build(reply(body)).call({ path: '/seller/get' })).resolves.toEqual(body);
  });

  it.each(['IllegalAccessToken', 'IllegalRefreshToken'])('reports %s as a failed sign-in', async (code) => {
    const error = await failure(build(reply({ code, type: 'ISV', message: 'm', request_id: 'r' }))
      .call({ path: '/seller/get' }));

    expect(error).toBeInstanceOf(DarazError);
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({
      name: 'DarazError', message: 'm', code, type: 'ISV', requestId: 'r', httpStatus: 200,
      authFailed: true, retryable: false,
    });
  });

  it('reports IncompleteSignature as neither a failed sign-in nor retryable', async () => {
    const error = await failure(build(reply({ code: 'IncompleteSignature', type: 'ISV', message: 'm' }))
      .call({ path: '/seller/get' }));
    expect(error).toMatchObject({ authFailed: false, retryable: false, requestId: null });
  });

  it.each(['901', '6', '1000', 901])('marks code %p as retryable', async (code) => {
    const error = await failure(build(reply({ code, type: 'ISV', message: 'm' })).call({ path: '/seller/get' }));
    expect(error).toMatchObject({ code: String(code), retryable: true, authFailed: false });
  });

  it('marks an ISP error as retryable', async () => {
    const error = await failure(build(reply({ code: 'ServiceUnavailable', type: 'ISP', message: 'm' }))
      .call({ path: '/seller/get' }));
    expect(error).toMatchObject({ type: 'ISP', retryable: true });
  });

  it.each([429, 500, 502, 503])('marks HTTP %p as retryable', async (status) => {
    const error = await failure(build(reply({ code: 'X', type: 'ISV', message: 'm' }, status))
      .call({ path: '/seller/get' }));
    expect(error).toMatchObject({ httpStatus: status, retryable: true });
  });

  it('does not retry another HTTP 4xx answer that has a Daraz code', async () => {
    const error = await failure(build(reply({ code: 'MissingParameter', type: 'ISV', message: 'm' }, 400))
      .call({ path: '/seller/get' }));
    expect(error).toMatchObject({ httpStatus: 400, retryable: false, authFailed: false });
  });

  it('fails on an HTTP error even when the body says "0"', async () => {
    const error = await failure(build(reply({ code: '0' }, 503)).call({ path: '/seller/get' }));
    expect(error).toMatchObject({ httpStatus: 503, retryable: true, message: 'Daraz request failed' });
  });

  it.each([
    ['HTML', '<html>Bad gateway</html>'],
    ['nothing', ''],
    ['JSON null', 'null'],
    ['a JSON string', '"text"'],
    ['an object without a code', '{"hello":"world"}'],
  ])('marks a body of %s as unreadable and retryable', async (_label, body) => {
    const error = await failure(build(reply(body)).call({ path: '/seller/get' }));
    expect(error).toBeInstanceOf(DarazError);
    expect(error).toMatchObject({
      message: 'Daraz returned an unreadable response', code: null, httpStatus: 200,
      retryable: true, authFailed: false,
    });
  });

  it('marks a network error as retryable, without repeating the request in the message', async () => {
    const fetchFn = jest.fn(async (url) => { throw new TypeError(`fetch failed for ${url}`); });
    const error = await failure(build(fetchFn).call({ path: '/seller/get', accessToken: 'access-token-value' }));

    expect(error).toBeInstanceOf(DarazError);
    expect(error).toMatchObject({
      message: 'Daraz request failed', code: null, httpStatus: null, retryable: true, authFailed: false,
    });
    expect(error.cause).toBeUndefined();
    expect(JSON.stringify({ ...error, message: error.message, stack: error.stack }))
      .not.toContain('access-token-value');
  });

  const networkFailure = (cause) => jest.fn(async (url) => {
    throw Object.assign(new TypeError(`fetch failed for ${url}`), { cause });
  });

  it.each(['ENOTFOUND', 'ECONNRESET', 'CERT_HAS_EXPIRED', 'UND_ERR_CONNECT_TIMEOUT'])(
    'adds the cause code %s of a network or TLS failure to the message, and nothing else',
    async (code) => {
      const logCall = jest.fn(async () => {});
      const cause = Object.assign(new Error('getaddrinfo failed for secret.host'), { code });
      const error = await failure(build(networkFailure(cause), { logCall })
        .call({ path: '/seller/get', accessToken: 'access-token-value' }));

      expect(error.message).toBe(`Daraz request failed (${code})`);
      expect(error).toMatchObject({ code: null, retryable: true });
      expect(error.cause).toBeUndefined();
      expect(logCall.mock.calls[0][0].message).toBe(error.message);
    },
  );

  it.each([
    ['no code', new Error('x')],
    ['a code holding an address', { code: 'https://api.test/rest?access_token=abc' }],
    ['a lower case code', { code: 'enotfound' }],
    ['a code with a space', { code: 'BAD CODE' }],
    ['a number as code', { code: 23 }],
    ['a list as code', { code: ['ENOTFOUND'] }],
  ])('leaves out a cause with %s', async (_label, cause) => {
    const error = await failure(build(networkFailure(cause)).call({ path: '/seller/get' }));
    expect(error.message).toBe('Daraz request failed');
  });

  it('stops after 15000 ms and marks the timeout as retryable', async () => {
    const timeout = jest.spyOn(AbortSignal, 'timeout').mockImplementation(
      () => AbortSignal.abort(new DOMException('The operation timed out.', 'TimeoutError')),
    );
    const fetchFn = jest.fn(async (_url, { signal }) => {
      if (signal.aborted) throw signal.reason;
      return new Response('{"code":"0"}');
    });
    const error = await failure(build(fetchFn).call({ path: '/seller/get' }));

    expect(timeout).toHaveBeenCalledWith(15000);
    expect(error).toMatchObject({ message: 'Daraz request timed out', httpStatus: null, retryable: true });
  });

  it('marks a body that cannot be read to the end as retryable', async () => {
    const fetchFn = jest.fn(async () => ({
      status: 200,
      text: async () => { throw new DOMException('The operation timed out.', 'TimeoutError'); },
    }));
    const error = await failure(build(fetchFn).call({ path: '/seller/get' }));
    expect(error).toMatchObject({ message: 'Daraz request timed out', httpStatus: 200, retryable: true });
  });
});

describe('call log', () => {
  const secrets = ['access-token-value', 'app-secret-value', 'auth-code-value', 'refresh-token-value'];
  const request = {
    path: '/auth/token/refresh',
    method: 'POST',
    params: { code: 'auth-code-value', refresh_token: 'refresh-token-value' },
    accessToken: 'access-token-value',
    businessUuid: 'business-1',
  };

  it('records a success once, with no secrets', async () => {
    const logCall = jest.fn(async () => {});
    const clock = jest.fn().mockReturnValueOnce(NOW).mockReturnValueOnce(NOW + 250);
    const fetchFn = reply({ code: '0', access_token: 'new-access', request_id: 'req-1' });
    await createDarazClient({ config, fetchFn, now: clock, logCall }).call(request);

    expect(logCall).toHaveBeenCalledTimes(1);
    expect(logCall.mock.calls[0][0]).toEqual({
      businessUuid: 'business-1', path: '/auth/token/refresh', httpStatus: 200, code: '0',
      errorType: null, requestId: 'req-1', durationMs: 250, message: null,
    });
    const logged = JSON.stringify(logCall.mock.calls);
    for (const secret of [...secrets, 'new-access']) expect(logged).not.toContain(secret);
  });

  it('records a Daraz failure once, with its code and message', async () => {
    const logCall = jest.fn(async () => {});
    const fetchFn = reply({ code: 'IllegalRefreshToken', type: 'ISV', message: 'm', request_id: 'r' });
    await failure(build(fetchFn, { logCall }).call(request));

    expect(logCall).toHaveBeenCalledTimes(1);
    expect(logCall.mock.calls[0][0]).toEqual({
      businessUuid: 'business-1', path: '/auth/token/refresh', httpStatus: 200, code: 'IllegalRefreshToken',
      errorType: 'ISV', requestId: 'r', durationMs: 0, message: 'm',
    });
    const logged = JSON.stringify(logCall.mock.calls);
    for (const secret of secrets) expect(logged).not.toContain(secret);
  });

  it.each([
    ['a network error', jest.fn(async () => { throw new TypeError(secrets.join(' ')); })],
    ['an unreadable body', reply(secrets.join(' '))],
  ])('records %s once, with no secrets', async (_label, fetchFn) => {
    const logCall = jest.fn(async () => {});
    await failure(build(fetchFn, { logCall }).call(request));

    expect(logCall).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(logCall.mock.calls);
    for (const secret of secrets) expect(logged).not.toContain(secret);
  });

  it('removes secrets that Daraz repeats in its message', async () => {
    const logCall = jest.fn(async () => {});
    const fetchFn = reply({ code: 'X', type: 'ISV', message: `bad ${secrets.join(' ')} end` });
    const error = await failure(build(fetchFn, { logCall }).call(request));

    const expected = 'bad [redacted] [redacted] [redacted] [redacted] end';
    expect(error.message).toBe(expected);
    expect(logCall.mock.calls[0][0].message).toBe(expected);
  });

  it('keeps the result when the log fails', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const logCall = jest.fn(async () => { throw new Error('log is down'); });

    await expect(build(ok(), { logCall }).call({ path: '/seller/get' })).resolves.toMatchObject({ code: '0' });
    const error = await failure(build(reply({ code: 'X', message: 'm' }), { logCall })
      .call({ path: '/seller/get' }));

    expect(error).toMatchObject({ name: 'DarazError', message: 'm' });
    expect(logCall).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
