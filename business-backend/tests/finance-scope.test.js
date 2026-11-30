/**
 * Phase 1: the books are per business. Finance helpers, the default chart, the ledger and the
 * bookkeeper take a scope { tenantUuid, businessUuid } and filter / write the business everywhere.
 */
const Bookkeeper = require('../src/finance/bookkeeper');
const { ensureDefaultChart, ACCOUNT } = require('../src/finance/defaultChart');
const { nextFinanceNumber, ensurePaymentMethod } = require('../src/finance/financeHelpers');
const { applyLinesToLedger } = require('../src/finance/ledger');
const { fakeClient } = require('./helpers/fakeClient');

const T = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const A = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
const B = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
const scopeA = { tenantUuid: T, businessUuid: A };
const scopeB = { tenantUuid: T, businessUuid: B };
const ENTRY = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const ACC = (biz, code) => `${biz.slice(0, 8)}-0000-4000-8000-${String(code).padStart(12, '0')}`;
const TYPES = { 1000: 'asset', 1010: 'asset', 1020: 'asset', 1100: 'asset', 1200: 'asset', 2000: 'liability', 3000: 'equity', 4000: 'revenue', 5000: 'expense', 5100: 'expense' };

describe('nextFinanceNumber', () => {
  it('counts and locks per business', async () => {
    const client = fakeClient([[/^SELECT COUNT/, [{ cnt: '2' }]]]);
    const number = await nextFinanceNumber(client, scopeB, 'expenses', 'EXP');
    expect(number).toMatch(/^EXP-\d{6}-0003$/);
    const [lock, count] = client.log;
    expect(lock.params[0]).toBe(`finance.expenses:${T}:${B}`);
    expect(count.sql).toMatch(/WHERE tenant_uuid=\$1 AND business_uuid=\$2/);
    expect(count.params).toEqual([T, B]);
  });

  it('refuses a scope without a business', async () => {
    await expect(nextFinanceNumber(fakeClient(), { tenantUuid: T }, 'expenses', 'EXP')).rejects.toThrow('scope required');
  });
});

describe('ensurePaymentMethod', () => {
  it("creates and returns the business's own method", async () => {
    const client = fakeClient([[/^SELECT payment_method_uuid/, [{ payment_method_uuid: 'pm-b' }]]]);
    await expect(ensurePaymentMethod(client, scopeB, 'cash')).resolves.toBe('pm-b');
    const [insert, select] = client.log;
    expect(insert.sql).toMatch(/\(tenant_uuid, business_uuid, name, type\)/);
    expect(insert.sql).toMatch(/ON CONFLICT \(tenant_uuid, business_uuid, name\) DO NOTHING/);
    expect(insert.params.slice(0, 2)).toEqual([T, B]);
    expect(select.sql).toMatch(/tenant_uuid=\$1 AND business_uuid=\$2 AND name=\$3/);
  });
});

