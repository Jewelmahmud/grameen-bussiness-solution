const WarrantyModel = require('../models/WarrantyModel');
const TenantContext = require('../utils/tenantContext');

/**
 * /api/v1/warranty - lookup of sold units and warranty claims.
 * Errors: the model's own 4xx messages pass through; anything else is a generic 500
 * (raw database messages never reach the client).
 */
function fail(res, error, message) {
  if (error && error.statusCode && error.statusCode < 500) {
    return res.status(error.statusCode).json({ success: false, message: error.message });
  }
  console.error('[Warranty]', error && error.message);
  return res.status(500).json({ success: false, message });
}

async function readScope(req, res) {
  const scope = await TenantContext.resolveScope(req, { requireWrite: false });
  if (!TenantContext.canRead(req.user)) {
    res.status(403).json({ success: false, message: 'অনুমতি নেই' });
    return null;
  }
  return scope;
}

class WarrantyController {
  async lookup(req, res) {
    try {
      const scope = await readScope(req, res);
      if (!scope) return undefined;
      const data = await WarrantyModel.lookup(scope, String(req.query.q).trim());
      return res.json({ success: true, data });
    } catch (error) {
      return fail(res, error, 'ওয়ারেন্টি খুঁজতে ব্যর্থ');
    }
  }

  async list(req, res) {
    try {
      const scope = await readScope(req, res);
      if (!scope) return undefined;
      const data = await WarrantyModel.list(scope, {
        status: req.query.status,
        expiringWithinDays: req.query.expiring_within_days,
        limit: req.query.limit,
        offset: req.query.offset,
      });
      return res.json({ success: true, data });
    } catch (error) {
      return fail(res, error, 'ওয়ারেন্টি তালিকা লোড করতে ব্যর্থ');
    }
  }

  async get(req, res) {
    try {
      const scope = await readScope(req, res);
      if (!scope) return undefined;
      const data = await WarrantyModel.get(scope, req.params.warrantyUuid);
      return res.json({ success: true, data });
    } catch (error) {
      return fail(res, error, 'ওয়ারেন্টি লোড করতে ব্যর্থ');
    }
  }

  async createClaim(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: true });
      const body = req.body || {};
      const data = await WarrantyModel.createClaim(scope, req.params.warrantyUuid, {
        issueDescription: body.issue_description,
        claimType: body.claim_type || null,
        overrideExpired: body.override_expired === true || body.override_expired === 'true',
        notes: body.notes || null,
        userId: req.user.id,
      });
      return res.status(201).json({ success: true, data, message: 'ক্লেইম গ্রহণ করা হয়েছে' });
    } catch (error) {
      return fail(res, error, 'ক্লেইম তৈরি করতে ব্যর্থ');
    }
  }

  async listClaims(req, res) {
    try {
      const scope = await readScope(req, res);
      if (!scope) return undefined;
      const data = await WarrantyModel.listClaims(scope, {
        status: req.query.status, limit: req.query.limit, offset: req.query.offset,
      });
      return res.json({ success: true, data });
    } catch (error) {
      return fail(res, error, 'ক্লেইম তালিকা লোড করতে ব্যর্থ');
    }
  }

  async updateClaim(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: true });
      const body = req.body || {};
      const data = await WarrantyModel.updateClaim(scope, req.params.claimUuid, {
        status: body.status,
        resolutionType: body.resolution_type,
        cost: body.cost,
        resolutionNotes: body.resolution_notes,
        userId: req.user.id,
      });
      return res.json({ success: true, data });
    } catch (error) {
      return fail(res, error, 'ক্লেইম আপডেট করতে ব্যর্থ');
    }
  }
}

module.exports = new WarrantyController();
