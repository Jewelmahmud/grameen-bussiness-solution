const CustomerDuesModel = require('../models/CustomerDuesModel');
const TenantContext = require('../utils/tenantContext');

/**
 * Halkhata Controller - /finance/halkhata endpoints (customer dues, plan feature `khata`).
 * Consumed by the ERP halkhata page and business-mobile (Halkhata screen).
 */
class HalkhataController {
  /** GET /api/v1/finance/halkhata?search=&min_due=&view=advance — customers with what they owe (or paid ahead) */
  async listHalkhata(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const minDue = req.query.min_due !== undefined && req.query.min_due !== '' ? Number(req.query.min_due) : 0.01;
      const advance = req.query.view === 'advance';
      const customers = await CustomerDuesModel.list(scope, {
        advance,
        search: req.query.search,
        minDue: Number.isFinite(minDue) ? minDue : 0.01,
        limit: Math.min(Number(req.query.limit) || 200, 500),
      });
      const totalDue = Math.round(customers.reduce((sum, c) => sum + c.due, 0) * 100) / 100;

      return res.json({
        success: true,
        data: customers.map((c) => ({
          id: c.customer_uuid,
          customer_uuid: c.customer_uuid,
          name: c.name || 'নাম নেই',
          phone: c.phone || '',
          customer_code: c.customer_code,
          due: c.due,
          ...(advance ? { advance: Math.max(0, -c.due) } : {}),
          credit_limit: c.credit_limit,
          last_payment: c.last_payment,
        })),
        summary: advance
          ? { total_due: 0, total_advance: Math.abs(totalDue), customer_count: customers.length }
          : { total_due: totalDue, customer_count: customers.length },
      });
    } catch (error) {
      return TenantContext.sendError(res, error, 'হালখাতা ডেটা লোড করতে ব্যর্থ');
    }
  }

  /** POST /api/v1/finance/halkhata/payment — collect (part of) a customer's due */
  async collectPayment(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const payment = await CustomerDuesModel.collect(scope, req.body || {}, req.user?.id || null);
      return res.status(201).json({ success: true, data: payment, message: 'বাকি আদায় হয়েছে' });
    } catch (error) {
      return TenantContext.sendError(res, error, 'বাকি আদায় সংরক্ষণ করতে ব্যর্থ');
    }
  }

  /** POST /api/v1/finance/halkhata/writeoff — write off (part of) an uncollectable customer due */
  async writeOffDue(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const result = await CustomerDuesModel.writeOff(scope, req.body || {}, req.user?.id || null);
      return res.status(201).json({ success: true, data: result, message: 'বাকি মওকুফ করা হয়েছে' });
    } catch (error) {
      return TenantContext.sendError(res, error, 'বাকি মওকুফ করতে ব্যর্থ');
    }
  }

  /** GET /api/v1/finance/halkhata/customers/:customerUuid/statement?start_date&end_date */
  async statement(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await CustomerDuesModel.statement(scope, req.params.customerUuid, {
        start: req.query.start_date, end: req.query.end_date,
      });
      return res.json({ success: true, data });
    } catch (error) {
      return TenantContext.sendError(res, error, 'গ্রাহকের বাকির হিসাব লোড করতে ব্যর্থ');
    }
  }

  /** GET /api/v1/finance/halkhata/ageing?as_of_date=YYYY-MM-DD */
  async ageing(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await CustomerDuesModel.ageingReport(scope, {
        asOfDate: req.query.as_of_date,
      });
      return res.json({ success: true, data });
    } catch (error) {
      return TenantContext.sendError(res, error, 'বকেয়া বিশ্লেষণ লোড করতে ব্যর্থ');
    }
  }
}

module.exports = new HalkhataController();
