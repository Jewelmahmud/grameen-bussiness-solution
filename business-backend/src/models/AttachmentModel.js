/**
 * Files on a business's records: a row in core.attachments and the object in private storage under the
 * owner and shop folders, with a random name. Every read and delete is by tenant and business.
 */
const crypto = require('crypto');
const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const rules = require('../attachments/attachmentRules');
const { assertScope } = require('../utils/businessScope');
const { getStorage, PRIVATE } = require('../storage');
const { documentKey } = require('../storage/folderNames');
const StorageFolders = require('../storage/storageFolders');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const isId = (v) => SecurityUtils.isValidUUID(String(v || ''));
const PUBLIC_COLUMNS = 'attachment_uuid, entity_type, entity_uuid, file_name, mime_type, size_bytes, created_at';
const WHERE_ONE = 'tenant_uuid = $1 AND business_uuid = $2 AND attachment_uuid = $3';

/** No row points at the object any more, so it cannot be reached even if removing it fails. */
const discard = (key) => getStorage().remove(PRIVATE, key)
  .catch((error) => console.error('[attachments] file left in storage:', key, error.message));

class AttachmentModel {
  /** The record a file belongs to must be one of this business's. */
  async assertRecord(scope, entityType, entityUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const entity = rules.ENTITIES[entityType];
    if (!entity || !isId(entityUuid)) throw fail(400, 'কোন রেকর্ডের ফাইল তা সঠিক নয়');
    const res = await SafeQuery.execute(entity.existsSql, [tenantUuid, businessUuid, entityUuid]);
    if (!res.rows[0]) throw fail(404, 'রেকর্ডটি পাওয়া যায়নি');
  }

  async list(scope, entityType, entityUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    await this.assertRecord(scope, entityType, entityUuid);
    const res = await SafeQuery.execute(
      `SELECT ${PUBLIC_COLUMNS} FROM core.attachments
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND entity_type = $3 AND entity_uuid = $4
       ORDER BY created_at DESC`,
      [tenantUuid, businessUuid, entityType, entityUuid],
    );
    return res.rows;
  }

  async create(scope, { entityType, entityUuid, buffer, originalName }, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!buffer || !buffer.length) throw fail(400, 'ফাইল বেছে নিন');
    if (buffer.length > rules.MAX_BYTES) throw fail(400, 'ফাইল ৫ এমবি-র বেশি হতে পারবে না');
    const type = rules.sniffType(buffer);
    if (!type) throw fail(400, 'শুধু PDF, JPG, PNG বা WebP ফাইল দেওয়া যাবে');
    await this.assertRecord(scope, entityType, entityUuid);

    const storedName = `${crypto.randomUUID()}.${rules.extensionOf(type)}`;
    const folders = await StorageFolders.forShop(tenantUuid, businessUuid);
    const key = documentKey({ ...folders, area: 'records', fileName: storedName });
    await getStorage().put(PRIVATE, key, buffer, type);
    try {
      const res = await SafeQuery.execute(
        `INSERT INTO core.attachments
           (tenant_uuid, business_uuid, entity_type, entity_uuid, file_name, mime_type, size_bytes, stored_name,
            uploaded_by_uuid, storage_key)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         RETURNING ${PUBLIC_COLUMNS}`,
        [tenantUuid, businessUuid, entityType, entityUuid, rules.cleanName(originalName, type), type, buffer.length,
          storedName, userId || null, key],
      );
      return res.rows[0];
    } catch (error) {
      await discard(key);
      throw error;
    }
  }

  /** The row of one file of this business, with where it is stored. */
  async find(scope, attachmentUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!isId(attachmentUuid)) throw fail(404, 'ফাইল পাওয়া যায়নি');
    const res = await SafeQuery.execute(
      `SELECT ${PUBLIC_COLUMNS}, storage_key FROM core.attachments WHERE ${WHERE_ONE}`,
      [tenantUuid, businessUuid, attachmentUuid],
    );
    if (!res.rows[0]) throw fail(404, 'ফাইল পাওয়া যায়নি');
    return res.rows[0];
  }

  async read(scope, row) {
    assertScope(scope);
    if (!row.storage_key) throw fail(404, 'ফাইল পাওয়া যায়নি');
    return getStorage().get(PRIVATE, row.storage_key);
  }

  async remove(scope, row) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    await SafeQuery.execute(
      `DELETE FROM core.attachments WHERE ${WHERE_ONE}`,
      [tenantUuid, businessUuid, row.attachment_uuid],
    );
    if (row.storage_key) await discard(row.storage_key);
  }
}

module.exports = new AttachmentModel();
