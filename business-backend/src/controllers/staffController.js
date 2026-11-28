const MemberModel = require('../models/MemberModel');
const PlanModel = require('../models/PlanModel');
const Gilab = require('../auth/gilabAppClient');
const TenantContext = require('../utils/tenantContext');
const Roles = require('../auth/roles');
const SecurityUtils = require('../utils/security');
const { MEMBER_ROLES } = require('../auth/permissions');
const { entitlementsFromPlan, limitOf, withinLimit } = require('../plans/entitlements');

const fail = (statusCode, message, extra = {}) => Object.assign(new Error(message), { statusCode, extra });
const ipOf = (req) => String(req.ip || (req.connection && req.connection.remoteAddress) || '0.0.0.0');

/**
 * /api/v1/staff: the owner's staff screen. Only the owner (or a platform admin) may use it; staff of
 * every role are refused. GiLab holds the account, we hold the role (core.tenant_members).
 */
class StaffController {
  async _owner(req) {
    if (!Roles.canWriteTenant(req.user)) throw fail(403, 'শুধু মালিক স্টাফ পরিচালনা করতে পারেন');
    return (await TenantContext.resolve(req)).tenantUuid;
  }

  async list(req, res) {
    try {
      const tenantUuid = await this._owner(req);
      return res.json({ success: true, data: { items: await MemberModel.list(tenantUuid) } });
    } catch (e) { return TenantContext.sendError(res, e, 'স্টাফের তালিকা লোড করতে ব্যর্থ'); }
  }

  async lookup(req, res) {
    try {
      await this._owner(req);
      const phone = String(req.body.phone || '').trim();
      if (!phone) throw fail(400, 'মোবাইল নম্বর প্রয়োজন');
      const user = await Gilab.lookup(phone, ipOf(req));
      if (!user) return res.json({ success: true, data: { found: false } });
      const name = [user.firstName, user.lastName].filter(Boolean).join(' ');
      return res.json({ success: true, data: { found: true, name, phone: user.phone || phone } });
    } catch (e) { return TenantContext.sendError(res, e, 'অনুসন্ধান ব্যর্থ'); }
  }

  async add(req, res) {
    try {
      const tenantUuid = await this._owner(req);
      const body = req.body || {};
      const phone = String(body.phone || '').trim();
      if (!phone) throw fail(400, 'মোবাইল নম্বর প্রয়োজন');
      if (!MEMBER_ROLES.includes(body.role)) throw fail(400, 'ভূমিকা অবৈধ (manager, accountant, cashier, staff)');

      // the plan's users limit counts the owner plus active staff
      const entitlements = entitlementsFromPlan(await PlanModel.getForTenant(tenantUuid));
      const current = 1 + await MemberModel.countActive(tenantUuid);
      if (!withinLimit(entitlements, 'users', current)) {
        return res.status(403).json({
          success: false,
          code: 'PLAN_LIMIT_REACHED',
          limit: 'users',
          max: limitOf(entitlements, 'users'),
          current,
          planCode: entitlements.planCode,
          message: 'আপনার প্ল্যানের সীমা পূর্ণ হয়েছে। আরও যোগ করতে প্ল্যান আপগ্রেড করুন।',
        });
      }

      const ip = ipOf(req);
      const found = await Gilab.lookup(phone, ip);
      let userUuid;
      let account;
      let first = body.first_name;
      let last = body.last_name;
      let email = body.email;
      if (found) {
        await Gilab.grantRole(found.id, ip);
        userUuid = found.id;
        account = 'existing';
        first = found.firstName || first;
        last = found.lastName || last;
        email = found.email || email;
      } else {
        const needs = ['first_name', 'last_name', 'password'].filter((k) => !String(body[k] || '').trim());
        if (needs.length) {
          return res.status(400).json({
            success: false,
            needs,
            message: 'এই নম্বরে অ্যাকাউন্ট নেই। নাম ও পাসওয়ার্ড দিয়ে নতুন অ্যাকাউন্ট তৈরি করুন।',
          });
        }
        userUuid = await Gilab.register({
          firstName: String(body.first_name).trim(), lastName: String(body.last_name).trim(), phone, email, password: body.password,
        });
        account = 'created';
      }
      if (!SecurityUtils.isValidUUID(userUuid)) throw fail(502, 'GiLab থেকে অবৈধ উত্তর এসেছে');

      const member = await MemberModel.add(tenantUuid, {
        user_uuid: userUuid,
        role: body.role,
        business_uuid: body.business_uuid || null,
        branch_uuid: body.branch_uuid,
        warehouse_uuid: body.warehouse_uuid,
        designation: body.designation,
        phone,
        first_name: first,
        last_name: last,
        email,
      }, req.user.id);
      return res.status(201).json({ success: true, data: { ...member, account }, message: 'স্টাফ যোগ হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'স্টাফ যোগ করতে ব্যর্থ'); }
  }

  async update(req, res) {
    try {
      const tenantUuid = await this._owner(req);
      const data = await MemberModel.update(tenantUuid, req.params.memberUuid, req.body || {}, req.user.id);
      return res.json({ success: true, data, message: 'স্টাফের তথ্য আপডেট হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'আপডেট করতে ব্যর্থ'); }
  }

  async remove(req, res) {
    try {
      const tenantUuid = await this._owner(req);
      const data = await MemberModel.remove(tenantUuid, req.params.memberUuid, req.user.id);
      return res.json({ success: true, data, message: 'স্টাফ সরানো হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'সরাতে ব্যর্থ'); }
  }
}

module.exports = new StaffController();
