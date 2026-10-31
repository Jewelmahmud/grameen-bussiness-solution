const HalkhataModel = require('../models/HalkhataModel');
const TenantContext = require('../utils/tenantContext');

/**
 * Halkhata Controller - /finance/halkhata endpoints
 * Consumed by business-mobile (Halkhata screen).
 */
class HalkhataController {
  /** GET /api/v1/finance/halkhata — customers with outstanding dues */
  async listHalkhata(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const customers = await HalkhataModel.listCustomersWithDue(tenantUuid, {
        minDue: Number(req.query.min_due) || 0.01,
        limit: Math.min(Number(req.query.limit) || 200, 500),
      });

      const totalDue = customers.reduce((sum, customer) => sum + customer.due, 0);

      return res.json({
        success: true,
        data: customers.map((customer) => ({
          id: customer.id,
          customer_uuid: customer.id,
          name: customer.name || 'নাম নেই',
          phone: customer.phone || '',
          customer_code: customer.customer_code,
          due: customer.due,
          last_payment: customer.last_payment_at || null,
        })),
        summary: {
          total_due: totalDue,
          customer_count: customers.length,
        },
      });
    } catch (error) {
      return TenantContext.sendError(res, error, 'হালখাতা ডেটা লোড করতে ব্যর্থ');
    }
  }

  /** POST /api/v1/finance/halkhata/payment — collect a due payment */
  async collectPayment(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const customerUuid = req.body?.customer_uuid || req.body?.customerUuid || req.body?.user_uuid;
      const amount = Number(req.body?.amount ?? NaN);

      if (!customerUuid) {
        return res.status(400).json({ success: false, message: 'customer_uuid প্রয়োজন' });
      }
      if (!Number.isFinite(amount)) {
        return res.status(400).json({ success: false, message: 'amount প্রয়োজন' });
      }

      const payment = await HalkhataModel.recordPayment({
        tenantUuid,
        customerUuid,
        amount,
        userId: req.user?.id || null,
        notes: req.body?.notes || req.body?.note || null,
      });

      return res.status(201).json({
        success: true,
        data: payment,
        message: '৳ টাকা সফলভাবে আদায় হয়েছে',
      });
    } catch (error) {
      return TenantContext.sendError(res, error, 'পেমেন্ট সংরক্ষণ করতে ব্যর্থ');
    }
  }
}

module.exports = new HalkhataController();
