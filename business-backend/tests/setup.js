process.env.NODE_ENV = 'test';

// Tests verify GiLab-style tokens locally with this secret (see tests/helpers/auth.js).
process.env.AUTH_JWT_SECRET = 'test-gilab-secret';
delete process.env.AUTH_JWT_ISSUER;
delete process.env.AUTH_JWT_AUDIENCE;
