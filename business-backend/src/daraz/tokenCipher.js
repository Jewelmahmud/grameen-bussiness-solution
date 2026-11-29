/** Encrypts Daraz tokens before they are stored (AES-256-GCM). Stored form: v1.<iv>.<tag>.<data>, in base64. */
const crypto = require('crypto');

const ALGORITHM = 'aes-256-gcm';
const VERSION = 'v1';
const IV_BYTES = 12;
const TAG_BYTES = 16;

function encryptToken(plain, key) {
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [VERSION, ...[iv, cipher.getAuthTag(), data].map((part) => part.toString('base64'))].join('.');
}

/** Throws when the key is wrong or the stored value was changed. Error messages never include the value. */
function decryptToken(blob, key) {
  const parts = String(blob).split('.');
  if (parts.length !== 4 || parts[0] !== VERSION) throw new Error('Unreadable encrypted token');
  const [iv, tag, data] = parts.slice(1).map((part) => Buffer.from(part, 'base64'));
  // authTagLength makes a shortened tag fail; without it GCM accepts tags of a few bytes.
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

module.exports = { encryptToken, decryptToken };
