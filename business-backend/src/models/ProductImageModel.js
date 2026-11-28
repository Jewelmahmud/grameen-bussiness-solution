/**
 * A product's images: rows in catalog.product_images, objects in public storage. The first image is kept
 * in products.primary_image_url, which the storefront and the desktop POS read.
 */
const SafeQuery = require('../utils/safeQuery');
const { getStorage, PUBLIC } = require('../storage');
const { productImageKey } = require('../storage/folderNames');
const StorageFolders = require('../storage/storageFolders');
const { cleanProductImage } = require('../storage/imageProcessing');

const MAX_PER_PRODUCT = 8;
const COLUMNS = 'id::text AS image_id, image_url, display_order';
const LIST = `SELECT ${COLUMNS} FROM catalog.product_images WHERE product_uuid = $1 ORDER BY display_order, id`;

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const full = () => fail(400, 'একটি পণ্যে সর্বোচ্চ ৮টি ছবি দেওয়া যায়');
const noProduct = () => fail(404, 'পণ্য পাওয়া যায়নি');
const noImage = () => fail(404, 'ছবি পাওয়া যায়নি');

/** No row points at the object any more; a failed removal only leaves an unused object behind. */
const discard = (key) => getStorage().remove(PUBLIC, key)
  .catch((error) => console.error('[product-images] file left in storage:', key, error.message));

/** Changes to one product's images run one at a time, behind its row. */
const withProduct = (productUuid, work) => SafeQuery.transaction(async (client) => {
  const locked = await client.query(
    'SELECT product_uuid FROM catalog.products WHERE product_uuid = $1 FOR UPDATE',
    [productUuid],
  );
  if (!locked.rows[0]) throw noProduct();
  return work(client);
});

/** updated_at moves too, so the desktop POS picks the change up when it syncs. */
const syncMainImage = (client, productUuid) => client.query(
  `UPDATE catalog.products SET primary_image_url =
     (SELECT image_url FROM catalog.product_images WHERE product_uuid = $1 ORDER BY display_order, id LIMIT 1),
     updated_at = NOW()
   WHERE product_uuid = $1`,
  [productUuid],
);

class ProductImageModel {
  static async productOf(productUuid) {
    const res = await SafeQuery.execute(
      'SELECT product_uuid, tenant_uuid, business_uuid FROM catalog.products WHERE product_uuid = $1',
      [productUuid],
    );
    const row = res.rows[0];
    if (!row) throw noProduct();
    return { productUuid: row.product_uuid, tenantUuid: row.tenant_uuid, businessUuid: row.business_uuid };
  }

  static async list(productUuid) {
    return (await SafeQuery.execute(LIST, [productUuid])).rows;
  }

  static async add(product, buffer, userId = null) {
    const { productUuid, tenantUuid, businessUuid } = product;
    // A full product is refused before any work; the count is repeated behind the lock.
    const before = await SafeQuery.execute(
      'SELECT count(*)::int AS n FROM catalog.product_images WHERE product_uuid = $1',
      [productUuid],
    );
    if (before.rows[0].n >= MAX_PER_PRODUCT) throw full();

    const image = await cleanProductImage(buffer);
    const { shopFolder } = await StorageFolders.forShop(tenantUuid, businessUuid);
    const key = productImageKey({ tenantUuid, shopFolder, extension: image.extension });
    const storage = getStorage();
    await storage.put(PUBLIC, key, image.buffer, image.mimeType);
    try {
      return await withProduct(productUuid, async (client) => {
        const { n, last } = (await client.query(
          `SELECT count(*)::int AS n, COALESCE(MAX(display_order), 0)::int AS last
           FROM catalog.product_images WHERE product_uuid = $1`,
          [productUuid],
        )).rows[0];
        if (n >= MAX_PER_PRODUCT) throw full();
        const inserted = await client.query(
          `INSERT INTO catalog.product_images
             (product_uuid, image_url, display_order, storage_key, size_bytes, mime_type, uploaded_by_uuid)
           VALUES ($1,$2,$3,$4,$5,$6,$7)
           RETURNING ${COLUMNS}`,
          [productUuid, storage.publicUrl(key), last + 1, key, image.buffer.length, image.mimeType, userId || null],
        );
        await syncMainImage(client, productUuid);
        return inserted.rows[0];
      });
    } catch (error) {
      await discard(key);
      throw error;
    }
  }

  /** `imageIds` is every image of the product, in the new order. */
  static async reorder(productUuid, imageIds) {
    const wanted = Array.isArray(imageIds) ? imageIds.map(String) : [];
    return withProduct(productUuid, async (client) => {
      const current = (await client.query(
        'SELECT id::text AS image_id FROM catalog.product_images WHERE product_uuid = $1',
        [productUuid],
      )).rows.map((r) => r.image_id);
      const complete = wanted.length > 0 && wanted.length === current.length
        && new Set(wanted).size === wanted.length && wanted.every((id) => current.includes(id));
      if (!complete) throw fail(400, 'পণ্যের সব ছবির সঠিক ক্রম দিন');
      await client.query(
        `UPDATE catalog.product_images AS image SET display_order = wanted.position::int
         FROM unnest($2::bigint[]) WITH ORDINALITY AS wanted(id, position)
         WHERE image.id = wanted.id AND image.product_uuid = $1`,
        [productUuid, wanted],
      );
      await syncMainImage(client, productUuid);
      return (await client.query(LIST, [productUuid])).rows;
    });
  }

  static async remove(productUuid, imageId) {
    if (!/^\d{1,18}$/.test(String(imageId))) throw noImage();
    const key = await withProduct(productUuid, async (client) => {
      const gone = await client.query(
        'DELETE FROM catalog.product_images WHERE product_uuid = $1 AND id = $2 RETURNING storage_key',
        [productUuid, imageId],
      );
      if (!gone.rows[0]) throw noImage();
      await syncMainImage(client, productUuid);
      return gone.rows[0].storage_key;
    });
    if (key) await discard(key);
  }

  /** The stored objects of a product's images. */
  static async keysOf(productUuid) {
    const res = await SafeQuery.execute(
      'SELECT storage_key FROM catalog.product_images WHERE product_uuid = $1 AND storage_key IS NOT NULL',
      [productUuid],
    );
    return res.rows.map((r) => r.storage_key);
  }

  /** After the product itself is gone: its image rows and objects. */
  static async purge(productUuid, keys) {
    await SafeQuery.execute('DELETE FROM catalog.product_images WHERE product_uuid = $1', [productUuid]);
    await Promise.all(keys.map(discard));
  }
}

ProductImageModel.MAX_PER_PRODUCT = MAX_PER_PRODUCT;

module.exports = ProductImageModel;
