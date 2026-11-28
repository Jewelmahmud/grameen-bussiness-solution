const express = require('express');
const router = express.Router();
const moduleController = require('../controllers/moduleController');
const InputValidation = require('../middleware/inputValidation');
const AuthMiddleware = require('../middleware/authMiddleware');
const SecurityUtils = require('../utils/security');
const TenantSettingsModel = require('../models/TenantSettingsModel');
const { checkEnable, checkDisable } = require('../modules/moduleRules');

/**
 * Module Routes - core.modules resource
 * Base path: /api/v1/modules
 *
 * - GET / and GET /:moduleUuid : public (no auth)
 * - POST, PUT, DELETE : auth required, admin roles only
 */

router.use(InputValidation.sanitize());

const ADMIN_ROLES = ['admin', 'super_admin', 'grameen_bazaar_admin'];

// Public: list modules (no auth required)
router.get(
  '/',
  (req, res) => moduleController.getModules(req, res),
);

// ---------------------------------------------------------------------------
// Frontend module-management endpoints (business-frontend ModuleService)
// Base paths under /api/v1/modules: /list, /enabled, /enable, /disable
// Operate on core.tenant_modules for the caller's own tenant (admins may pass
// ?tenant_uuid explicitly).
//
// NOTE: registered before GET /:moduleUuid so fixed paths are not shadowed.
// ---------------------------------------------------------------------------

// Seed module code <-> frontend module id mapping (src/config/modules.js ids)
const { MODULE_CODE_TO_ID, MODULE_ID_TO_CODE } = require('../modules/moduleCodes');

/** Frontend ids of the modules currently switched on for a tenant. */
async function enabledModuleIds(tenantUuid, TenantModuleModel) {
  const rows = await TenantModuleModel.listForTenant(tenantUuid, { is_enabled: true });
  return rows.map((r) => MODULE_CODE_TO_ID[String(r.module_code).toUpperCase()] || String(r.module_code).toLowerCase());
}

/** GET /api/v1/modules/list — all available modules with frontend ids */
router.get(
  '/list',
  AuthMiddleware.requireAuth,
  (req, res) => moduleController.listModulesWithIds(req, res, MODULE_CODE_TO_ID),
);

/** GET /api/v1/modules/enabled — enabled module ids for the caller's tenant */
router.get(
  '/enabled',
  AuthMiddleware.requireAuth,
  async (req, res) => {
    try {
      const TenantContext = require('../utils/tenantContext');
      const TenantModuleModel = require('../models/TenantModuleModel');
      const TenantModel = require('../models/TenantModel');
      const pool = require('../config/database');

      const user = req.user;
      let explicit = req.query.tenant_uuid || req.query.tenantUuid || null;
      if (explicit && !SecurityUtils.isValidUUID(explicit)) {
        return res.status(400).json({ success: false, message: 'অবৈধ tenant UUID' });
      }

      let tenantUuid = explicit || (await TenantSettingsModel.getTenantUuidForUser(user.id));

      if (!tenantUuid && !explicit) {
        // Admin-like users with no own tenant: fall back to the configured default company tenant
        if (TenantContext.isAdminLike(user) && process.env.GRAMEEN_BAZAAR_ID) {
          const tenants = await TenantModel.getByCompanyId(process.env.GRAMEEN_BAZAAR_ID);
          if (Array.isArray(tenants) && tenants.length > 0) {
            tenantUuid = tenants[0].tenant_uuid;
          }
        }
      }

      if (!tenantUuid) {
        return res.status(400).json({
          success: false,
          message: 'টেন্যান্ট শনাক্ত করা যায়নি - tenant_uuid প্রয়োজন',
        });
      }

      const rows = await TenantModuleModel.listForTenant(tenantUuid, { is_enabled: true });
      const modules = [
        ...new Set(
          rows
            .map((row) => MODULE_CODE_TO_ID[String(row.module_code).toUpperCase()] || String(row.module_code).toLowerCase())
            .filter(Boolean),
        ),
      ];

      // Include tenant subscription info when available
      let subscription = null;
      try {
        const tenantRes = await pool.query(
          `SELECT subscription_plan, subscription_status, subscription_amount
           FROM core.tenants WHERE tenant_uuid = $1 LIMIT 1`,
          [tenantUuid],
        );
        const tenant = tenantRes.rows[0];
        if (tenant) {
          subscription = {
            plan: tenant.subscription_plan,
            status: tenant.subscription_status,
            amount: Number(tenant.subscription_amount) || 0,
          };
        }
      } catch (subError) {
        console.warn('[Module] subscription lookup failed:', subError.message);
      }

      return res.json({
        success: true,
        modules,
        subscription: subscription ? { ...subscription, allowedModules: modules } : null,
        tenant_uuid: tenantUuid,
      });
    } catch (error) {
      console.error('[Module] /enabled error:', error.message);
      return res.status(500).json({ success: false, message: error.message || 'মডিউল লোড করতে ব্যর্থ' });
    }
  },
);

