import { categoryForBazar, BAZAR_CATEGORY } from '../bazarCategories';

describe('bazar path to marketplace category', () => {
  it.each([
    ['daily-bazar', 'daily-essentials'],
    ['food-bazar', 'fresh-food'],
    ['grains', 'grains'],
    ['garments-bazar', 'garments'],
    ['cosmetics-bazar', 'cosmetics'],
    ['book-bazar', 'books'],
    ['nursery-bazar', 'nursery'],
    ['electronics-bazar', 'electronics'],
    ['chemical-bazar', 'chemicals'],
    ['hardware-bazar', 'hardware'],
    ['feed-bazar', 'animal-feed'],
    ['medicine-bazar', 'medicine'],
    ['service-bazar', 'service'],
  ])('%s shows the %s category', (bazar, category) => {
    expect(categoryForBazar(bazar)).toBe(category);
  });

  it('the national bazar shows every category', () => {
    expect(categoryForBazar('national-bazar')).toBeNull();
  });

  it('an unknown bazar shows every category', () => {
    expect(categoryForBazar('nope')).toBeNull();
  });

  it('every bazar route is mapped', () => {
    expect(Object.keys(BAZAR_CATEGORY)).toHaveLength(14);
  });
});
