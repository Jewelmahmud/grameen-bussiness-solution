/** Phase 2: core.tenant_members through MemberModel (DB mocked). */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const pool = require('../src/config/database');
const MemberModel = require('../src/models/MemberModel');
const { fakeClient } = require('./helpers/fakeClient');

const T = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OWNER = '11111111-1111-4111-8111-111111111111';
const PERSON = '33333333-3333-4333-8333-333333333333';
const MEMBER = '44444444-4444-4444-8444-444444444444';
const BIZ = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';

const useClient = (client) => {
  pool.connect.mockResolvedValue(client);
};

beforeEach(() => {
  pool.connect.mockReset();
  pool.query.mockReset();
  pool.query.mockResolvedValue({ rows: [], rowCount: 0 });
});

describe('findActiveByUser', () => {
  it('returns the newest active membership of the person', async () => {
    pool.query.mockResolvedValue({ rows: [{ member_uuid: MEMBER, tenant_uuid: T, role: 'cashier', business_uuid: null }], rowCount: 1 });
    const m = await MemberModel.findActiveByUser(PERSON);
    expect(m.role).toBe('cashier');
    const [sql, params] = pool.query.mock.calls[0];
    expect(String(sql)).toMatch(/status = 'active'/);
    expect(String(sql)).toMatch(/ORDER BY updated_at DESC/);
    expect(params).toEqual([PERSON]);
  });

  it('returns null when there is none, and rejects a bad id without querying', async () => {
    expect(await MemberModel.findActiveByUser(PERSON)).toBeNull();
    pool.query.mockClear();
    expect(await MemberModel.findActiveByUser('not-a-uuid')).toBeNull();
    expect(pool.query).not.toHaveBeenCalled();
  });
});

describe('list and count', () => {
  it('lists the tenant\'s members that are not removed, with the account name', async () => {
    pool.query.mockResolvedValue({ rows: [{ member_uuid: MEMBER, role: 'staff' }], rowCount: 1 });
    expect(await MemberModel.list(T)).toHaveLength(1);
    const [sql, params] = pool.query.mock.calls[0];
    expect(String(sql)).toMatch(/status <> 'removed'/);
    expect(String(sql)).toMatch(/core\.user_cache/);
    expect(params).toEqual([T]);
  });

  it('counts active members', async () => {
    pool.query.mockResolvedValue({ rows: [{ count: 2 }], rowCount: 1 });
    expect(await MemberModel.countActive(T)).toBe(2);
  });
});

describe('add', () => {
  const data = { user_uuid: PERSON, role: 'cashier', phone: '01711111111', first_name: 'রহিম', last_name: 'মিয়া' };

  it('refuses an unknown role', async () => {
    await expect(MemberModel.add(T, { ...data, role: 'owner' }, OWNER)).rejects.toMatchObject({ statusCode: 400 });
  });

  it('refuses the owner as staff', async () => {
    const client = fakeClient([[/FROM core\.tenants/, [{ user_id: PERSON }]]]);
    useClient(client);
    await expect(MemberModel.add(T, data, OWNER)).rejects.toMatchObject({ statusCode: 400, message: 'মালিককে স্টাফ হিসেবে যোগ করা যাবে না' });
  });

  it('refuses a business that is not the tenant\'s', async () => {
    const client = fakeClient([
      [/FROM core\.tenants/, [{ user_id: OWNER }]],
      [/FROM business\.businesses/, []],
    ]);
    useClient(client);
    await expect(MemberModel.add(T, { ...data, business_uuid: BIZ }, OWNER)).rejects.toMatchObject({ statusCode: 400 });
    expect(client.find(/INSERT INTO core\.tenant_members/)).toHaveLength(0);
  });

  it('stores the account copy, the member row and an audit entry in one transaction', async () => {
    const client = fakeClient([
      [/FROM core\.tenants/, [{ user_id: OWNER }]],
      [/INSERT INTO core\.tenant_members/, [{ member_uuid: MEMBER, tenant_uuid: T, user_uuid: PERSON, role: 'cashier', status: 'active' }]],
    ]);
    useClient(client);
    const m = await MemberModel.add(T, data, OWNER);
    expect(m.member_uuid).toBe(MEMBER);
    expect(client.find(/INSERT INTO core\.user_cache/)).toHaveLength(1);
    const ins = client.find(/INSERT INTO core\.tenant_members/)[0];
    expect(ins.params).toEqual(expect.arrayContaining([T, PERSON, 'cashier', OWNER]));
    expect(ins.sql).toMatch(/ON CONFLICT \(tenant_uuid, user_uuid\) DO UPDATE/);
    expect(ins.sql).toMatch(/WHERE core\.tenant_members\.status = 'removed'/);
    const audit = client.find(/INSERT INTO core\.audit_log/)[0];
    expect(audit.params).toEqual(expect.arrayContaining([T, OWNER, 'staff.add']));
    expect(client.sqls()[0]).toBe('BEGIN');
    expect(client.sqls().slice(-1)[0]).toBe('COMMIT');
  });

  it('answers 409 when the person is already a member (the upsert returned nothing)', async () => {
    const client = fakeClient([[/FROM core\.tenants/, [{ user_id: OWNER }]]]);
    useClient(client);
    await expect(MemberModel.add(T, data, OWNER)).rejects.toMatchObject({ statusCode: 409 });
    expect(client.sqls().slice(-1)[0]).toBe('ROLLBACK');
  });
});

