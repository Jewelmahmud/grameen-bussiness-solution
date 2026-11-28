/** Serial / IMEI capture rules for the web POS. Same rules as the backend (warrantyRules.js). */

const digits = (v) => String(v ?? '').replace(/\D/g, '');

/** Cart lines whose product needs a serial number or IMEI per unit. */
export const linesNeedingSerials = (cart) => (cart || [])
  .filter((item) => item.requiresSerial)
  .map((item) => ({ productId: item.id, name: item.name, quantity: Number(item.quantity) }));

/** Any line sold with a warranty (then the cashier is asked for the customer's phone). */
export const cartHasWarranty = (cart) => (cart || []).some((item) => item.hasWarranty || item.requiresSerial);

/** Error message for the first problem in one line's entries, or null when all units are filled. */
export function validateSerialEntries(entries, quantity) {
  const seen = new Set();
  for (let i = 0; i < quantity; i += 1) {
    const entry = (entries || [])[i] || {};
    const serial = String(entry.serial_number ?? '').trim();
    const imeiRaw = String(entry.imei ?? '').trim();
    if (imeiRaw) {
      const imei = digits(imeiRaw);
      if (imei.length !== 15) return `IMEI must be 15 digits (unit ${i + 1})`;
      if (seen.has(imei)) return 'Same IMEI entered twice';
      seen.add(imei);
    }
    if (!serial && !imeiRaw) return `Enter a serial or IMEI for unit ${i + 1}`;
  }
  return null;
}

/** Phone is optional; when given it needs at least 10 digits. */
export const isPlausiblePhone = (phone) => !String(phone || '').trim() || digits(phone).length >= 10;