/** POST /api/v1/modules/enable { moduleId } */
router.post(
  '/enable',
  AuthMiddleware.requireAuth,
  InputValidation.validate({
    body: { moduleId: { type: 'string', required: true, maxLength: 100 } },
  }),
  async (req, res) => {
    try {
      const TenantContext = require('../utils/tenantContext');
      const TenantModuleModel = require('../models/TenantModuleModel');
      const ModuleModel = require('../models/ModuleModel');

      if (!TenantContext.canWrite(req.user)) {
        return res.status(403).json({ success: false, message: 'আপনার মডিউল পরিবর্তনের অনুমতি নেই' });
      }

      const tenantContext = await TenantContext.resolve(req);
      const moduleId = String(req.body.moduleId);
      const code = MODULE_ID_TO_CODE[moduleId.toLowerCase()] || String(moduleId).toUpperCase();
      const module = await ModuleModel.getByCode(code);
      if (!module) {
        return res.status(404).json({ success: false, message: `মডিউল পাওয়া যায়নি: ${req.body.moduleId}` });
      }

      const enabledIds = await enabledModuleIds(tenantContext.tenantUuid, TenantModuleModel);
      const check = checkEnable(moduleId.toLowerCase(), enabledIds);
      if (!check.ok) {
        return res.status(409).json({
          success: false,
          message: 'আগে প্রয়োজনীয় মডিউল চালু করুন',
          missing: check.missing,
        });
      }

      const row = await TenantModuleModel.upsertForTenant(tenantContext.tenantUuid, {
        module_uuid: module.module_uuid,
        is_enabled: true,
        activated_at: new Date(),
      });

      return res.json({
        success: true,
        module: MODULE_CODE_TO_ID[module.code] || module.code.toLowerCase(),
        module_code: module.code,
        tenant_module: row,
        message: 'মডিউল সক্রিয় হয়েছে',
      });
    } catch (error) {
      console.error('[Module] /enable error:', error.message);
      return res.status(500).json({ success: false, message: error.message || 'মডিউল সক্রিয় করতে ব্যর্থ' });
    }
  },
);

/** POST /api/v1/modules/disable { moduleId } */
router.post(
  '/disable',
  AuthMiddleware.requireAuth,
  InputValidation.validate({
    body: { moduleId: { type: 'string', required: true, maxLength: 100 } },
  }),
  async (req, res) => {
    try {
      const TenantContext = require('../utils/tenantContext');
      const TenantModuleModel = require('../models/TenantModuleModel');
      const ModuleModel = require('../models/ModuleModel');

      if (!TenantContext.canWrite(req.user)) {
        return res.status(403).json({ success: false, message: 'আপনার মডিউল পরিবর্তনের অনুমতি নেই' });
      }

      const tenantContext = await TenantContext.resolve(req);
      const moduleId = String(req.body.moduleId);
      const code = MODULE_ID_TO_CODE[moduleId.toLowerCase()] || String(moduleId).toUpperCase();
      const module = await ModuleModel.getByCode(code);
      if (!module) {
        return res.status(404).json({ success: false, message: `মডিউল পাওয়া যায়নি: ${req.body.moduleId}` });
      }

      const rows = await TenantModuleModel.listForTenant(tenantContext.tenantUuid, { module_uuid: module.module_uuid });
      const existing = rows[0];
      if (!existing) {
        return res.status(404).json({ success: false, message: 'এই টেন্যান্টের জন্য মডিউল সক্রিয় ছিল না' });
      }
      if (existing.is_required || module.code === 'INV') {
        return res.status(400).json({
          success: false,
          message: 'কোর মডিউল নিষ্ক্রিয় করা যায় না',
        });
      }

      const enabledIds = await enabledModuleIds(tenantContext.tenantUuid, TenantModuleModel);
      const check = checkDisable(moduleId.toLowerCase(), enabledIds);
      if (!check.ok) {
        return res.status(check.reason === 'required' ? 400 : 409).json({
          success: false,
          message: check.reason === 'required'
            ? 'কোর মডিউল নিষ্ক্রিয় করা যায় না'
            : 'অন্য মডিউল এটি ব্যবহার করছে, আগে সেগুলো বন্ধ করুন',
          dependents: check.dependents,
        });
      }

      const row = await TenantModuleModel.updateForTenant(
        tenantContext.tenantUuid,
        existing.tenant_module_uuid,
        { is_enabled: false, deactivated_at: new Date() },
      );

      return res.json({
        success: true,
        module: MODULE_CODE_TO_ID[module.code] || module.code.toLowerCase(),
        tenant_module: row,
        message: 'মডিউল নিষ্ক্রিয় হয়েছে',
      });
    } catch (error) {
      console.error('[Module] /disable error:', error.message);
      return res.status(500).json({ success: false, message: error.message || 'মডিউল নিষ্ক্রিয় করতে ব্যর্থ' });
    }
  },
);

// Public: get one module by UUID (no auth required) — AFTER fixed paths so
// /list, /enabled, /enable, /disable are not shadowed by this param route.
router.get(
  '/:moduleUuid',
  InputValidation.validate({
    params: { moduleUuid: { type: 'uuid', required: true } },
  }),
  (req, res) => moduleController.getModule(req, res),
);

// From here on: auth required for write operations
router.use(AuthMiddleware.requireAuth);

// Write: admin only
router.post(
  '/',
  AuthMiddleware.requireRoles(ADMIN_ROLES),
  (req, res) => moduleController.createModule(req, res),
);

router.put(
  '/:moduleUuid',
  AuthMiddleware.requireRoles(ADMIN_ROLES),
  InputValidation.validate({
    params: { moduleUuid: { type: 'uuid', required: true } },
  }),
  (req, res) => moduleController.updateModule(req, res),
);

router.delete(
  '/:moduleUuid',
  AuthMiddleware.requireRoles(ADMIN_ROLES),
  InputValidation.validate({
    params: { moduleUuid: { type: 'uuid', required: true } },
  }),
  (req, res) => moduleController.deleteModule(req, res),
);

module.exports = router;