describe('ensureDefaultChart', () => {
  it("seeds the business's own chart", async () => {
    const client = fakeClient();
    await ensureDefaultChart(client, scopeB);
    const insert = client.log[0];
    expect(insert.sql).toMatch(/\(tenant_uuid, business_uuid, account_code,/);
    expect(insert.sql).toMatch(/ON CONFLICT \(tenant_uuid, business_uuid, account_code\) DO NOTHING/);
    expect(insert.params.slice(0, 2)).toEqual([T, B]);
  });
});

describe('applyLinesToLedger', () => {
  it('locks, writes and updates accounts of the business only', async () => {
    const client = fakeClient([[/^SELECT COALESCE\(current_balance/, [{ balance: '0' }]]]);
    await applyLinesToLedger(client, {
      scope: scopeB, entryUuid: ENTRY, date: '2026-11-21',
      lines: [{ account_uuid: ACC(B, 1000), account_type: 'asset', debit_amount: 50, credit_amount: 0, description: 'x' }],
    });
    const [lock, ledger, update] = client.log;
    expect(lock.sql).toMatch(/tenant_uuid = \$2 AND business_uuid = \$3 AND account_uuid = \$1 FOR UPDATE/);
    expect(ledger.sql).toMatch(/\(tenant_uuid, business_uuid, account_uuid,/);
    expect(ledger.params.slice(0, 2)).toEqual([T, B]);
    expect(update.sql).toMatch(/WHERE tenant_uuid = \$3 AND business_uuid = \$4 AND account_uuid = \$2/);
  });
});

describe('Bookkeeper with two businesses', () => {
  /** Tenant T has accounting. Business A already has its chart; B has none until seeded. */
  function books() {
    const seeded = { [A]: true, [B]: false };
    return fakeClient([
      [/^SELECT t\.plan_code/, [{ plan_code: 'x', code: 'x', subscription_amount: '0', features: ['accounting'], limits: {} }]],
      [/^SELECT account_uuid, account_code, account_type FROM finance\.chart_of_accounts/,
        (p) => (seeded[p[1]] ? p[2].map((c) => ({ account_uuid: ACC(p[1], c), account_code: c, account_type: TYPES[c] })) : [])],
      [/^INSERT INTO finance\.chart_of_accounts/, (p) => { seeded[p[1]] = true; return []; }],
      [/^SELECT product_uuid, cost_price/, []],
      [/^SELECT COUNT/, (p) => [{ cnt: p[1] === A ? '7' : '0' }]],
      [/^INSERT INTO finance\.journal_entries/, (p) => [{ entry_uuid: ENTRY, entry_number: p[2] }]],
      [/^SELECT COALESCE\(current_balance/, [{ balance: '0' }]],
    ]);
  }
  const sale = { order: { order_uuid: ENTRY, order_number: 'POS-1', total_amount: '100', order_date: '2026-11-21' }, items: [], paymentMethod: 'cash' };

  it("posts business B's first sale into B's own new chart, numbered from 0001", async () => {
    const client = books();
    const entry = await Bookkeeper.recordSale(client, scopeB, sale);
    expect(entry.entry_number).toMatch(/-0001$/);
    expect(client.find(/^INSERT INTO finance\.chart_of_accounts/)[0].params.slice(0, 2)).toEqual([T, B]);
    const header = client.find(/^INSERT INTO finance\.journal_entries/)[0];
    expect(header.sql).toMatch(/\(tenant_uuid, business_uuid, entry_number,/);
    expect(header.params.slice(0, 2)).toEqual([T, B]);
    for (const line of client.find(/^INSERT INTO finance\.journal_entry_lines/)) {
      expect(line.params[1].startsWith(B.slice(0, 8))).toBe(true); // B's accounts, never A's
    }
    expect(client.find(/^INSERT INTO finance\.general_ledger/).every((l) => l.params[1] === B)).toBe(true);
  });

  it("leaves business A's chart alone and numbers A's entries from A's count", async () => {
    const client = books();
    const entry = await Bookkeeper.recordSale(client, scopeA, sale);
    expect(entry.entry_number).toMatch(/-0008$/);
    expect(client.find(/^INSERT INTO finance\.chart_of_accounts/)).toHaveLength(0);
    const cash = client.find(/^INSERT INTO finance\.journal_entry_lines/).map((l) => l.params[1]);
    expect(cash).toContain(ACC(A, ACCOUNT.CASH));
  });

  it('looks accounts up by tenant, business and code', async () => {
    const client = books();
    await Bookkeeper.recordSale(client, scopeA, sale);
    const lookup = client.find(/^SELECT account_uuid, account_code, account_type FROM finance\.chart_of_accounts/)[0];
    expect(lookup.sql).toMatch(/WHERE tenant_uuid=\$1 AND business_uuid=\$2 AND account_code = ANY\(\$3::text\[\]\)/);
  });

  it('refuses a scope without a business when accounting is on', async () => {
    await expect(Bookkeeper.recordSale(books(), { tenantUuid: T }, sale)).rejects.toThrow('scope required');
  });
});

describe('a bare tenant uuid is no longer accepted (Phase 1 is complete for the books)', () => {
  const { nextFinanceNumber, ensurePaymentMethod } = require('../src/finance/financeHelpers');
  const { applyLinesToLedger } = require('../src/finance/ledger');
  const CustomerDuesModel = require('../src/models/CustomerDuesModel');
  const BusinessScope = require('../src/utils/businessScope');

  it('every shared helper rejects a tenant uuid string with "scope required"', async () => {
    const client = fakeClient();
    await expect(nextFinanceNumber(client, T, 'payments', 'PAY')).rejects.toMatchObject({ message: 'scope required' });
    await expect(ensurePaymentMethod(client, T, 'cash')).rejects.toMatchObject({ message: 'scope required' });
    await expect(ensureDefaultChart(client, T)).rejects.toMatchObject({ message: 'scope required' });
    await expect(applyLinesToLedger(client, { scope: T, entryUuid: 'e', date: '2026-11-21', lines: [] })).rejects.toMatchObject({ message: 'scope required' });
    await expect(CustomerDuesModel.lockedDue(client, T, 'c')).rejects.toMatchObject({ message: 'scope required' });
    const aSale = { order: { order_uuid: 'o', order_number: 'POS-1', total_amount: '100', order_date: '2026-11-21' }, items: [], paymentMethod: 'cash' };
    await expect(Bookkeeper.recordSale(client, T, aSale)).rejects.toMatchObject({ message: 'scope required' });
    expect(client.log).toHaveLength(0);
  });

  it('the temporary scopeOrTenant helper is gone', () => {
    expect(BusinessScope.scopeOrTenant).toBeUndefined();
  });
});
