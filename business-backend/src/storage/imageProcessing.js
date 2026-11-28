/**
 * A product image is public, so it is re-saved before it is stored: same format and pixels, rotation
 * applied, and no metadata (phone photos often carry the GPS location). Only the colour profile stays.
 */
const sharp = require('sharp');
const { sniffType } = require('../attachments/attachmentRules');

const MAX_PIXELS = 40_000_000;
const FORMATS = Object.freeze({
  'image/jpeg': { format: 'jpeg', extension: 'jpg', options: { quality: 92 } },
  'image/png': { format: 'png', extension: 'png', options: {} },
  'image/webp': { format: 'webp', extension: 'webp', options: { quality: 92 } },
});

const fail = () => Object.assign(new Error('শুধু সঠিক JPG, PNG বা WebP ছবি দেওয়া যাবে'), { statusCode: 400 });

/** @returns {Promise<{buffer: Buffer, mimeType: string, extension: string}>} */
async function cleanProductImage(buffer) {
  const mimeType = sniffType(buffer);
  const target = FORMATS[mimeType];
  if (!target) throw fail();
  try {
    const limits = { limitInputPixels: MAX_PIXELS };
    const { pages = 1 } = await sharp(buffer, limits).metadata();
    const animated = pages > 1;
    const image = sharp(buffer, { ...limits, animated });
    // An animated image cannot be rotated, and carries no camera orientation.
    if (!animated) image.rotate();
    const clean = await image.keepIccProfile().toFormat(target.format, target.options).toBuffer();
    return { buffer: clean, mimeType, extension: target.extension };
  } catch (error) {
    throw fail();
  }
}

module.exports = { cleanProductImage };
