/**
 * Migration 009 (Phase 1, ADR-011): every per-tenant table gets the business it belongs to, unique
 * keys and document numbers become per business, and businesses get branches.
 */
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'schemas', 'migrations', '009_business_separation.sql');

const TABLES = [
  'finance.chart_of_accounts', 'finance.journal_entries', 'finance.general_ledger', 'finance.payments',
  'finance.expenses', 'finance.expense_categories', 'finance.payment_methods', 'sales.tenant_customers',
  'purchasing.suppliers', 'purchasing.purchase_orders', 'purchasing.purchase_returns', 'sales.returns',
  'warranty.warranties', 'warranty.claims', 'hr.employees',
];

// new unique key name -> [table, columns after the change]
const KEYS = {
  uq_chart_of_accounts_business_code: ['finance.chart_of_accounts', 'tenant_uuid, business_uuid, account_code'],
  uq_journal_entries_business_number: ['finance.journal_entries', 'tenant_uuid, business_uuid, entry_number'],
  uq_payments_business_number: ['finance.payments', 'tenant_uuid, business_uuid, payment_number'],
  uq_expenses_business_number: ['finance.expenses', 'tenant_uuid, business_uuid, expense_number'],
  uq_expense_categories_business_name: ['finance.expense_categories', 'tenant_uuid, business_uuid, name'],
  uq_payment_methods_business_name: ['finance.payment_methods', 'tenant_uuid, business_uuid, name'],
  uq_suppliers_business_phone: ['purchasing.suppliers', 'tenant_uuid, business_uuid, phone'],
  uq_purchase_orders_business_number: ['purchasing.purchase_orders', 'tenant_uuid, business_uuid, po_number'],
  uq_purchase_returns_business_number: ['purchasing.purchase_returns', 'tenant_uuid, business_uuid, return_number'],
  uq_sales_returns_business_number: ['sales.returns', 'tenant_uuid, business_uuid, return_number'],
  uq_warranties_business_number: ['warranty.warranties', 'tenant_uuid, business_uuid, warranty_number'],
  uq_claims_business_number: ['warranty.claims', 'tenant_uuid, business_uuid, claim_number'],
  uq_employees_business_code: ['hr.employees', 'tenant_uuid, business_uuid, employee_code'],
};

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

describe('migration 009 business separation', () => {
  let sql;
  beforeAll(() => { sql = fs.readFileSync(FILE, 'utf8'); });

  it.each(TABLES)('adds business_uuid to %s, with a (tenant, business) index', (table) => {
    expect(sql).toMatch(new RegExp(`ALTER TABLE ${esc(table)}\\s+ADD COLUMN IF NOT EXISTS business_uuid UUID`, 'i'));
    expect(sql).toMatch(new RegExp(`CREATE INDEX IF NOT EXISTS \\w+\\s+ON ${esc(table)}\\s*\\(tenant_uuid, business_uuid\\)`, 'i'));
  });

  it('makes business_uuid required on every table, refusing to leave rows without a business', () => {
    for (const table of TABLES) {
      expect(sql).toMatch(new RegExp(`'${esc(table)}'`)); // listed in the NOT NULL step
    }
    expect(sql).toMatch(/ALTER COLUMN business_uuid SET NOT NULL/);
    expect(sql).toMatch(/RAISE EXCEPTION 'migration 009:/);
  });

  it.each(Object.entries(KEYS))('swaps the unique key to %s', (name, [table, cols]) => {
    expect(sql).toMatch(new RegExp(`'${esc(table)}'[^;]*'${name}'[^;]*'${esc(cols)}'`));
  });

  it('makes the customer link key (tenant, business, customer)', () => {
    expect(sql).toMatch(/sales\.tenant_customers[\s\S]*PRIMARY KEY \(tenant_uuid, business_uuid, user_uuid\)/);
  });

  it('fills the business from the natural parent before the primary business', () => {
    const at = (re) => sql.search(re);
    const primaryFill = at(/-- 3\. everything else: the tenant's primary business/);
    expect(primaryFill).toBeGreaterThan(0);
    for (const re of [
      /UPDATE finance\.general_ledger gl SET business_uuid = a\.business_uuid/,
      /UPDATE purchasing\.purchase_orders po SET business_uuid = w\.business_uuid/,
      /UPDATE purchasing\.purchase_returns pr SET business_uuid = po\.business_uuid/,
      /UPDATE sales\.returns r SET business_uuid = o\.business_uuid/,
      /UPDATE warranty\.warranties wa SET business_uuid = o\.business_uuid/,
      /UPDATE warranty\.claims c SET business_uuid = wa\.business_uuid/,
    ]) {
      const i = at(re);
      expect(i).toBeGreaterThan(0);
      if (!/general_ledger|claims/.test(re.source)) expect(i).toBeLessThan(primaryFill);
    }
  });

  it('creates branches with one main branch per business, also for businesses added later', () => {
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS business\.branches/);
    expect(sql).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS \w+\s+ON business\.branches \(business_uuid\) WHERE is_main/);
    expect(sql).toMatch(/INSERT INTO business\.branches[\s\S]*WHERE NOT EXISTS/);
    expect(sql).toMatch(/CREATE TRIGGER \w+\s+AFTER INSERT ON business\.businesses/);
    for (const t of ['inventory.warehouses', 'sales.orders', 'sales.pos_sessions']) {
      expect(sql).toMatch(new RegExp(`ALTER TABLE ${esc(t)}\\s+ADD COLUMN IF NOT EXISTS branch_uuid UUID`));
    }
  });

  it('never drops a table or a column, and drops constraints only inside plpgsql bodies', () => {
    expect(sql).not.toMatch(/DROP\s+(TABLE|COLUMN)/i);
    const outside = sql.split('$$').filter((_, i) => i % 2 === 0).join('');
    expect(outside).not.toMatch(/DROP CONSTRAINT/i);
    expect(sql).toMatch(/DROP CONSTRAINT/); // the swap does drop the old keys
  });
});
