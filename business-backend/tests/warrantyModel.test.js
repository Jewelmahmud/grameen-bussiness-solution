jest.mock('../src/config/database', () => require('./helpers/noDb'));

const pool = require('../src/config/database');
const WarrantyModel = require('../src/models/WarrantyModel');

const T = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BIZ_T = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const S_T = { tenantUuid: T, businessUuid: BIZ_T };
const U = '11111111-1111-4111-8111-111111111111';
const W = '99999999-9999-4999-8999-999999999999';
const C = '88888888-8888-4888-8888-888888888888';
const TODAY = '2026-11-19';

const ROW = {
  warranty_uuid: W, warranty_number: 'WAR-1', product_uuid: 'p', product_name: 'ফোন', order_uuid: 'o',
  order_number: 'POS-1', sale_date: new Date(2026, 0, 3), warranty_type: 'company', warranty_period: 12,
  expiry_date: new Date(2027, 0, 3), serial_number: null, imei: '352099001761481', customer_name: 'রহিম',
  customer_phone: '1712345678', status: 'active',
};

/** Answer pool.query by first matching [regex, rows] rule; record calls. */
function db(rules) {
  pool.query.mockReset();
  pool.query.mockImplementation(async (sql, params) => {
    const text = String(sql).replace(/\s+/g, ' ');
    const rule = rules.find(([re]) => re.test(text));
    const rows = rule ? (typeof rule[1] === 'function' ? rule[1](params) : rule[1]) : [];
    return { rows, rowCount: rows.length };
  });
}
const calls = () => pool.query.mock.calls.map(([sql, params]) => ({ sql: String(sql).replace(/\s+/g, ' '), params }));

describe('WarrantyModel.lookup', () => {
  it('searches invoice, serial, IMEI and phone in one tenant-scoped query', async () => {
    db([[/FROM warranty\.warranties/, [ROW]]]);
    await WarrantyModel.lookup(S_T, '+880 1712-345678', TODAY);
    const [{ sql, params }] = calls();
    expect(sql).toMatch(/w\.tenant_uuid = \$1/);
    expect(sql).toMatch(/o\.order_number = \$2 OR w\.serial_number = \$2 OR w\.imei = \$3 OR w\.customer_phone = \$4/);
    expect(params).toEqual([T, '+880 1712-345678', '8801712345678', '1712345678']);
    expect(sql).toMatch(/LIMIT 50/);
  });

  it('passes null phone when the query is not a phone number', async () => {
    db([[/FROM warranty\.warranties/, []]]);
    await WarrantyModel.lookup(S_T, 'POS-1', TODAY);
    expect(calls()[0].params[3]).toBeNull();
  });

  it('adds validity against today and plain dates', async () => {
    db([[/FROM warranty\.warranties/, [ROW]]]);
    const [r] = await WarrantyModel.lookup(S_T, 'POS-1', TODAY);
    expect(r).toMatchObject({ sale_date: '2026-01-03', expiry_date: '2027-01-03', valid: true, days_left: 45 });
  });

  it('a void warranty is never valid', async () => {
    db([[/FROM warranty\.warranties/, [{ ...ROW, status: 'void' }]]]);
    const [r] = await WarrantyModel.lookup(S_T, 'POS-1', TODAY);
    expect(r.valid).toBe(false);
  });
});

describe('WarrantyModel.list', () => {
  it('filters by status and expiring window, tenant-scoped, capped', async () => {
    db([[/FROM warranty\.warranties/, [ROW]]]);
    await WarrantyModel.list(S_T, { status: 'active', expiringWithinDays: 30, limit: 999, today: TODAY });
    const [{ sql, params }] = calls();
    expect(sql).toMatch(/w\.tenant_uuid = \$1/);
    expect(sql).toMatch(/w\.status = \$\d/);
    expect(sql).toMatch(/w\.expiry_date BETWEEN \$\d+ AND \$\d+/);
    expect(params).toEqual(expect.arrayContaining([T, 'active', '2026-11-19', '2026-12-19', 200]));
  });
});

