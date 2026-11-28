const HRModel = require('../models/HRModel');
const TenantContext = require('../utils/tenantContext');

/**
 * Payroll is run for the whole tenant (one run a month for every business), so staff tied to one business
 * may neither see it nor run it.
 */
async function payrollTenant(req, options) {
  const { tenantUuid } = await TenantContext.resolve(req, options);
  if (req.member?.business_uuid) {
    throw Object.assign(new Error('বেতন সব ব্যবসার জন্য একসাথে হিসাব হয়; এক ব্যবসার স্টাফ এটি দেখতে বা চালাতে পারেন না'), { statusCode: 403 });
  }
  return tenantUuid;
}

class HRController {

  // ─── Departments ─────────────────────────────────────────────────────────────

  async listDepartments(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const data = await HRModel.listDepartments(tenantUuid);
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'বিভাগ তালিকা লোড করতে ব্যর্থ'); }
  }

  async createDepartment(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const data = await HRModel.createDepartment(tenantUuid, req.body, req.user?.id);
      return res.status(201).json({ success: true, data, message: 'বিভাগ তৈরি হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'বিভাগ তৈরি করতে ব্যর্থ'); }
  }

  async updateDepartment(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const data = await HRModel.updateDepartment(tenantUuid, req.params.departmentUuid, req.body);
      return res.json({ success: true, data, message: 'বিভাগ আপডেট হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'বিভাগ আপডেট করতে ব্যর্থ'); }
  }

  // ─── Employees ───────────────────────────────────────────────────────────────

  async listEmployees(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const employees = await HRModel.listEmployees(scope, {
        search: req.query.search,
        departmentUuid: req.query.department_uuid,
        status: req.query.status,
        limit: Number(req.query.limit) || 50,
        offset: Number(req.query.offset) || 0,
      });
      return res.json({ success: true, data: employees });
    } catch (e) { return TenantContext.sendError(res, e, 'কর্মচারী তালিকা লোড করতে ব্যর্থ'); }
  }

  async getEmployee(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await HRModel.getEmployee(scope, req.params.employeeUuid);
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'কর্মচারী লোড করতে ব্যর্থ'); }
  }

  async createEmployee(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await HRModel.createEmployee(scope, req.body, req.user?.id);
      return res.status(201).json({ success: true, data, message: 'কর্মচারী যোগ করা হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'কর্মচারী তৈরি করতে ব্যর্থ'); }
  }

  async updateEmployee(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const data = await HRModel.updateEmployee(scope, req.params.employeeUuid, req.body);
      return res.json({ success: true, data, message: 'কর্মচারী আপডেট হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'কর্মচারী আপডেট করতে ব্যর্থ'); }
  }

  async deleteEmployee(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      await HRModel.deleteEmployee(scope, req.params.employeeUuid);
      return res.json({ success: true, message: 'কর্মচারী নিষ্ক্রিয় করা হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'কর্মচারী নিষ্ক্রিয় করতে ব্যর্থ'); }
  }

  // ─── Attendance ──────────────────────────────────────────────────────────────

  async listAttendance(req, res) {
    try {
      const { tenantUuid, businessUuid } = await TenantContext.resolveScope(req, { requireWrite: false });
      const data = await HRModel.listAttendance(tenantUuid, {
        businessUuid,
        employeeUuid: req.query.employee_uuid,
        startDate: req.query.start_date,
        endDate: req.query.end_date,
        limit: Number(req.query.limit) || 100,
        offset: Number(req.query.offset) || 0,
      });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'উপস্থিতি লোড করতে ব্যর্থ'); }
  }

  async markAttendance(req, res) {
    try {
      const { tenantUuid, businessUuid } = await TenantContext.resolveScope(req);
      const employeeUuid = req.params.employeeUuid || req.body.employee_uuid;
      const data = await HRModel.upsertAttendance(tenantUuid, employeeUuid, {
        businessUuid,
        attendanceDate: req.body.attendance_date,
        checkInTime: req.body.check_in_time,
        checkOutTime: req.body.check_out_time,
        status: req.body.status,
        notes: req.body.notes,
      });
      return res.status(201).json({ success: true, data, message: 'উপস্থিতি রেকর্ড হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'উপস্থিতি সংরক্ষণ করতে ব্যর্থ'); }
  }

  // ─── Leave Requests ──────────────────────────────────────────────────────────

  async listLeaveRequests(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const data = await HRModel.listLeaveRequests(tenantUuid, {
        employeeUuid: req.query.employee_uuid,
        status: req.query.status,
        limit: Number(req.query.limit) || 50,
        offset: Number(req.query.offset) || 0,
      });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'ছুটির আবেদন লোড করতে ব্যর্থ'); }
  }

  async createLeaveRequest(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const data = await HRModel.createLeaveRequest(tenantUuid, req.body, req.user?.id);
      return res.status(201).json({ success: true, data, message: 'ছুটির আবেদন জমা হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'ছুটির আবেদন জমা করতে ব্যর্থ'); }
  }

  async approveLeaveRequest(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const data = await HRModel.approveLeaveRequest(tenantUuid, req.params.leaveUuid, {
        action: req.body.action,
        approvedByUuid: req.user?.id,
      });
      const msg = req.body.action === 'reject' ? 'ছুটির আবেদন প্রত্যাখ্যান হয়েছে' : 'ছুটির আবেদন অনুমোদন হয়েছে';
      return res.json({ success: true, data, message: msg });
    } catch (e) { return TenantContext.sendError(res, e, 'ছুটির আবেদন প্রক্রিয়া করতে ব্যর্থ'); }
  }

  // ─── Payroll ─────────────────────────────────────────────────────────────────

  async listPayrollRuns(req, res) {
    try {
      const tenantUuid = await payrollTenant(req, { requireWrite: false });
      const data = await HRModel.listPayrollRuns(tenantUuid, {
        year: req.query.year,
        month: req.query.month,
        limit: Number(req.query.limit) || 24,
      });
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'পে-রোল তালিকা লোড করতে ব্যর্থ'); }
  }

  async getPayrollRun(req, res) {
    try {
      const tenantUuid = await payrollTenant(req, { requireWrite: false });
      const data = await HRModel.getPayrollRun(tenantUuid, req.params.runUuid);
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'পে-রোল রান লোড করতে ব্যর্থ'); }
  }

  async processPayroll(req, res) {
    try {
      const tenantUuid = await payrollTenant(req);
      const data = await HRModel.processPayroll(tenantUuid, {
        year: req.body.year,
        month: req.body.month,
      }, req.user?.id);
      return res.status(201).json({ success: true, data, message: `${req.body.month}/${req.body.year} মাসের পে-রোল প্রক্রিয়া হয়েছে` });
    } catch (e) { return TenantContext.sendError(res, e, 'পে-রোল প্রক্রিয়া করতে ব্যর্থ'); }
  }

  async getPayslip(req, res) {
    try {
      const tenantUuid = await payrollTenant(req, { requireWrite: false });
      const data = await HRModel.getPayslip(tenantUuid, req.params.runUuid, req.params.employeeUuid);
      return res.json({ success: true, data });
    } catch (e) { return TenantContext.sendError(res, e, 'পে-স্লিপ লোড করতে ব্যর্থ'); }
  }
}

module.exports = new HRController();
