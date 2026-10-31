const express = require('express');
const router = express.Router();
const hrController = require('../controllers/hrController');
const AuthMiddleware = require('../middleware/authMiddleware');
const InputValidation = require('../middleware/inputValidation');

/**
 * HR Routes
 * Base path: /api/v1/hr
 *
 * Departments:
 *   GET  /departments
 *   POST /departments
 *   PUT  /departments/:departmentUuid
 *
 * Employees:
 *   GET    /employees
 *   POST   /employees
 *   GET    /employees/:employeeUuid
 *   PUT    /employees/:employeeUuid
 *   DELETE /employees/:employeeUuid
 *
 * Attendance:
 *   GET  /attendance
 *   POST /attendance
 *
 * Leave Requests:
 *   GET   /leave-requests
 *   POST  /leave-requests
 *   PATCH /leave-requests/:leaveUuid/action
 *
 * Payroll:
 *   GET  /payroll
 *   POST /payroll/process
 *   GET  /payroll/:runUuid
 *   GET  /payroll/:runUuid/payslips/:employeeUuid
 */

router.use(InputValidation.sanitize());
router.use(AuthMiddleware.requireAuth);

// ── Departments ───────────────────────────────────────────────────────────────

router.get('/departments', (req, res) => hrController.listDepartments(req, res));

router.post(
  '/departments',
  InputValidation.validate({ body: { name: { type: 'string', required: true, maxLength: 255 } } }),
  (req, res) => hrController.createDepartment(req, res),
);

router.put('/departments/:departmentUuid', (req, res) => hrController.updateDepartment(req, res));

// ── Employees ─────────────────────────────────────────────────────────────────

router.get(
  '/employees',
  InputValidation.validate({
    query: {
      search:          { type: 'string',  required: false, maxLength: 100 },
      department_uuid: { type: 'uuid',    required: false },
      status:          { type: 'string',  required: false },
      limit:           { type: 'integer', required: false },
      offset:          { type: 'integer', required: false },
    },
  }),
  (req, res) => hrController.listEmployees(req, res),
);

router.post(
  '/employees',
  InputValidation.validate({
    body: {
      name:            { type: 'string',  required: true,  maxLength: 255 },
      phone:           { type: 'string',  required: false, maxLength: 20 },
      email:           { type: 'string',  required: false, maxLength: 255 },
      designation:     { type: 'string',  required: false, maxLength: 255 },
      department_uuid: { type: 'uuid',    required: false },
      join_date:       { type: 'string',  required: false },
      base_salary:     { type: 'decimal', required: false },
    },
  }),
  (req, res) => hrController.createEmployee(req, res),
);

router.get('/employees/:employeeUuid', (req, res) => hrController.getEmployee(req, res));
router.put('/employees/:employeeUuid', (req, res) => hrController.updateEmployee(req, res));
router.delete('/employees/:employeeUuid', (req, res) => hrController.deleteEmployee(req, res));

// ── Attendance ────────────────────────────────────────────────────────────────

router.get(
  '/attendance',
  InputValidation.validate({
    query: {
      employee_uuid: { type: 'uuid',    required: false },
      start_date:    { type: 'string',  required: false },
      end_date:      { type: 'string',  required: false },
      limit:         { type: 'integer', required: false },
      offset:        { type: 'integer', required: false },
    },
  }),
  (req, res) => hrController.listAttendance(req, res),
);

router.post(
  '/attendance',
  InputValidation.validate({
    body: {
      employee_uuid:   { type: 'uuid',   required: true },
      attendance_date: { type: 'string', required: false },
      check_in_time:   { type: 'string', required: false },
      check_out_time:  { type: 'string', required: false },
      status:          { type: 'string', required: false },
    },
  }),
  (req, res) => hrController.markAttendance(req, res),
);

// ── Leave Requests ────────────────────────────────────────────────────────────

router.get(
  '/leave-requests',
  InputValidation.validate({
    query: {
      employee_uuid: { type: 'uuid',    required: false },
      status:        { type: 'string',  required: false },
      limit:         { type: 'integer', required: false },
      offset:        { type: 'integer', required: false },
    },
  }),
  (req, res) => hrController.listLeaveRequests(req, res),
);

router.post(
  '/leave-requests',
  InputValidation.validate({
    body: {
      employee_uuid: { type: 'uuid',   required: true },
      leave_type:    { type: 'string', required: false, maxLength: 50 },
      start_date:    { type: 'string', required: true },
      end_date:      { type: 'string', required: true },
      reason:        { type: 'string', required: false, maxLength: 1000 },
    },
  }),
  (req, res) => hrController.createLeaveRequest(req, res),
);

router.patch(
  '/leave-requests/:leaveUuid/action',
  InputValidation.validate({
    body: {
      action: { type: 'string', required: true,
        custom: v => ['approve','reject'].includes(v) ? true : 'action must be approve or reject' },
    },
  }),
  (req, res) => hrController.approveLeaveRequest(req, res),
);

// ── Payroll ───────────────────────────────────────────────────────────────────

router.get(
  '/payroll',
  InputValidation.validate({
    query: {
      year:  { type: 'integer', required: false },
      month: { type: 'integer', required: false },
      limit: { type: 'integer', required: false },
    },
  }),
  (req, res) => hrController.listPayrollRuns(req, res),
);

router.post(
  '/payroll/process',
  InputValidation.validate({
    body: {
      year:  { type: 'integer', required: true, custom: v => (Number(v) > 2000 ? true : 'বৈধ বছর প্রয়োজন') },
      month: { type: 'integer', required: true, custom: v => (Number(v) >= 1 && Number(v) <= 12 ? true : 'মাস ১-১২ এর মধ্যে হতে হবে') },
    },
  }),
  (req, res) => hrController.processPayroll(req, res),
);

router.get('/payroll/:runUuid', (req, res) => hrController.getPayrollRun(req, res));

router.get(
  '/payroll/:runUuid/payslips/:employeeUuid',
  (req, res) => hrController.getPayslip(req, res),
);

module.exports = router;
