/**
 * Verification files. A vendor route is for the shop's owner or a platform admin: an NID scan is not for
 * staff or support. Admin routes are behind the admin router's role check.
 */
const KycDocumentModel = require('../models/KycDocumentModel');
const TenantContext = require('../utils/tenantContext');
const Roles = require('../auth/roles');
const { sendDownload } = require('../utils/sendDownload');

const FAILED = 'ফাইলের কাজটি করা যায়নি';

/** Errors with a status are for the user; anything else is logged and answered with a general message. */
function sendError(res, error) {
  if (!error.statusCode) console.error('[kyc-documents]', error.message);
  return res.status(error.statusCode || 500).json({ success: false, message: error.statusCode ? error.message : FAILED });
}

const handle = (work, status = 200) => async (req, res) => {
  try {
    res.status(status).json({ success: true, data: await work(req) });
  } catch (error) { sendError(res, error); }
};

const download = (find) => async (req, res) => {
  try {
    const row = await find(req);
    return sendDownload(res, row, await KycDocumentModel.read(row));
  } catch (error) { return sendError(res, error); }
};

async function ownerOnly(req, res, next) {
  try {
    if ((await TenantContext.memberOf(req)) || !Roles.canWriteTenant(req.user)) {
      return res.status(403).json({ success: false, message: 'আপনার এই কাজের অনুমতি নেই' });
    }
    return next();
  } catch (error) { return sendError(res, error); }
}

const scopeOf = (req, requireWrite = true) => TenantContext.resolveScope(req, { requireWrite });

module.exports = {
  ownerOnly,

  list: handle(async (req) => KycDocumentModel.list((await scopeOf(req, false)).businessUuid)),

  upload: handle(async (req) => KycDocumentModel.upload(await scopeOf(req), {
    kind: req.body?.kind, buffer: req.file?.buffer, originalName: req.file?.originalname,
  }, req.user.id), 201),

  download: download(async (req) => KycDocumentModel.find(
    (await scopeOf(req, false)).businessUuid, req.params.documentUuid,
  )),

  remove: handle(async (req) => {
    await KycDocumentModel.remove(await scopeOf(req), req.params.documentUuid);
    return { document_uuid: req.params.documentUuid };
  }),

  adminList: handle((req) => KycDocumentModel.list(req.params.businessUuid, { admin: true })),

  adminDownload: download((req) => KycDocumentModel.find(
    req.params.businessUuid, req.params.documentUuid, { admin: true },
  )),
};
