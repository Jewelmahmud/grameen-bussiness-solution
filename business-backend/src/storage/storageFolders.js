/**
 * The saved folder names of a shop (core.storage_folders). Chosen at the first upload and never changed.
 * All shops of one owner share one owner folder.
 */
const SafeQuery = require('../utils/safeQuery');
const { folderName } = require('./folderNames');

const SAVED = 'SELECT owner_folder, shop_folder FROM core.storage_folders WHERE business_uuid = $1';

const asFolders = (row) => ({ ownerFolder: row.owner_folder, shopFolder: row.shop_folder });

async function ownerFolderFor(client, tenantUuid) {
  const sibling = await client.query(
    'SELECT owner_folder FROM core.storage_folders WHERE tenant_uuid = $1 ORDER BY created_at LIMIT 1',
    [tenantUuid],
  );
  if (sibling.rows[0]) return sibling.rows[0].owner_folder;
  const owner = await client.query(
    `SELECT u.first_name, u.last_name FROM core.tenants t
     LEFT JOIN core.user_cache u ON u.user_uuid = t.user_id
     WHERE t.tenant_uuid = $1`,
    [tenantUuid],
  );
  const { first_name: first, last_name: last } = owner.rows[0] || {};
  return folderName([first, last].filter(Boolean).join(' '), tenantUuid, 'owner');
}

async function forShop(tenantUuid, businessUuid) {
  return SafeQuery.transaction(async (client) => {
    const saved = await client.query(SAVED, [businessUuid]);
    if (saved.rows[0]) return asFolders(saved.rows[0]);

    // One owner at a time, so two first uploads cannot choose two owner folders.
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`core.storage_folders:${tenantUuid}`]);
    const shop = await client.query(
      'SELECT business_name FROM business.businesses WHERE tenant_uuid = $1 AND business_uuid = $2',
      [tenantUuid, businessUuid],
    );
    if (!shop.rows[0]) throw Object.assign(new Error('ব্যবসা পাওয়া যায়নি'), { statusCode: 404 });

    const ownerFolder = await ownerFolderFor(client, tenantUuid);
    const shopFolder = folderName(shop.rows[0].business_name, businessUuid, 'shop');
    await client.query(
      `INSERT INTO core.storage_folders (business_uuid, tenant_uuid, owner_folder, shop_folder)
       VALUES ($1, $2, $3, $4) ON CONFLICT (business_uuid) DO NOTHING`,
      [businessUuid, tenantUuid, ownerFolder, shopFolder],
    );
    return asFolders((await client.query(SAVED, [businessUuid])).rows[0]);
  });
}

module.exports = { forShop };
