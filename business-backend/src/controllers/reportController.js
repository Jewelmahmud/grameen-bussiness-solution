const ReportModel = require('../models/ReportModel');
const TenantContext = require('../utils/tenantContext');

/**
 * Report Controller - /reports endpoints
 * Consumed by business-mobile GET /reports/dashboard.
 */
class ReportController {
  /** GET /api/v1/reports/dashboard */
  async dashboard(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const data = await ReportModel.getDashboard(tenantUuid, {
        recentLimit: Number(req.query.recent_limit) || 5,
      });

      return res.json({
        success: true,
        data: {
          ...data,
          // camelCase aliases for client convenience
          todaySales: data.today_sales,
          todayTransactions: data.today_transactions,
          halkhataDue: data.halkhata_due,
          stockItems: data.stock_items,
          lowStockItems: data.low_stock_items,
          recentSales: data.recent_sales,
        },
      });
    } catch (error) {
      return TenantContext.sendError(res, error, 'ড্যাশবোর্ড ডেটা লোড করতে ব্যর্থ');
    }
  }
}

  /** GET /api/v1/reports/profit-loss?start_date=&end_date= */
  async profitAndLoss(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const startDate = req.query.start_date || new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);
      const endDate = req.query.end_date || new Date().toISOString().slice(0, 10);
      const data = await ReportModel.getProfitAndLoss(tenantUuid, { startDate, endDate });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'P&L রিপোর্ট লোড করতে ব্যর্থ'); }
  }

  /** GET /api/v1/reports/balance-sheet?as_of_date= */
  async balanceSheet(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const data = await ReportModel.getBalanceSheet(tenantUuid, { asOfDate: req.query.as_of_date });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'ব্যালেন্স শিট লোড করতে ব্যর্থ'); }
  }

  /** GET /api/v1/reports/sales?start_date=&end_date=&group_by=day|week|month */
  async salesReport(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const startDate = req.query.start_date || new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);
      const endDate = req.query.end_date || new Date().toISOString().slice(0, 10);
      const data = await ReportModel.getSalesReport(tenantUuid, { startDate, endDate, groupBy: req.query.group_by || 'day' });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'বিক্রয় রিপোর্ট লোড করতে ব্যর্থ'); }
  }

  /** GET /api/v1/reports/inventory-valuation */
  async inventoryValuation(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const data = await ReportModel.getInventoryValuation(tenantUuid);
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'ইনভেন্টরি মূল্যায়ন লোড করতে ব্যর্থ'); }
  }
}

module.exports = new ReportController();