describe('update and remove', () => {
  it('changes role and scope of a member of this tenant and audits it', async () => {
    const client = fakeClient([
      [/SELECT .* FROM core\.tenant_members/, [{ member_uuid: MEMBER, role: 'cashier', business_uuid: null, status: 'active' }]],
      [/FROM business\.businesses/, [{ business_uuid: BIZ }]],
      [/UPDATE core\.tenant_members/, [{ member_uuid: MEMBER, role: 'manager', business_uuid: BIZ, status: 'active' }]],
    ]);
    useClient(client);
    const m = await MemberModel.update(T, MEMBER, { role: 'manager', business_uuid: BIZ }, OWNER);
    expect(m.role).toBe('manager');
    expect(client.find(/INSERT INTO core\.audit_log/)[0].params).toEqual(expect.arrayContaining(['staff.update']));
  });

  it('can suspend, and refuses a bad status or role', async () => {
    const row = { member_uuid: MEMBER, role: 'cashier', business_uuid: null, status: 'active' };
    useClient(fakeClient([[/SELECT .* FROM core\.tenant_members/, [row]], [/UPDATE core\.tenant_members/, [{ ...row, status: 'suspended' }]]]));
    expect((await MemberModel.update(T, MEMBER, { status: 'suspended' }, OWNER)).status).toBe('suspended');
    await expect(MemberModel.update(T, MEMBER, { status: 'removed' }, OWNER)).rejects.toMatchObject({ statusCode: 400 });
    await expect(MemberModel.update(T, MEMBER, { role: 'owner' }, OWNER)).rejects.toMatchObject({ statusCode: 400 });
  });

  it('a member of another tenant or a removed one is a 404', async () => {
    useClient(fakeClient([]));
    await expect(MemberModel.update(T, MEMBER, { role: 'staff' }, OWNER)).rejects.toMatchObject({ statusCode: 404 });
    useClient(fakeClient([]));
    await expect(MemberModel.remove(T, MEMBER, OWNER)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('remove ends the membership only (status removed, row kept) and audits it', async () => {
    const client = fakeClient([
      [/SELECT .* FROM core\.tenant_members/, [{ member_uuid: MEMBER, role: 'cashier', status: 'active' }]],
      [/UPDATE core\.tenant_members/, [{ member_uuid: MEMBER, status: 'removed' }]],
    ]);
    useClient(client);
    const m = await MemberModel.remove(T, MEMBER, OWNER);
    expect(m.status).toBe('removed');
    expect(client.find(/DELETE/i)).toHaveLength(0);
    expect(client.find(/INSERT INTO core\.audit_log/)[0].params).toEqual(expect.arrayContaining(['staff.remove']));
  });
});
