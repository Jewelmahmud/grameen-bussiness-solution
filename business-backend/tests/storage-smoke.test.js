/** The check run against the real buckets after setup: both work, and only the public one has an address. */
const { smoke } = require('../src/storage/smoke');

/** Storage in memory; `served` is what the public web address answers for a link. */
function setup({ corrupt = false, publicStatus = 200, privateStatus = 404 } = {}) {
  const objects = new Map();
  const calls = [];
  const storage = {
    async put(visibility, key, body) { calls.push(['put', visibility, key]); objects.set(`${visibility}:${key}`, body); },
    async get(visibility, key) {
      calls.push(['get', visibility, key]);
      return corrupt ? Buffer.from('other') : objects.get(`${visibility}:${key}`);
    },
    async remove(visibility, key) { calls.push(['remove', visibility, key]); objects.delete(`${visibility}:${key}`); },
    publicUrl: (key) => `https://media.example.test/${key}`,
  };
  const fetchFn = jest.fn(async (url) => {
    const key = url.replace('https://media.example.test/', '');
    return { status: objects.has(`public:${key}`) ? publicStatus : privateStatus };
  });
  return { storage, fetchFn, objects, calls };
}

describe('storage smoke check', () => {
  it('passes and leaves nothing behind', async () => {
    const t = setup();
    await expect(smoke(t)).resolves.toEqual({ ok: true });
    expect(t.objects.size).toBe(0);
    expect(t.fetchFn).toHaveBeenCalledTimes(2);
    const keys = t.calls.filter(([op]) => op === 'put').map(([, , key]) => key);
    expect(new Set(keys).size).toBe(2);
    keys.forEach((key) => expect(key).toMatch(/^smoke\/[0-9a-f-]{36}\.txt$/));
  });

  it.each([
    ['public read', { corrupt: true }],
    ['public link', { publicStatus: 403 }],
    ['private object has no public address', { privateStatus: 200 }],
  ])('names the failing step "%s" and still cleans up', async (step, options) => {
    const t = setup(options);
    await expect(smoke(t)).resolves.toMatchObject({ ok: false, step });
    expect(t.objects.size).toBe(0);
  });

  it('names a step whose storage call throws', async () => {
    const t = setup();
    t.storage.put = async () => { throw new Error('denied'); };
    await expect(smoke(t)).resolves.toEqual({ ok: false, step: 'public write', reason: 'denied' });
  });
});