describe('WarrantyModel.get', () => {
  it('404 for a warranty of another tenant', async () => {
    db([]);
    await expect(WarrantyModel.get(S_T, W, TODAY)).rejects.toMatchObject({ statusCode: 404 });
  });
  it('returns the warranty with its claims', async () => {
    db([[/FROM warranty\.claims/, [{ claim_uuid: C, status: 'pending' }]], [/FROM warranty\.warranties/, [ROW]]]);
    const w = await WarrantyModel.get(S_T, W, TODAY);
    expect(w.claims).toHaveLength(1);
    expect(w.valid).toBe(true);
  });
  it('400 for a malformed id', async () => {
    await expect(WarrantyModel.get(S_T, 'nope', TODAY)).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe('WarrantyModel.createClaim', () => {
  const expired = { ...ROW, expiry_date: new Date(2026, 10, 16) };
  const insertRule = [/^ ?INSERT INTO warranty\.claims/, (p) => [{ claim_uuid: C, claim_number: p[1], status: 'pending' }]];

  it('creates a pending claim on a valid warranty', async () => {
    db([insertRule, [/FROM warranty\.warranties/, [ROW]]]);
    const c = await WarrantyModel.createClaim(S_T, W, { issueDescription: 'স্ক্রিন কাজ করে না', claimType: 'repair', userId: U }, TODAY);
    expect(c.status).toBe('pending');
    const ins = calls().find((x) => /INSERT INTO warranty\.claims/.test(x.sql));
    expect(ins.params).toEqual(expect.arrayContaining([T, W, 'p', TODAY, 'স্ক্রিন কাজ করে না', 'repair', U]));
    expect(ins.params[1]).toMatch(/^CLM-/);
  });

  it('needs an issue description', async () => {
    db([[/FROM warranty\.warranties/, [ROW]]]);
    await expect(WarrantyModel.createClaim(S_T, W, { issueDescription: ' ' }, TODAY)).rejects.toMatchObject({ statusCode: 400 });
  });

  it('refuses an expired warranty', async () => {
    db([[/FROM warranty\.warranties/, [expired]]]);
    await expect(WarrantyModel.createClaim(S_T, W, { issueDescription: 'x' }, TODAY))
      .rejects.toMatchObject({ statusCode: 400, message: 'Warranty has expired' });
  });

  it('override on an expired warranty needs a note, and the note is kept', async () => {
    db([insertRule, [/FROM warranty\.warranties/, [expired]]]);
    await expect(WarrantyModel.createClaim(S_T, W, { issueDescription: 'x', overrideExpired: true }, TODAY))
      .rejects.toMatchObject({ statusCode: 400 });
    await WarrantyModel.createClaim(S_T, W, { issueDescription: 'x', overrideExpired: true, notes: 'পুরনো গ্রাহক' }, TODAY);
    const ins = calls().find((x) => /INSERT INTO warranty\.claims/.test(x.sql));
    expect(ins.params.find((p) => typeof p === 'string' && p.includes('পুরনো গ্রাহক'))).toMatch(/expired/i);
  });

  it('404 for another tenant\'s warranty', async () => {
    db([]);
    await expect(WarrantyModel.createClaim(S_T, W, { issueDescription: 'x' }, TODAY)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('rejects an unknown claim type', async () => {
    db([[/FROM warranty\.warranties/, [ROW]]]);
    await expect(WarrantyModel.createClaim(S_T, W, { issueDescription: 'x', claimType: 'magic' }, TODAY))
      .rejects.toMatchObject({ statusCode: 400 });
  });
});

describe('WarrantyModel.updateClaim', () => {
  const claim = (status) => [/^ ?SELECT .* FROM warranty\.claims/, [{ claim_uuid: C, status }]];
  const update = [/^ ?UPDATE warranty\.claims/, (p) => [{ claim_uuid: C, status: p[2] }]];

  it.each([
    ['pending', 'approved'], ['pending', 'rejected'], ['approved', 'in_progress'], ['approved', 'rejected'],
  ])('%s → %s is allowed', async (from, to) => {
    db([update, claim(from)]);
    const c = await WarrantyModel.updateClaim(S_T, C, { status: to, userId: U });
    expect(c.status).toBe(to);
  });

  it('in_progress → completed needs a resolution type and stores cost and who handled it', async () => {
    db([update, claim('in_progress')]);
    await expect(WarrantyModel.updateClaim(S_T, C, { status: 'completed', userId: U })).rejects.toMatchObject({ statusCode: 400 });
    await WarrantyModel.updateClaim(S_T, C, { status: 'completed', resolutionType: 'replace', cost: '450', resolutionNotes: 'নতুন দেওয়া হলো', userId: U });
    const up = calls().filter((x) => /UPDATE warranty\.claims/.test(x.sql)).pop();
    expect(up.sql).toMatch(/handled_by_uuid/);
    expect(up.sql).toMatch(/resolution_date = CURRENT_DATE/);
    expect(up.sql).toMatch(/AND status = \$\d+/); // only if nobody moved it meanwhile
    expect(up.params).toEqual(expect.arrayContaining(['completed', 'replace', 450, 'নতুন দেওয়া হলো', U, 'in_progress']));
  });

  it('pending → completed is refused', async () => {
    db([update, claim('pending')]);
    await expect(WarrantyModel.updateClaim(S_T, C, { status: 'completed', resolutionType: 'repair' }))
      .rejects.toMatchObject({ statusCode: 400, message: 'Cannot move claim from pending to completed' });
  });

  it('rejects an unknown resolution type or negative cost', async () => {
    db([update, claim('in_progress')]);
    await expect(WarrantyModel.updateClaim(S_T, C, { status: 'completed', resolutionType: 'magic' })).rejects.toMatchObject({ statusCode: 400 });
    await expect(WarrantyModel.updateClaim(S_T, C, { status: 'completed', resolutionType: 'repair', cost: -1 })).rejects.toMatchObject({ statusCode: 400 });
  });

  it('404 when the claim is not this tenant\'s', async () => {
    db([]);
    await expect(WarrantyModel.updateClaim(S_T, C, { status: 'approved' })).rejects.toMatchObject({ statusCode: 404 });
  });

  it('409 when someone else moved the claim first', async () => {
    db([[/^ ?UPDATE warranty\.claims/, []], claim('pending')]);
    await expect(WarrantyModel.updateClaim(S_T, C, { status: 'approved' })).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe('WarrantyModel.listClaims', () => {
  it('is tenant-scoped with optional status', async () => {
    db([[/FROM warranty\.claims/, []]]);
    await WarrantyModel.listClaims(S_T, { status: 'pending' });
    const [{ sql, params }] = calls();
    expect(sql).toMatch(/c\.tenant_uuid = \$1/);
    expect(params).toEqual(expect.arrayContaining([T, 'pending']));
  });
});
