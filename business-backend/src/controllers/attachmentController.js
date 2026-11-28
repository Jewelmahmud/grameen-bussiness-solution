const AttachmentModel = require('../models/AttachmentModel');
const TenantContext = require('../utils/tenantContext');
const Roles = require('../auth/roles');
const { can } = require('../auth/permissions');
const { loadEntitlements } = require('../middleware/entitlements');
const { ENTITIES } = require('../attachments/attachmentRules');
const { sendDownload } = require('../utils/sendDownload');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const FAILED = 'ফাইলের কাজটি করা যায়নি';

/** Only the tenant's own people: owner, platform side, or staff. */
async function context(req, { requireWrite }) {
  const member = await TenantContext.memberOf(req);
  if (!member && !Roles.canReadTenant(req.user)) throw fail(403, 'আপনার এই কাজের অনুমতি নেই');
  const scope = await TenantContext.resolveScope(req, { requireWrite });
  return { scope, member };
}

/** The plan and the staff role must allow the record the file hangs on. */
async function allow(req, member, entityType, action) {
  const entity = ENTITIES[entityType];
  if (!entity) throw fail(400, 'কোন রেকর্ডের ফাইল তা সঠিক নয়');
  if (member && !can(member.role, entity.module, action)) throw fail(403, 'আপনার এই কাজের অনুমতি নেই');
  if (!Roles.isPlatformAdmin(req.user) && !(await loadEntitlements(req)).features.includes(entity.feature)) {
    throw fail(403, 'আপনার বর্তমান প্ল্যানে এই সুবিধা নেই।');
  }
}

/** Errors with a status are for the user; anything else is logged and answered with a general message. */
function sendError(res, error) {
  if (error.statusCode) return TenantContext.sendError(res, error, FAILED);
  console.error('[attachments]', error.message);
  return res.status(500).json({ success: false, message: FAILED });
}

const handle = (work, status = 200) => async (req, res) => {
  try {
    res.status(status).json({ success: true, data: await work(req) });
  } catch (error) { sendError(res, error); }
};

module.exports = {
  list: handle(async (req) => {
    const { scope, member } = await context(req, { requireWrite: false });
    await allow(req, member, req.query.entity_type, 'read');
    return AttachmentModel.list(scope, req.query.entity_type, req.query.entity_uuid);
  }),

  create: handle(async (req) => {
    const { scope, member } = await context(req, { requireWrite: true });
    const { entity_type: entityType, entity_uuid: entityUuid } = req.body || {};
    await allow(req, member, entityType, 'write');
    return AttachmentModel.create(scope, {
      entityType, entityUuid, buffer: req.file?.buffer, originalName: req.file?.originalname,
    }, req.user.id);
  }, 201),

  async download(req, res) {
    try {
      const { scope, member } = await context(req, { requireWrite: false });
      const row = await AttachmentModel.find(scope, req.params.attachmentUuid);
      await allow(req, member, row.entity_type, 'read');
      const bytes = await AttachmentModel.read(scope, row);
      return sendDownload(res, row, bytes);
    } catch (error) { return sendError(res, error); }
  },

  remove: handle(async (req) => {
    const { scope, member } = await context(req, { requireWrite: true });
    const row = await AttachmentModel.find(scope, req.params.attachmentUuid);
    await allow(req, member, row.entity_type, 'write');
    await AttachmentModel.remove(scope, row);
    return { attachment_uuid: row.attachment_uuid };
  }),
};
