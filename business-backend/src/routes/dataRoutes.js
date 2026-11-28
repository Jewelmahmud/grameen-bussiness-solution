const express = require('express');
const multer = require('multer');
const AuthMiddleware = require('../middleware/authMiddleware');
const TenantContext = require('../utils/tenantContext');
const InputValidation = require('../middleware/inputValidation');
const { requireFeature, loadEntitlements } = require('../middleware/entitlements');
const { requirePermission } = require('../middleware/permissions');
const { limitOf } = require('../plans/entitlements');
const { dataTransferLimiter } = require('../middleware/rateLimit');
const { parseCsv } = require('../data/csvParser');
const DataService = require('../data/dataService');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
});

router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);
router.use(dataTransferLimiter);

function extractRows(req) {
  if (req.file && req.file.buffer) {
    const { rows } = parseCsv(req.file.buffer.toString('utf8'));
    return rows;
  }
  if (typeof req.body?.csvText === 'string' && req.body.csvText.trim()) {
    const { rows } = parseCsv(req.body.csvText);
    return rows;
  }
  if (Array.isArray(req.body?.rows)) {
    return req.body.rows;
  }
  const err = new Error('CSV ফাইল বা তথ্য প্রদান করুন');
  err.statusCode = 400;
  throw err;
}

function isDryRun(req) {
  const val = req.body?.dryRun ?? req.query?.dryRun;
  return val === true || val === 'true' || val === '1';
}

// POST /api/v1/data/import/products
router.post(
  '/import/products',
  upload.single('file'),
  requirePermission('catalog'),
  async (req, res) => {
    try {
      const scope = await TenantContext.resolveScope(req);
      const rows = extractRows(req);
      const entitlements = await loadEntitlements(req);
      const maxProductsAllowed = limitOf(entitlements, 'products');
      const result = await DataService.importProducts(scope, rows, {
        dryRun: isDryRun(req),
        userId: req.user?.id || null,
        maxProductsAllowed,
      });
      return res.json({ success: true, data: result });
    } catch (error) {
      if (error.code === 'PLAN_LIMIT_REACHED') {
        return res.status(403).json({
          success: false,
          code: 'PLAN_LIMIT_REACHED',
          message: error.message,
        });
      }
      return TenantContext.sendError(res, error, 'পণ্য ইমপোর্ট ব্যর্থ হয়েছে');
    }
  },
);

// POST /api/v1/data/import/customers
router.post(
  '/import/customers',
  upload.single('file'),
  requireFeature('customers'),
  requirePermission('customers'),
  async (req, res) => {
    try {
      const scope = await TenantContext.resolveScope(req);
      const rows = extractRows(req);
      const result = await DataService.importCustomers(scope, rows, {
        dryRun: isDryRun(req),
      });
      return res.json({ success: true, data: result });
    } catch (error) {
      return TenantContext.sendError(res, error, 'গ্রাহক ইমপোর্ট ব্যর্থ হয়েছে');
    }
  },
);

// POST /api/v1/data/import/opening-stock
router.post(
  '/import/opening-stock',
  upload.single('file'),
  requireFeature('inventory'),
  requirePermission('inventory'),
  async (req, res) => {
    try {
      const scope = await TenantContext.resolveScope(req);
      const rows = extractRows(req);
      const result = await DataService.importOpeningStock(scope, rows, {
        dryRun: isDryRun(req),
        userId: req.user?.id || null,
      });
      return res.json({ success: true, data: result });
    } catch (error) {
      return TenantContext.sendError(res, error, 'প্রারম্ভিক স্টক ইমপোর্ট ব্যর্থ হয়েছে');
    }
  },
);

// GET /api/v1/data/export?format=json|csv&entity=products|customers|stock|suppliers|orders|expenses
router.get(
  '/export',
  async (req, res) => {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      if (req.member) {
        return res.status(403).json({
          success: false,
          code: 'OWNER_ONLY',
          message: 'শুধুমাত্র ব্যবসার মালিক সম্পূর্ণ ব্যাকআপ বা এক্সপোর্ট নিতে পারবেন',
        });
      }

      const format = String(req.query.format || 'json').toLowerCase();
      if (format === 'csv') {
        const entity = String(req.query.entity || 'products').toLowerCase();
        if (!DataService.EXPORT_ENTITIES.includes(entity)) {
          return res.status(400).json({ success: false, message: 'অবৈধ এক্সপোর্ট ধরন' });
        }
        const csv = await DataService.exportEntityCsv(scope, entity);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${entity}-export.csv"`);
        return res.status(200).send(csv);
      }

      if (format !== 'json') {
        return res.status(400).json({ success: false, message: 'সঠিক ফরম্যাট (json বা csv) নির্বাচন করুন' });
      }

      const snapshot = await DataService.exportBusinessData(scope);
      res.setHeader('Content-Disposition', 'attachment; filename="business-backup.json"');
      return res.json({ success: true, data: snapshot });
    } catch (error) {
      return TenantContext.sendError(res, error, 'ডাটা এক্সপোর্ট করতে ব্যর্থ হয়েছে');
    }
  },
);

module.exports = router;
