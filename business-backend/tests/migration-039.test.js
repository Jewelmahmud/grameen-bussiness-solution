jest.mock('../src/config/database', () => require('./helpers/noDb'));

const fs = require('fs');
const path = require('path');
const { listMigrations } = require('../src/database/migrations');

// The migration is read as text; nothing here connects to a database.
const sql = fs.readFileSync(path.join(__dirname, '..', 'schemas', 'migrations', '039_daraz_foundation.sql'), 'utf8')
  .replace(/\r\n/g, '\n')
  .replace(/[ \t]+/g, ' ');
// Statements only: comment lines removed, all white space collapsed.
const statements = sql.replace(/--[^\n]*/g, '').split(';').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);

/** The column list of one CREATE TABLE statement. */
function tableBody(table) {
  const prefix = `CREATE TABLE IF NOT EXISTS daraz.${table} (`;
  const found = statements.find((s) => s.startsWith(prefix));
  return found ? found.slice(prefix.length, found.lastIndexOf(')')).trim() : '';
}

/** One column definition (or undefined). Splits on commas that are outside brackets. */
function column(table, name) {
  return tableBody(table)
    .split(/,(?![^()]*\))/)
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${name} `));
}

describe('039_daraz_foundation.sql', () => {
  it('is picked up by the migration runner after 038', () => {
    const versions = listMigrations().map((m) => m.version);
    expect(versions.indexOf('039_daraz_foundation')).toBe(versions.indexOf('038_kyc_documents') + 1);
  });

  it('creates the daraz schema only if missing', () => {
    expect(statements[0]).toBe('CREATE SCHEMA IF NOT EXISTS daraz');
  });

  it.each(['connections', 'oauth_states', 'jobs', 'api_log'])('creates daraz.%s only if missing', (table) => {
    expect(sql).toMatch(new RegExp(`CREATE TABLE IF NOT EXISTS daraz\\.${table} \\(`));
  });

  it('every CREATE statement is safe to run twice', () => {
    const creates = statements.filter((s) => s.startsWith('CREATE'));
    expect(creates.length).toBeGreaterThanOrEqual(9);
    creates.forEach((s) => expect(s).toMatch(/^CREATE (SCHEMA|TABLE|INDEX|UNIQUE INDEX) IF NOT EXISTS /));
  });

  it.each([
    ['connections', 'connection_uuid', /^connection_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid\(\)$/],
    ['connections', 'tenant_uuid', /^tenant_uuid UUID NOT NULL REFERENCES core\.tenants\(tenant_uuid\) ON DELETE CASCADE$/],
    ['connections', 'business_uuid', /^business_uuid UUID NOT NULL UNIQUE REFERENCES business\.businesses\(business_uuid\) ON DELETE CASCADE$/],
    ['connections', 'seller_id', /^seller_id VARCHAR\(40\) NOT NULL$/],
    ['connections', 'seller_name', /^seller_name TEXT$/],
    ['connections', 'short_code', /^short_code TEXT$/],
    ['connections', 'access_token_enc', /^access_token_enc TEXT NOT NULL$/],
    ['connections', 'refresh_token_enc', /^refresh_token_enc TEXT NOT NULL$/],
    ['connections', 'access_expires_at', /^access_expires_at TIMESTAMPTZ NOT NULL$/],
    ['connections', 'refresh_expires_at', /^refresh_expires_at TIMESTAMPTZ$/],
    ['connections', 'warehouse_uuid', /^warehouse_uuid UUID$/],
    ['connections', 'stock_buffer', /^stock_buffer INT NOT NULL DEFAULT 0 CHECK \(stock_buffer >= 0\)$/],
    ['connections', 'status', /^status VARCHAR\(20\) NOT NULL DEFAULT 'active' CHECK \(status IN \('active', ?'needs_reconnect'\)\)$/],
    ['connections', 'last_error', /^last_error TEXT$/],
    ['connections', 'terms_version', /^terms_version VARCHAR\(20\) NOT NULL$/],
    ['connections', 'terms_accepted_by', /^terms_accepted_by UUID NOT NULL$/],
    ['connections', 'terms_accepted_at', /^terms_accepted_at TIMESTAMPTZ NOT NULL$/],
    ['connections', 'connected_by_uuid', /^connected_by_uuid UUID$/],
    ['connections', 'created_at', /^created_at TIMESTAMPTZ NOT NULL DEFAULT now\(\)$/],
    ['connections', 'updated_at', /^updated_at TIMESTAMPTZ NOT NULL DEFAULT now\(\)$/],
    ['oauth_states', 'state_hash', /^state_hash CHAR\(64\) PRIMARY KEY$/],
    ['oauth_states', 'tenant_uuid', /^tenant_uuid UUID NOT NULL$/],
    ['oauth_states', 'business_uuid', /^business_uuid UUID NOT NULL$/],
    ['oauth_states', 'user_uuid', /^user_uuid UUID NOT NULL$/],
    ['oauth_states', 'terms_version', /^terms_version VARCHAR\(20\) NOT NULL$/],
    ['oauth_states', 'expires_at', /^expires_at TIMESTAMPTZ NOT NULL$/],
    ['oauth_states', 'used_at', /^used_at TIMESTAMPTZ$/],
    ['oauth_states', 'created_at', /^created_at TIMESTAMPTZ NOT NULL DEFAULT now\(\)$/],
    ['jobs', 'id', /^id BIGSERIAL PRIMARY KEY$/],
    ['jobs', 'kind', /^kind VARCHAR\(60\) NOT NULL$/],
    ['jobs', 'business_uuid', /^business_uuid UUID$/],
    ['jobs', 'payload', /^payload JSONB NOT NULL DEFAULT '\{\}'(::jsonb)?$/],
    ['jobs', 'dedupe_key', /^dedupe_key VARCHAR\(200\)$/],
    ['jobs', 'status', /^status VARCHAR\(10\) NOT NULL DEFAULT 'queued' CHECK \(status IN \('queued', ?'running', ?'done', ?'failed'\)\)$/],
    ['jobs', 'run_at', /^run_at TIMESTAMPTZ NOT NULL DEFAULT now\(\)$/],
    ['jobs', 'attempts', /^attempts INT NOT NULL DEFAULT 0$/],
    ['jobs', 'max_attempts', /^max_attempts INT NOT NULL DEFAULT 5$/],
    ['jobs', 'locked_at', /^locked_at TIMESTAMPTZ$/],
    ['jobs', 'last_error', /^last_error TEXT$/],
    ['jobs', 'created_at', /^created_at TIMESTAMPTZ NOT NULL DEFAULT now\(\)$/],
    ['jobs', 'updated_at', /^updated_at TIMESTAMPTZ NOT NULL DEFAULT now\(\)$/],
    ['api_log', 'id', /^id BIGSERIAL PRIMARY KEY$/],
    ['api_log', 'business_uuid', /^business_uuid UUID$/],
    ['api_log', 'path', /^path VARCHAR\(120\)$/],
    ['api_log', 'http_status', /^http_status INT$/],
    ['api_log', 'code', /^code VARCHAR\(80\)$/],
    ['api_log', 'error_type', /^error_type VARCHAR\(20\)$/],
    ['api_log', 'request_id', /^request_id VARCHAR\(80\)$/],
    ['api_log', 'duration_ms', /^duration_ms INT$/],
    ['api_log', 'message', /^message TEXT$/],
    ['api_log', 'created_at', /^created_at TIMESTAMPTZ NOT NULL DEFAULT now\(\)$/],
  ])('daraz.%s defines %s', (table, name, definition) => {
    expect(column(table, name)).toMatch(definition);
  });

  it('stores every time with a time zone', () => {
    expect(statements.join(';')).not.toMatch(/\bTIMESTAMP\b/i);
  });

  it('one Daraz seller can be connected only once', () => {
    expect(statements).toContain(
      'CREATE UNIQUE INDEX IF NOT EXISTS ux_daraz_connections_seller ON daraz.connections (seller_id)',
    );
  });

  it('allows one waiting or running job per dedupe key', () => {
    expect(statements).toContain(
      "CREATE UNIQUE INDEX IF NOT EXISTS ux_daraz_jobs_dedupe ON daraz.jobs (dedupe_key) WHERE status IN ('queued', 'running')",
    );
  });

  it.each([
    'CREATE INDEX IF NOT EXISTS idx_daraz_jobs_status_run_at ON daraz.jobs (status, run_at)',
    'CREATE INDEX IF NOT EXISTS idx_daraz_api_log_created_at ON daraz.api_log (created_at)',
  ])('has the index: %s', (statement) => {
    expect(statements).toContain(statement);
  });

  it('adds the daraz feature to the three paid plans only, once', () => {
    expect(statements.filter((s) => s.startsWith('UPDATE'))).toEqual([
      "UPDATE core.subscription_plans SET features = features || '[\"daraz\"]'::jsonb "
      + "WHERE code IN ('dokandar', 'byabshayi', 'enterprise') AND NOT (features ? 'daraz')",
    ]);
  });

  it('is additive: never drops, truncates or deletes rows', () => {
    expect(sql).not.toMatch(/\bDROP\b|\bTRUNCATE\b|\bDELETE FROM\b/i);
  });
});
