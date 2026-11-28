const fs = require('fs');
const path = require('path');

const sql = fs.readFileSync(path.join(__dirname, '..', 'schemas', 'migrations', '004_sales_channel_stock_ledger.sql'), 'utf8');

describe('004_sales_channel_stock_ledger.sql', () => {
  it.each([
    ['sales.orders', 'channel VARCHAR(30) NOT NULL DEFAULT \'pos\''],
    ['sales.orders', 'client_uuid UUID'],
    ['sales.orders', 'user_uuid UUID'],
    ['sales.orders', 'payment_method VARCHAR(30)'],
    ['inventory.stock', 'business_uuid UUID'],
    ['inventory.stock_movements', 'balance_after DECIMAL(15,3)'],
  ])('adds %s.%s only if missing', (table, column) => {
    expect(sql).toContain(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${column}`);
  });

  it('only allows the known sales channels', () => {
    expect(sql).toMatch(/CHECK \(channel IN \('store', 'pos', 'website', 'grameenbazaar', 'mobile'\)\)/);
  });

  it('makes a client-generated sale id unique per tenant (offline uploads stored once)', () => {
    expect(sql).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS ux_orders_tenant_client_uuid\s+ON sales\.orders \(tenant_uuid, client_uuid\)\s+WHERE client_uuid IS NOT NULL/);
  });

  it('indexes movements by the document that caused them', () => {
    expect(sql).toMatch(/CREATE INDEX IF NOT EXISTS idx_stock_movements_reference\s+ON inventory\.stock_movements \(tenant_uuid, reference_type, reference_uuid\)/);
  });

  it('never drops or deletes', () => {
    expect(sql).not.toMatch(/\b(DROP (TABLE|COLUMN|SCHEMA)|DELETE FROM|TRUNCATE)\b/i);
  });
});
