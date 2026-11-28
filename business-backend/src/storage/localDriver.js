/**
 * Files on this machine's disk, for development and tests. The public folder is served at /uploads
 * without a login; the private folder is never inside it.
 */
const fs = require('fs/promises');
const path = require('path');
const { PUBLIC, PRIVATE, encodeKey } = require('./shared');
const { unavailable, notFound, badKey } = require('./errors');

const BACKEND_ROOT = path.join(__dirname, '..', '..');

const isInside = (child, parent) => {
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
};

function createLocalDriver(env = process.env) {
  const roots = {
    [PUBLIC]: path.resolve(env.UPLOAD_LOCAL_PATH || path.join(BACKEND_ROOT, 'local_storage', 'public')),
    [PRIVATE]: path.resolve(env.ATTACHMENTS_PATH || path.join(BACKEND_ROOT, 'private_uploads')),
  };
  if (isInside(roots[PRIVATE], roots[PUBLIC])) {
    throw new Error('ATTACHMENTS_PATH must be outside the public upload folder');
  }

  const fileOf = (visibility, key) => {
    if (!Object.hasOwn(roots, visibility)) throw new Error(`Unknown storage visibility: ${visibility}`);
    const parts = String(key).split('/');
    if (String(key).includes('\\') || parts.some((p) => p === '' || p === '.' || p === '..')) throw badKey();
    return path.join(roots[visibility], ...parts);
  };

  return {
    publicRoot: roots[PUBLIC],

    async put(visibility, key, buffer) {
      const file = fileOf(visibility, key);
      try {
        await fs.mkdir(path.dirname(file), { recursive: true });
        await fs.writeFile(file, buffer);
      } catch (error) { throw unavailable(error); }
    },

    async get(visibility, key) {
      const file = fileOf(visibility, key);
      try {
        return await fs.readFile(file);
      } catch (error) {
        if (error.code === 'ENOENT') throw notFound();
        throw unavailable(error);
      }
    },

    async remove(visibility, key) {
      const file = fileOf(visibility, key);
      try {
        await fs.rm(file, { force: true });
      } catch (error) { throw unavailable(error); }
    },

    publicUrl(key) {
      return `${String(env.BACKEND_URL || '').replace(/\/+$/, '')}/uploads/${encodeKey(key)}`;
    },
  };
}

module.exports = { createLocalDriver };
