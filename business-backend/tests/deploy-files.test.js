/**
 * The staging deployment files: the image can migrate the database, the database is private and keeps its
 * data apart from the old setup, and uploads go to R2.
 */
const fs = require('fs');
const path = require('path');

const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8').replace(/\r\n/g, '\n');

/** The lines of one service block of a compose file. */
const service = (compose, name) => {
  const match = compose.match(new RegExp(`\\n  ${name}:\\n((?: {4}.*\\n|\\s*\\n)+)`));
  return match ? match[1] : '';
};

describe('the staging image', () => {
  const dockerfile = read('Dockerfile.staging');

  it('carries the schema, the migrations and the industry list', () => {
    expect(dockerfile).toContain('COPY --from=builder /app/schemas ./schemas');
    expect(dockerfile).toContain('COPY --from=builder /app/taxonomy ./taxonomy');
    expect(dockerfile).toContain('ENV TAXONOMY_FILE=/app/taxonomy/bangladesh_erp_industry_taxonomy.json');
  });

  it('is built with the industry list copied in, and ships no database scripts', () => {
    const script = read('deploy-staging.ps1');
    expect(script).toContain('bangladesh_erp_industry_taxonomy.json');
    expect(script).not.toContain('developments');
    expect(script).not.toContain('init-db.sql');
  });

  it('never takes local files or secrets into the build', () => {
    const ignored = read('.dockerignore').split('\n');
    ['.env', 'private_uploads', 'local_storage', '*.local.json', '*.tar', '*.zip', '*.dump']
      .forEach((entry) => expect(ignored).toContain(entry));
    expect(read('.gitignore').split('\n')).toContain('taxonomy/');
  });
});

describe('the staging compose file', () => {
  const compose = read('docker-compose.staging.yml');
  const postgres = service(compose, 'postgres');
  const app = service(compose, 'app');

  it('runs PostgreSQL 17 on a new volume with a Unicode locale', () => {
    expect(postgres).toContain('image: postgres:17-alpine');
    expect(postgres).toContain('postgres17_data:/var/lib/postgresql/data');
    expect(postgres).toContain('--builtin-locale=C.UTF-8');
    expect(compose).not.toMatch(/--lc-ctype=C\b/);
    expect(postgres).toContain('timezone=Asia/Dhaka');
  });

  it('keeps the database off the network and without a default password', () => {
    expect(postgres).not.toMatch(/^ {4}ports:/m);
    expect(compose).toContain('${POSTGRES_PASSWORD:?');
    expect(compose).not.toContain('dokan_password');
    expect(compose).not.toContain('docker-entrypoint-initdb.d');
  });

  it('serves the API to this machine only, stores uploads in R2 and reaches the auth server', () => {
    expect(app).toContain('"127.0.0.1:3040:3040"');
    expect(app).toContain('NODE_ENV: staging');
    expect(app).toContain('STORAGE_DRIVER: r2');
    expect(compose).toContain('grameen-auth-staging_auth_network');
  });

  it('caps the API memory, so it cannot starve the auth server on the same machine', () => {
    expect(app).toContain('mem_limit: ${APP_MEM_LIMIT:-1g}');
  });

  it('has a rehearsal override that touches nothing real', () => {
    const rehearsal = read('docker-compose.rehearsal.yml');
    expect(rehearsal).toContain('container_name: gb-rehearsal-postgres');
    expect(rehearsal).toContain('container_name: gb-rehearsal-apis');
    expect(rehearsal).toContain('@gb-rehearsal-postgres:5432/');
    expect(rehearsal).toContain('ports: !override');
    expect(rehearsal).toContain('"127.0.0.1:3041:3040"');
    expect(rehearsal).toContain('env_file: !reset []');
    expect(rehearsal).toContain('name: gb-rehearsal-auth');
    expect(rehearsal).toContain('external: false');
    expect(rehearsal).toContain('STORAGE_DRIVER: local');
    expect(rehearsal).toContain('NODE_ENV: development');
  });
});
