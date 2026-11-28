/**
 * Storefront bazar paths and the Grameen Business marketplace category slug each one shows.
 * null = all categories (national bazar).
 */
export const BAZAR_CATEGORY = Object.freeze({
  'daily-bazar': 'daily-essentials',
  'food-bazar': 'fresh-food',
  grains: 'grains',
  'garments-bazar': 'garments',
  'cosmetics-bazar': 'cosmetics',
  'book-bazar': 'books',
  'nursery-bazar': 'nursery',
  'electronics-bazar': 'electronics',
  'chemical-bazar': 'chemicals',
  'hardware-bazar': 'hardware',
  'feed-bazar': 'animal-feed',
  'medicine-bazar': 'medicine',
  'service-bazar': 'service',
  'national-bazar': null,
});

export function categoryForBazar(bazarSlug) {
  return BAZAR_CATEGORY[bazarSlug] ?? null;
}
