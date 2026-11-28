/** Rules for the profile settings page (data from the GiLab auth server). */

export const ADDRESS_FIELDS = ['addressLine1', 'addressLine2', 'postalCode', 'country'];

const PICTURE_TYPES = /\.(jpe?g|png|webp|heic)$/i;
const PICTURE_LIMIT = 5 * 1024 * 1024;

/** The address the page edits: the default active one, else the first active one. */
export const pickAddress = (rows) => {
  const active = (rows || []).filter((row) => row.isActive !== false);
  return active.find((row) => row.isDefault) || active[0] || null;
};

export const addressToForm = (address) => ({
  addressLine1: address?.addressLine1 || '',
  addressLine2: String(address?.addressLine2 ?? ''),
  postalCode: address?.postalCode || '',
  country: address?.country || 'BD',
});

export const sameAddress = (a, b) => ADDRESS_FIELDS.every((key) => a[key] === b[key]);

/**
 * The auth server marks its uploads Cross-Origin-Resource-Policy: same-origin, so the browser only
 * shows them to this app when they are requested with CORS. Other hosts (file storage) load plainly.
 */
export const avatarCrossOrigin = (url, authBaseUrl) => {
  if (!url) return undefined;
  const { origin } = new URL(authBaseUrl, window.location.origin);
  return url.startsWith(`${origin}/`) ? 'anonymous' : undefined;
};

/** Why this file cannot be a profile picture, or null when it can. Mirrors the auth server. */
export const pictureError = (file) => {
  if (!PICTURE_TYPES.test(file.name || '')) return 'JPG, PNG, WEBP বা HEIC ছবি দিন';
  if (file.size > PICTURE_LIMIT) return 'ছবির আকার 5MB এর কম হতে হবে';
  return null;
};
