/**
 * How keys are laid out. A folder name is the readable name (English or Bangla) plus the first 8
 * characters of the id, so two shops with one name never share files. The owner's name is used only for
 * private documents: a public link shows the owner's id.
 */
const { randomUUID } = require('crypto');

const MAX_NAME_CHARACTERS = 40;
const AREAS = ['verification', 'records'];

const isKept = (c) => /^[a-z0-9-]$/.test(c) || (/^[ঀ-৿]$/.test(c) && /[\p{L}\p{M}\p{Nd}]/u.test(c));
const tidy = (text) => text.replace(/-+/g, '-').replace(/^-|-$/g, '');

function namePart(name) {
  const spaced = String(name || '').normalize('NFC').toLowerCase().replace(/[\s_]+/g, '-');
  const kept = tidy([...spaced].filter(isKept).join(''));
  return tidy([...kept].slice(0, MAX_NAME_CHARACTERS).join(''));
}

const folderName = (name, uuid, fallback) => `${namePart(name) || fallback}-${String(uuid).slice(0, 8)}`;

const productImageKey = ({ tenantUuid, shopFolder, extension }) =>
  `products/${tenantUuid}/${shopFolder}/${randomUUID()}.${extension}`;

const categoryImageKey = (extension) => `platform/categories/${randomUUID()}.${extension}`;

function documentKey({ ownerFolder, shopFolder, area, fileName }) {
  if (!AREAS.includes(area)) throw new Error(`Unknown document area: ${area}`);
  return `documents/${ownerFolder}/${shopFolder}/${area}/${fileName}`;
}

module.exports = { folderName, productImageKey, categoryImageKey, documentKey };
