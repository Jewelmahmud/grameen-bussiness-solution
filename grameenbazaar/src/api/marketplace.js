/**
 * Public marketplace API of Grameen Business (/api/v1/marketplace).
 * Products shown here are ERP products that their seller published to Grameen Bazaar.
 */
const toNumber = (v) => (v === null || v === undefined || v === '' ? null : Number(v));

export function normalizeProduct(row) {
  const price = toNumber(row.online_price) ?? toNumber(row.selling_price) ?? 0;
  const mrp = toNumber(row.mrp);
  const discountPercent = mrp && mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0;

  return {
    id: row.product_uuid,
    name: row.name,
    sku: row.sku,
    image: row.primary_image_url || null,
    description: row.online_description || row.description || '',
    price,
    mrp,
    discountPercent,
    featured: Boolean(row.is_featured),
    onlineStock: row.online_stock != null ? Number(row.online_stock) : null,
    averageRating: row.average_rating != null ? Number(row.average_rating) : 0,
    reviewCount: row.review_count != null ? Number(row.review_count) : 0,
    seller: { id: row.business_uuid, name: row.business_name, logo: row.business_logo || null },
    category: {
      slug: row.marketplace_category_slug || null,
      name: row.marketplace_category_name || null,
      nameEn: row.marketplace_category_name_en || null,
    },
  };
}

export function normalizeCategory(row) {
  return {
    id: row.category_uuid,
    parentId: row.parent_uuid || null,
    name: row.name,
    nameEn: row.name_en,
    slug: row.slug,
    description: row.description,
  };
}

export const PAGE_SIZE = 20;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Public fields of a seller's business; nothing else from the row is kept. */
export function normalizeStore(row) {
  return {
    id: row.business_uuid,
    name: row.business_name,
    logo: row.logo_url || null,
    type: row.business_type_name_bn || row.business_type_name || null,
    address: row.address || null,
    phone: row.phone || null,
  };
}

export function createMarketplaceApi(http) {
  return {
    async listProducts({ category, search, location, minPrice, maxPrice, sort, page = 1, limit = PAGE_SIZE } = {}) {
      const params = {};
      if (category) params.category = category;
      if (search && search.trim()) params.search = search.trim();
      if (location && String(location).trim()) params.location = String(location).trim();
      if (minPrice !== '' && minPrice != null) params.min_price = minPrice;
      if (maxPrice !== '' && maxPrice != null) params.max_price = maxPrice;
      if (sort) params.sort = sort;
      params.page = page;
      params.limit = limit;

      const { data } = await http.get('/marketplace/products', { params });
      const pagination = data.pagination || {};
      return {
        items: (data.data || []).map(normalizeProduct),
        total: pagination.total ?? 0,
        page: pagination.page ?? page,
        limit: pagination.limit ?? limit,
      };
    },

    async getProduct(id) {
      try {
        const { data } = await http.get(`/marketplace/products/${encodeURIComponent(id)}`);
        return data.data ? normalizeProduct(data.data) : null;
      } catch (error) {
        if (error && error.response && error.response.status === 404) return null;
        throw error;
      }
    },

    /** A seller by its business id, or null when there is no such store. */
    async getStore(id) {
      if (!UUID.test(String(id || ''))) return null;
      try {
        const { data } = await http.get(`/businesses/${id}`);
        return data.data ? normalizeStore(data.data) : null;
      } catch (error) {
        if (error && error.response && error.response.status === 404) return null;
        throw error;
      }
    },

    /** The seller's live listings. */
    async listStoreProducts(id) {
      const { data } = await http.get(`/marketplace/businesses/${encodeURIComponent(id)}/products`, { params: { limit: 100 } });
      return (data.data || []).map(normalizeProduct);
    },

    async listCategories() {
      const { data } = await http.get('/marketplace/categories');
      return (data.data || []).map(normalizeCategory);
    },

    async placeOrder(payload) {
      const { data } = await http.post('/marketplace/checkout', payload);
      return data.data;
    },

    async listBuyerOrders(params = {}) {
      const { data } = await http.get('/marketplace/orders', { params });
      return data.data || { items: [], total: 0 };
    },

    async getBuyerOrder(orderUuid) {
      const { data } = await http.get(`/marketplace/orders/${encodeURIComponent(orderUuid)}`);
      return data.data || null;
    },

    async requestReturn(orderUuid, reason) {
      const { data } = await http.post(`/marketplace/orders/${encodeURIComponent(orderUuid)}/return`, { reason });
      return data.data;
    },

    async listProductReviews(productId) {
      const { data } = await http.get(`/marketplace/products/${encodeURIComponent(productId)}/reviews`);
      return data.data || { items: [], average_rating: 0, review_count: 0 };
    },

    async submitProductReview(productId, payload) {
      const { data } = await http.post(`/marketplace/products/${encodeURIComponent(productId)}/reviews`, payload);
      return data.data;
    },
  };
}
