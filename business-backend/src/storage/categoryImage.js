/** A module category image: platform-owned, public, accepted by what its first bytes say it is. */
const { sniffType, extensionOf, MAX_BYTES } = require('../attachments/attachmentRules');
const { getStorage, PUBLIC } = require('./index');
const { categoryImageKey } = require('./folderNames');

const fail = (message) => Object.assign(new Error(message), { statusCode: 400 });

const isGif = (buffer) => ['GIF87a', 'GIF89a'].includes(buffer.subarray(0, 6).toString('latin1'));

/** { mimeType, extension } of an accepted image, or null. */
function imageTypeOf(buffer) {
  if (isGif(buffer)) return { mimeType: 'image/gif', extension: 'gif' };
  const mimeType = sniffType(buffer);
  if (!mimeType || !mimeType.startsWith('image/')) return null;
  return { mimeType, extension: extensionOf(mimeType) };
}

/** Store the image and return its public link. */
async function storeCategoryImage(buffer) {
  if (!buffer?.length) throw fail('ফাইল বেছে নিন');
  if (buffer.length > MAX_BYTES) throw fail('ফাইল ৫ এমবি-র বেশি হতে পারবে না');
  const type = imageTypeOf(buffer);
  if (!type) throw fail('শুধু JPG, PNG, WebP বা GIF ছবি দেওয়া যাবে');
  const key = categoryImageKey(type.extension);
  const storage = getStorage();
  await storage.put(PUBLIC, key, buffer, type.mimeType);
  return storage.publicUrl(key);
}

module.exports = { storeCategoryImage };
