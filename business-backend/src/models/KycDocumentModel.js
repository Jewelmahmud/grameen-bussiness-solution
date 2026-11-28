/**
 * A shop's verification files: rows in marketplace.kyc_documents, objects in private storage. Every query
 * is by business. A row with replaced_at is history that only platform admins see.
 */
const crypto = require('crypto');
const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const files = require('../attachments/attachmentRules');
const rules = require('../marketplace/kycDocumentRules');
const { assertScope } = require('../utils/businessScope');
const { getStorage, PRIVATE } = require('../storage');
const { documentKey } = require('../storage/folderNames');
const StorageFolders = require('../storage/storageFolders');

const VENDOR_COLUMNS = 'document_uuid, kind, file_name, mime_type, size_bytes, created_at';
const ADMIN_COLUMNS = `${VENDOR_COLUMNS}, verified_at, replaced_at`;
const STATE_COLUMNS = 'document_uuid, kind, verified_at, storage_key';
const CURRENT = 'AND replaced_at IS NULL';

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const noFile = () => fail(404, 'ফাইল পাওয়া যায়নি');

/** No row points at the object any more, so it cannot be reached even if removing it fails. */
const discard = (key) => getStorage().remove(PRIVATE, key)
  .catch((error) => console.error('[kyc] file left in storage:', key, error.message));

/** Changes to one shop's files run one at a time, with the shop's verification status held still. */
const withBusiness = (businessUuid, work) => SafeQuery.transaction(async (client) => {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`marketplace.kyc_documents:${businessUuid}`]);
  const kyc = await client.query(
    'SELECT verification_status FROM marketplace.vendor_kyc WHERE business_uuid = $1 FOR UPDATE',
    [businessUuid],
  );
  return work(client, kyc.rows[0]?.verification_status || null);
});

const hide = 'UPDATE marketplace.kyc_documents SET replaced_at = NOW() WHERE business_uuid = $1';
const erase = 'DELETE FROM marketplace.kyc_documents WHERE business_uuid = $1';

class KycDocumentModel {
  static async list(businessUuid, { admin = false } = {}) {
    const res = await SafeQuery.execute(
      `SELECT ${admin ? ADMIN_COLUMNS : VENDOR_COLUMNS} FROM marketplace.kyc_documents
       WHERE business_uuid = $1 ${admin ? '' : CURRENT}
       ORDER BY created_at DESC`,
      [businessUuid],
    );
    return res.rows;
  }

  static async upload(scope, { kind, buffer, originalName }, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    rules.assertKind(kind);
    if (!buffer || !buffer.length) throw fail(400, 'ফাইল বেছে নিন');
    if (buffer.length > files.MAX_BYTES) throw fail(400, 'ফাইল ৫ এমবি-র বেশি হতে পারবে না');
    const type = files.sniffType(buffer);
    if (!type) throw fail(400, 'শুধু PDF, JPG, PNG বা WebP ফাইল দেওয়া যাবে');

    const folders = await StorageFolders.forShop(tenantUuid, businessUuid);
    const key = documentKey({
      ...folders, area: 'verification', fileName: `${crypto.randomUUID()}.${files.extensionOf(type)}`,
    });
    await getStorage().put(PRIVATE, key, buffer, type);

    let outcome;
    try {
      outcome = await withBusiness(businessUuid, async (client, status) => {
        const current = (await client.query(
          `SELECT ${STATE_COLUMNS} FROM marketplace.kyc_documents WHERE business_uuid = $1 ${CURRENT}`,
          [businessUuid],
        )).rows;
        const plan = rules.planUpload({ kind, status, current });
        // The old file leaves the current set first: one current file per named kind.
        if (plan.keep.length) await client.query(`${hide} AND document_uuid = ANY($2::uuid[])`, [businessUuid, plan.keep]);
        if (plan.discard.length) await client.query(`${erase} AND document_uuid = ANY($2::uuid[])`, [businessUuid, plan.discard]);
        const inserted = await client.query(
          `INSERT INTO marketplace.kyc_documents
             (tenant_uuid, business_uuid, kind, file_name, mime_type, size_bytes, storage_key, uploaded_by_uuid)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
           RETURNING ${VENDOR_COLUMNS}`,
          [tenantUuid, businessUuid, kind, files.cleanName(originalName, type), type, buffer.length, key, userId || null],
        );
        if (plan.nextStatus) {
          await client.query(
            `UPDATE marketplace.vendor_kyc SET verification_status = 'pending_verification',
               rejection_reason = NULL, submitted_at = NOW(), updated_at = NOW()
             WHERE business_uuid = $1`,
            [businessUuid],
          );
        }
        return {
          row: inserted.rows[0],
          unused: current.filter((d) => plan.discard.includes(d.document_uuid)).map((d) => d.storage_key),
        };
      });
    } catch (error) {
      await discard(key);
      throw error;
    }
    await Promise.all(outcome.unused.map(discard));
    return outcome.row;
  }

  /** One file of this shop, with where it is stored. */
  static async find(businessUuid, documentUuid, { admin = false } = {}) {
    if (!SecurityUtils.isValidUUID(String(documentUuid || ''))) throw noFile();
    const res = await SafeQuery.execute(
      `SELECT ${VENDOR_COLUMNS}, storage_key FROM marketplace.kyc_documents
       WHERE business_uuid = $1 AND document_uuid = $2 ${admin ? '' : CURRENT}`,
      [businessUuid, documentUuid],
    );
    if (!res.rows[0]) throw noFile();
    return res.rows[0];
  }

  static async read(row) {
    return getStorage().get(PRIVATE, row.storage_key);
  }

  static async remove(scope, documentUuid) {
    const { businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(String(documentUuid || ''))) throw noFile();
    const unused = await withBusiness(businessUuid, async (client, status) => {
      const document = (await client.query(
        `SELECT ${STATE_COLUMNS} FROM marketplace.kyc_documents
         WHERE business_uuid = $1 AND document_uuid = $2 ${CURRENT}`,
        [businessUuid, documentUuid],
      )).rows[0];
      if (!document) throw noFile();
      const keep = rules.planDelete({ status, document }) === 'keep';
      await client.query(`${keep ? hide : erase} AND document_uuid = $2`, [businessUuid, documentUuid]);
      return keep ? null : document.storage_key;
    });
    if (unused) await discard(unused);
  }

  /** An admin verified the shop: its current files are now part of the record. */
  static async markVerified(businessUuid) {
    await SafeQuery.execute(
      `UPDATE marketplace.kyc_documents SET verified_at = NOW() WHERE business_uuid = $1 ${CURRENT}`,
      [businessUuid],
    );
  }
}

module.exports = KycDocumentModel;
