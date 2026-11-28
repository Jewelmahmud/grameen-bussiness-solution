import { createMarketplaceApi, normalizeProduct } from '../marketplace';

const ROW = {
  product_uuid: 'p-1',
  name: 'Miniket Rice 5kg',
  sku: 'R-5',
  primary_image_url: 'https://cdn.example/rice.jpg',
  online_description: 'Fresh rice',
  description: 'Long description',
  selling_price: '450.00',
  online_price: '430.00',
  mrp: '500.00',
  is_featured: true,
  business_uuid: 'b-1',
  business_name: 'Karim Store',
  business_logo: 'https://cdn.example/logo.png',
  marketplace_category_slug: 'food-bazar',
  marketplace_category_name: 'খাদ্য বাজার',
  marketplace_category_name_en: 'Food Bazar',
};

const fakeHttp = (data) => ({ get: jest.fn().mockResolvedValue({ data }) });

describe('normalizeProduct', () => {
  it('maps a backend row to the storefront product shape', () => {
    expect(normalizeProduct(ROW)).toEqual({
      id: 'p-1',
      name: 'Miniket Rice 5kg',
      sku: 'R-5',
      image: 'https://cdn.example/rice.jpg',
      description: 'Fresh rice',
      price: 430,
      mrp: 500,
      discountPercent: 14,
      featured: true,
      onlineStock: null,
      averageRating: 0,
      reviewCount: 0,
      seller: { id: 'b-1', name: 'Karim Store', logo: 'https://cdn.example/logo.png' },
      category: { slug: 'food-bazar', name: 'খাদ্য বাজার', nameEn: 'Food Bazar' },
    });
  });

  it('uses the selling price when there is no online price', () => {
    expect(normalizeProduct({ ...ROW, online_price: null }).price).toBe(450);
  });

  it('shows no discount when MRP is missing or not higher than the price', () => {
    expect(normalizeProduct({ ...ROW, mrp: null }).discountPercent).toBe(0);
    expect(normalizeProduct({ ...ROW, mrp: '400' }).discountPercent).toBe(0);
  });

  it('falls back to the long description and to no image', () => {
    const p = normalizeProduct({ ...ROW, online_description: null, primary_image_url: null });
    expect(p.description).toBe('Long description');
    expect(p.image).toBeNull();
  });
});

describe('marketplace API', () => {
  it('lists products of a bazar with paging and search', async () => {
    const http = fakeHttp({ success: true, data: [ROW], pagination: { total: 41, page: 2, limit: 20 } });
    const api = createMarketplaceApi(http);
    const result = await api.listProducts({ category: 'food-bazar', search: 'rice', page: 2 });
    expect(http.get).toHaveBeenCalledWith('/marketplace/products', {
      params: { category: 'food-bazar', search: 'rice', page: 2, limit: 20 },
    });
    expect(result).toEqual({ items: [normalizeProduct(ROW)], total: 41, page: 2, limit: 20 });
  });

  it('leaves out empty filters', async () => {
    const http = fakeHttp({ success: true, data: [], pagination: { total: 0, page: 1, limit: 20 } });
    await createMarketplaceApi(http).listProducts({ search: '  ' });
    expect(http.get).toHaveBeenCalledWith('/marketplace/products', { params: { page: 1, limit: 20 } });
  });

  it('gets one product', async () => {
    const http = fakeHttp({ success: true, data: ROW });
    await expect(createMarketplaceApi(http).getProduct('p-1')).resolves.toEqual(normalizeProduct(ROW));
    expect(http.get).toHaveBeenCalledWith('/marketplace/products/p-1');
  });

  it('returns null for a product that is not in the marketplace (404)', async () => {
    const http = { get: jest.fn().mockRejectedValue({ response: { status: 404 } }) };
    await expect(createMarketplaceApi(http).getProduct('gone')).resolves.toBeNull();
  });

  it('passes other errors through', async () => {
    const err = { response: { status: 500 } };
    const http = { get: jest.fn().mockRejectedValue(err) };
    await expect(createMarketplaceApi(http).getProduct('p-1')).rejects.toBe(err);
  });

  it('lists marketplace categories', async () => {
    const http = fakeHttp({
      success: true,
      data: [{ category_uuid: 'c-1', parent_uuid: null, name: 'খাদ্য', name_en: 'Food', slug: 'food-bazar', description: 'd' }],
    });
    await expect(createMarketplaceApi(http).listCategories()).resolves.toEqual([
      { id: 'c-1', parentId: null, name: 'খাদ্য', nameEn: 'Food', slug: 'food-bazar', description: 'd' },
    ]);
    expect(http.get).toHaveBeenCalledWith('/marketplace/categories');
  });
});
