/**
 * Default chart of accounts every tenant gets (owner decision 2026-11-20): cash, bank, mobile
 * banking, receivable, inventory, payable, sales, cost of goods sold, expense accounts
 * (+ owner's equity, the other side of opening balances).
 */
const { DEFAULT_ACCOUNTS, ACCOUNT, accountForMethod, ensureDefaultChart } = require('../src/finance/defaultChart');
const { ACCOUNT_TYPES } = require('../src/finance/journalRules');
const { fakeClient } = require('./helpers/fakeClient');

const T = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0';

describe('DEFAULT_ACCOUNTS', () => {
  it('has unique codes, known types and a Bangla name for each', () => {
    const codes = DEFAULT_ACCOUNTS.map((a) => a.code);
    expect(new Set(codes).size).toBe(codes.length);
    DEFAULT_ACCOUNTS.forEach((a) => {
      expect(ACCOUNT_TYPES).toContain(a.type);
      expect(a.name).toBeTruthy();
      expect(a.nameBn).toBeTruthy();
    });
  });

  it('contains every account the owner asked for', () => {
    const names = DEFAULT_ACCOUNTS.map((a) => a.name.toLowerCase());
    ['cash', 'bank', 'mobile banking', 'accounts receivable', 'inventory', 'accounts payable', 'sales', 'cost of goods sold']
      .forEach((n) => expect(names.some((x) => x.includes(n))).toBe(true));
    expect(DEFAULT_ACCOUNTS.some((a) => a.type === 'expense' && a.code !== ACCOUNT.COGS)).toBe(true);
  });

  it('every code the posting rules use exists with the right type', () => {
    const byCode = Object.fromEntries(DEFAULT_ACCOUNTS.map((a) => [a.code, a.type]));
    expect(byCode[ACCOUNT.CASH]).toBe('asset');
    expect(byCode[ACCOUNT.BANK]).toBe('asset');
    expect(byCode[ACCOUNT.MOBILE]).toBe('asset');
    expect(byCode[ACCOUNT.RECEIVABLE]).toBe('asset');
    expect(byCode[ACCOUNT.INVENTORY]).toBe('asset');
    expect(byCode[ACCOUNT.PAYABLE]).toBe('liability');
    expect(byCode[ACCOUNT.EQUITY]).toBe('equity');
    expect(byCode[ACCOUNT.SALES]).toBe('revenue');
    expect(byCode[ACCOUNT.COGS]).toBe('expense');
    expect(byCode[ACCOUNT.EXPENSES]).toBe('expense');
  });
});

describe('accountForMethod', () => {
  it.each([
    ['cash', ACCOUNT.CASH], ['mobile_banking', ACCOUNT.MOBILE], ['bank_transfer', ACCOUNT.BANK],
    ['card', ACCOUNT.BANK], ['cheque', ACCOUNT.BANK], ['other', ACCOUNT.CASH], [undefined, ACCOUNT.CASH],
  ])('%p -> %p', (method, code) => expect(accountForMethod(method)).toBe(code));
});

describe('ensureDefaultChart', () => {
  it('inserts every default account for the tenant as a system account, never overwriting', async () => {
    const client = fakeClient([[/^INSERT INTO finance\.chart_of_accounts/, []]]);
    await ensureDefaultChart(client, { tenantUuid: T, businessUuid: B });
    const insert = client.find(/^INSERT INTO finance\.chart_of_accounts/)[0];
    expect(insert.sql).toMatch(/ON CONFLICT \(tenant_uuid, business_uuid, account_code\) DO NOTHING/);
    expect(insert.sql).toMatch(/is_system_account/);
    expect(insert.params.slice(0, 2)).toEqual([T, B]);
    // 5 values per account after the tenant and business: code, name, name_bn, type, category
    expect((insert.params.length - 2) / 5).toBe(DEFAULT_ACCOUNTS.length);
    expect(insert.params).toContain(ACCOUNT.CASH);
  });
});
