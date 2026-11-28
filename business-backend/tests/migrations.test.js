const fs = require('fs');
const os = require('os');
const path = require('path');
const { listMigrations, runMigrations } = require('../src/database/migrations');

/** In-memory stand-in for a pg client that records every statement. */
function fakeClient({ applied = [], failOn = null } = {}) {
  const log = [];
  return {
    log,
    async query(sql, params) {
      log.push({ sql: sql.trim(), params });
      if (failOn && sql.includes(failOn)) throw new Error('boom');
      if (/SELECT version FROM core\.schema_migrations/.test(sql)) {
        return { rows: applied.map((version) => ({ version })) };
      }
      return { rows: [] };
    },
  };
}

function dirWith(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mig-'));
  for (const [name, sql] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), sql);
  return dir;
}

describe('listMigrations', () => {
  it('returns NNN_name.sql files in numeric order and ignores everything else', () => {
    const dir = dirWith({
      '010_c.sql': 'c', '002_b.sql': 'b', '001_a.sql': 'a', 'README.md': 'x', '3_bad.sql': 'x',
    });
    expect(listMigrations(dir).map((m) => m.version)).toEqual(['001_a', '002_b', '010_c']);
  });
});

describe('runMigrations', () => {
  it('creates the tracking table, then applies pending migrations in order, each in a transaction', async () => {
    const dir = dirWith({ '001_a.sql': 'CREATE TABLE a();', '002_b.sql': 'CREATE TABLE b();' });
    const client = fakeClient();
    const applied = await runMigrations({ client, dir });

    expect(applied).toEqual(['001_a', '002_b']);
    const sqls = client.log.map((l) => l.sql);
    expect(sqls[0]).toMatch(/CREATE TABLE IF NOT EXISTS core\.schema_migrations/);
    const a = sqls.indexOf('CREATE TABLE a();');
    const b = sqls.indexOf('CREATE TABLE b();');
    expect(a).toBeGreaterThan(-1);
    expect(b).toBeGreaterThan(a);
    expect(sqls[a - 1]).toBe('BEGIN');
    expect(sqls[a + 1]).toMatch(/INSERT INTO core\.schema_migrations/);
    expect(client.log[a + 1].params).toEqual(['001_a']);
    expect(sqls[a + 2]).toBe('COMMIT');
  });

  it('skips migrations that are already recorded', async () => {
    const dir = dirWith({ '001_a.sql': 'CREATE TABLE a();', '002_b.sql': 'CREATE TABLE b();' });
    const client = fakeClient({ applied: ['001_a'] });
    const applied = await runMigrations({ client, dir });
    expect(applied).toEqual(['002_b']);
    expect(client.log.map((l) => l.sql)).not.toContain('CREATE TABLE a();');
  });

  it('rolls back and stops at the first failing migration', async () => {
    const dir = dirWith({ '001_a.sql': 'BROKEN SQL;', '002_b.sql': 'CREATE TABLE b();' });
    const client = fakeClient({ failOn: 'BROKEN' });
    await expect(runMigrations({ client, dir })).rejects.toThrow(/001_a/);
    const sqls = client.log.map((l) => l.sql);
    expect(sqls).toContain('ROLLBACK');
    expect(sqls).not.toContain('CREATE TABLE b();');
    expect(sqls.some((s) => /INSERT INTO core\.schema_migrations/.test(s))).toBe(false);
  });
});

describe('repository migrations', () => {
  it('every file in schemas/migrations follows the NNN_name.sql pattern', () => {
    const dir = path.join(__dirname, '..', 'schemas', 'migrations');
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql'));
    expect(files.length).toBeGreaterThan(0);
    expect(listMigrations(dir).length).toBe(files.length);
  });
});
