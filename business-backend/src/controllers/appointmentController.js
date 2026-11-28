const TenantContext = require('../utils/tenantContext');
const AppointmentModel = require('../models/AppointmentModel');

class AppointmentController {
  async listBookings(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      return res.json({ success: true, data: await AppointmentModel.listBookings(scope, { bookingDate: req.query.booking_date, status: req.query.status }) });
    } catch (e) { return TenantContext.sendError(res, e, 'বুকিং তালিকা লোড ব্যর্থ'); }
  }

  async createBooking(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      return res.status(201).json({ success: true, data: await AppointmentModel.createBooking(scope, req.body || {}, req.user?.id) });
    } catch (e) { return TenantContext.sendError(res, e, 'বুকিং তৈরি ব্যর্থ'); }
  }

  async updateStatus(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      return res.json({ success: true, data: await AppointmentModel.updateStatus(scope, req.params.bookingUuid, req.body || {}) });
    } catch (e) { return TenantContext.sendError(res, e, 'স্ট্যাটাস আপডেট ব্যর্থ'); }
  }
}

module.exports = new AppointmentController();
