const ReportModel = require('../models/ReportModel');
const TenantContext = require('../utils/tenantContext');
const { resolveDateRange } = require('../reports/reportRules');

/**
 * Report Controller - /reports endpoints
 * Consumed by business-mobile GET /reports/dashboard and ERP analytics/analysis screens.
 */
class ReportController {
  /** GET /api/v1/reports/dashboard */
  async dashboard(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await ReportModel.getDashboard(scope, {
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

  /** GET /api/v1/reports/dashboard-charts?days=7 */
  async dashboardCharts(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const days = req.query.days ? Number(req.query.days) : 7;
      const data = await ReportModel.getDashboardCharts(scope, { days });
      return res.json({ success: true, data });
    } catch (error) {
      return TenantContext.sendError(res, error, 'ড্যাশবোর্ড চার্ট লোড করতে ব্যর্থ');
    }
  }

  /** GET /api/v1/reports/profit-loss?start_date=&end_date= */
  async profitAndLoss(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const { startDate, endDate } = resolveDateRange({
        startDate: req.query.start_date,
        endDate: req.query.end_date,
      });
      const data = await ReportModel.getProfitAndLoss(scope, { startDate, endDate });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'P&L রিপোর্ট লোড করতে ব্যর্থ'); }
  }

  /** GET /api/v1/reports/balance-sheet?as_of_date= */
  async balanceSheet(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await ReportModel.getBalanceSheet(scope, { asOfDate: req.query.as_of_date });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'ব্যালেন্স শিট লোড করতে ব্যর্থ'); }
  }

  /** GET /api/v1/reports/sales?start_date=&end_date=&group_by=day|week|month */
  async salesReport(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const { startDate, endDate } = resolveDateRange({
        startDate: req.query.start_date,
        endDate: req.query.end_date,
      });
      const data = await ReportModel.getSalesReport(scope, {
        startDate,
        endDate,
        groupBy: req.query.group_by || 'day',
        limit: req.query.limit ? Number(req.query.limit) : 50,
      });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'বিক্রয় রিপোর্ট লোড করতে ব্যর্থ'); }
  }

  /** GET /api/v1/reports/inventory-valuation */
  async inventoryValuation(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await ReportModel.getInventoryValuation(scope);
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'ইনভেন্টরি মূল্যায়ন লোড করতে ব্যর্থ'); }
  }

  /** GET /api/v1/reports/analysis?start_date=&end_date= */
  async businessAnalysis(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const { startDate, endDate } = resolveDateRange({
        startDate: req.query.start_date,
        endDate: req.query.end_date,
      });
      const data = await ReportModel.getBusinessAnalysis(scope, { startDate, endDate });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'ব্যবসায়িক বিশ্লেষণ লোড করতে ব্যর্থ'); }
  }

  /** GET /api/v1/reports/profitability?start_date=&end_date= */
  async profitability(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const { startDate, endDate } = resolveDateRange({
        startDate: req.query.start_date,
        endDate: req.query.end_date,
      });
      const data = await ReportModel.getProfitabilityReport(scope, { startDate, endDate });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'লাভজনকতা রিপোর্ট লোড করতে ব্যর্থ'); }
  }

  /** GET /api/v1/reports/branches?start_date=&end_date= */
  async branchComparison(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const { startDate, endDate } = resolveDateRange({
        startDate: req.query.start_date,
        endDate: req.query.end_date,
      });
      const data = await ReportModel.getBranchComparison(scope, { startDate, endDate });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'শাখাভিত্তিক রিপোর্ট লোড করতে ব্যর্থ'); }
  }

  /** GET /api/v1/reports/search?q= */
  async globalSearch(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await ReportModel.globalSearch(scope, req.query.q || '');
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'অনুসন্ধান করতে ব্যর্থ'); }
  }
}

module.exports = new ReportController();
