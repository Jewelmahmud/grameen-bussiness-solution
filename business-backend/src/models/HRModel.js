const pool = require('../config/database');
const SecurityUtils = require('../utils/security');
const { assertScope } = require('../utils/businessScope');
const { workingDaysOf, offDayReason, earnedSalary } = require('../hr/workingDays');
const { todayInDhaka } = require('../warranty/warrantyRules');

const SafeQuery = {
  async execute(text, params) {
    const result = await pool.query(text, params);
    return result;
  },
  async transaction(fn) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try { await client.query('ROLLBACK'); } catch (_) { /* the first error is the one to report */ }
      throw err;
    } finally {
      client.release();
    }
  },
};

function notFound(msg) {
  const err = new Error(msg); err.statusCode = 404; return err;
}
function badRequest(msg) {
  const err = new Error(msg); err.statusCode = 400; return err;
}

const ATTENDANCE_STATUSES = ['present', 'late', 'half_day', 'absent', 'leave', 'holiday', 'weekend'];

/** A real calendar date written YYYY-MM-DD. */
function assertDate(value) {
  const date = new Date(`${value}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value)) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw badRequest('তারিখ সঠিক নয় (YYYY-MM-DD)');
  }
}

class HRModel {

  // ─── Departments ────────────────────────────────────────────────────────────

  static async listDepartments(tenantUuid) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) throw badRequest('Invalid tenant UUID');
    const res = await SafeQuery.execute(
      `SELECT department_uuid, name, created_at
         FROM hr.departments
        WHERE tenant_uuid = $1 AND is_active = true
        ORDER BY name`,
      [tenantUuid],
    );
    return res.rows;
  }

  static async createDepartment(tenantUuid, { name }, createdByUuid = null) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) throw badRequest('Invalid tenant UUID');
    const cleanName = SecurityUtils.sanitizeString(name, 255);
    if (!cleanName) throw badRequest('বিভাগের নাম (name) প্রয়োজন');
    const res = await SafeQuery.execute(
      `INSERT INTO hr.departments (tenant_uuid, name, created_by_uuid)
       VALUES ($1, $2, $3) RETURNING *`,
      [tenantUuid, cleanName, createdByUuid],
    );
    return res.rows[0];
  }

  static async updateDepartment(tenantUuid, departmentUuid, data) {
    if (!SecurityUtils.isValidUUID(tenantUuid) || !SecurityUtils.isValidUUID(departmentUuid)) throw badRequest('Invalid UUID');
    const fields = [];
    const params = [tenantUuid, departmentUuid];
    if (data.name !== undefined) { params.push(SecurityUtils.sanitizeString(data.name, 255)); fields.push(`name = $${params.length}`); }
    if (data.is_active !== undefined) { params.push(data.is_active === true || data.is_active === 'true'); fields.push(`is_active = $${params.length}`); }
    if (!fields.length) throw badRequest('আপডেট করার কিছু নেই');
    params.push(`WHERE tenant_uuid = $1 AND department_uuid = $2 RETURNING *`);
    const res = await SafeQuery.execute(
      `UPDATE hr.departments SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP ${params.pop()}`,
      params,
    );
    if (!res.rows[0]) throw notFound('বিভাগ পাওয়া যায়নি');
    return res.rows[0];
  }

  // ─── Employees ──────────────────────────────────────────────────────────────

  // Employees belong to one business of the tenant (Phase 1); departments stay per tenant.
  static async listEmployees(scope, { search, departmentUuid, status, limit = 50, offset = 0 } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(tenantUuid)) throw badRequest('Invalid tenant UUID');
    const conditions = ['e.tenant_uuid = $1', 'e.business_uuid = $2'];
    const params = [tenantUuid, businessUuid];

    if (search) { params.push(`%${SecurityUtils.sanitizeString(search, 100)}%`); conditions.push(`(e.name ILIKE $${params.length} OR e.phone ILIKE $${params.length} OR e.employee_code ILIKE $${params.length})`); }
    if (departmentUuid && SecurityUtils.isValidUUID(departmentUuid)) { params.push(departmentUuid); conditions.push(`e.department_uuid = $${params.length}`); }
    if (status) { params.push(status); conditions.push(`e.status = $${params.length}`); }

    params.push(Number(limit) || 50, Number(offset) || 0);
    const res = await SafeQuery.execute(
      `SELECT e.employee_uuid, e.employee_code, e.name, e.phone, e.email,
              e.designation, e.department_uuid, d.name AS department_name,
              e.join_date, e.base_salary::numeric, e.status, e.created_at
         FROM hr.employees e
         LEFT JOIN hr.departments d ON d.department_uuid = e.department_uuid
        WHERE ${conditions.join(' AND ')}
        ORDER BY e.name
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return res.rows;
  }

  static async getEmployee(scope, employeeUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(tenantUuid) || !SecurityUtils.isValidUUID(employeeUuid)) throw badRequest('Invalid UUID');
    const res = await SafeQuery.execute(
      `SELECT e.*, d.name AS department_name
         FROM hr.employees e
         LEFT JOIN hr.departments d ON d.department_uuid = e.department_uuid
        WHERE e.tenant_uuid = $1 AND e.business_uuid = $3 AND e.employee_uuid = $2`,
      [tenantUuid, employeeUuid, businessUuid],
    );
    if (!res.rows[0]) throw notFound('কর্মচারী পাওয়া যায়নি');
    return res.rows[0];
  }

  /** EMP-#### counted per business, under a per-business lock so two new employees never share a code. */
  static async _nextEmployeeCode(scope, client = pool) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`hr.employees:${tenantUuid}:${businessUuid}`]);
    const res = await client.query(
      `SELECT COUNT(*)::int AS cnt FROM hr.employees WHERE tenant_uuid = $1 AND business_uuid = $2`,
      [tenantUuid, businessUuid],
    );
    return `EMP-${String((res.rows[0]?.cnt || 0) + 1).padStart(4, '0')}`;
  }

  static async createEmployee(scope, data, createdByUuid = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(tenantUuid)) throw badRequest('Invalid tenant UUID');
    const name = SecurityUtils.sanitizeString(data.name, 255);
    const phone = data.phone ? SecurityUtils.sanitizePhone(data.phone) : null;
    if (!name) throw badRequest('কর্মচারীর নাম (name) প্রয়োজন');
    if (data.department_uuid && !SecurityUtils.isValidUUID(data.department_uuid)) throw badRequest('Invalid department_uuid');

    const baseSalary = Number(data.base_salary) || 0;

    return SafeQuery.transaction(async (client) => {
      const employeeCode = await this._nextEmployeeCode(scope, client);
      const res = await client.query(
        `INSERT INTO hr.employees
           (tenant_uuid, employee_code, name, phone, email, designation,
            department_uuid, join_date, base_salary, status, created_by_uuid, business_uuid)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         RETURNING *`,
        [
          tenantUuid, employeeCode, name, phone,
          data.email ? SecurityUtils.sanitizeEmail(data.email) : null,
          data.designation ? SecurityUtils.sanitizeString(data.designation, 255) : null,
          data.department_uuid || null,
          data.join_date || new Date().toISOString().slice(0, 10),
          baseSalary,
          data.status || 'active',
          createdByUuid,
          businessUuid,
        ],
      );
      return res.rows[0];
    });
  }

  static async updateEmployee(scope, employeeUuid, data) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(tenantUuid) || !SecurityUtils.isValidUUID(employeeUuid)) throw badRequest('Invalid UUID');
    const fields = [];
    const params = [tenantUuid, employeeUuid, businessUuid];
    const add = (col, val) => { params.push(val); fields.push(`${col} = $${params.length}`); };

    if (data.name !== undefined) add('name', SecurityUtils.sanitizeString(data.name, 255));
    if (data.phone !== undefined) add('phone', data.phone ? SecurityUtils.sanitizePhone(data.phone) : null);
    if (data.email !== undefined) add('email', data.email ? SecurityUtils.sanitizeEmail(data.email) : null);
    if (data.designation !== undefined) add('designation', SecurityUtils.sanitizeString(data.designation, 255));
    if (data.department_uuid !== undefined) {
      if (data.department_uuid && !SecurityUtils.isValidUUID(data.department_uuid)) throw badRequest('Invalid department_uuid');
      add('department_uuid', data.department_uuid || null);
    }
    if (data.base_salary !== undefined) add('base_salary', Number(data.base_salary) || 0);
    if (data.status !== undefined) add('status', data.status);
    if (!fields.length) throw badRequest('আপডেট করার কিছু নেই');

    const res = await SafeQuery.execute(
      `UPDATE hr.employees SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP
        WHERE tenant_uuid = $1 AND employee_uuid = $2 AND business_uuid = $3 RETURNING *`,
      params,
    );
    if (!res.rows[0]) throw notFound('কর্মচারী পাওয়া যায়নি');
    return res.rows[0];
  }

  static async deleteEmployee(scope, employeeUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(tenantUuid) || !SecurityUtils.isValidUUID(employeeUuid)) throw badRequest('Invalid UUID');
    const res = await SafeQuery.execute(
      `UPDATE hr.employees SET status = 'terminated', updated_at = CURRENT_TIMESTAMP
        WHERE tenant_uuid = $1 AND employee_uuid = $2 AND business_uuid = $3 RETURNING employee_uuid`,
      [tenantUuid, employeeUuid, businessUuid],
    );
    if (!res.rows[0]) throw notFound('কর্মচারী পাওয়া যায়নি');
  }

  // ─── Attendance ─────────────────────────────────────────────────────────────

  static async listAttendance(tenantUuid, { businessUuid, employeeUuid, startDate, endDate, limit = 100, offset = 0 } = {}) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) throw badRequest('Invalid tenant UUID');
    for (const date of [startDate, endDate]) if (date) assertDate(date);
    const conditions = ['a.tenant_uuid = $1'];
    const params = [tenantUuid];

    if (businessUuid) { params.push(businessUuid); conditions.push(`e.business_uuid = $${params.length}`); }
    if (employeeUuid && SecurityUtils.isValidUUID(employeeUuid)) { params.push(employeeUuid); conditions.push(`a.employee_uuid = $${params.length}`); }
    if (startDate) { params.push(startDate); conditions.push(`a.attendance_date >= $${params.length}`); }
    if (endDate) { params.push(endDate); conditions.push(`a.attendance_date <= $${params.length}`); }

    params.push(Number(limit) || 100, Number(offset) || 0);
    const res = await SafeQuery.execute(
      `SELECT a.attendance_uuid, a.employee_uuid, e.name AS employee_name,
              a.attendance_date::text AS attendance_date, a.check_in_time, a.check_out_time, a.status, a.notes
         FROM hr.attendance a
         JOIN hr.employees e ON e.employee_uuid = a.employee_uuid
        WHERE ${conditions.join(' AND ')}
        ORDER BY a.attendance_date DESC, e.name
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return res.rows;
  }

  /** Weekly off days and holidays (between two dates) of the given businesses, by business. */
  static async _calendars(executor, tenantUuid, businessUuids, from, to) {
    const off = await executor.query(
      `SELECT business_uuid, weekly_off_days FROM core.business_settings
       WHERE tenant_uuid = $1 AND business_uuid = ANY($2::uuid[])`,
      [tenantUuid, businessUuids],
    );
    const days = await executor.query(
      `SELECT business_uuid, holiday_date::text AS holiday_date FROM hr.holidays
       WHERE tenant_uuid = $1 AND business_uuid = ANY($2::uuid[]) AND holiday_date BETWEEN $3::date AND $4::date`,
      [tenantUuid, businessUuids, from, to],
    );
    return (businessUuid) => ({
      weeklyOff: off.rows.find((r) => !r.business_uuid || r.business_uuid === businessUuid)?.weekly_off_days || [],
      holidays: days.rows.filter((r) => !r.business_uuid || r.business_uuid === businessUuid).map((r) => r.holiday_date),
    });
  }

  static async upsertAttendance(tenantUuid, employeeUuid, { businessUuid, attendanceDate, checkInTime, checkOutTime, status, notes } = {}) {
    if (!SecurityUtils.isValidUUID(tenantUuid) || !SecurityUtils.isValidUUID(employeeUuid)) throw badRequest('Invalid UUID');
    const date = attendanceDate || todayInDhaka();
    assertDate(date);
    if (status && !ATTENDANCE_STATUSES.includes(status)) throw badRequest('উপস্থিতির অবস্থা সঠিক নয়');
    const employee = (await SafeQuery.execute(
      `SELECT business_uuid FROM hr.employees WHERE tenant_uuid = $1 AND employee_uuid = $2${businessUuid ? ' AND business_uuid = $3' : ''}`,
      businessUuid ? [tenantUuid, employeeUuid, businessUuid] : [tenantUuid, employeeUuid],
    )).rows[0];
    if (!employee) throw notFound('কর্মচারী পাওয়া যায়নি');
    // A day off is saved as one unless the status says otherwise (someone may have worked).
    let saved = status || null;
    if (!saved) {
      const calendar = await this._calendars({ query: (text, params) => SafeQuery.execute(text, params) }, tenantUuid, [employee.business_uuid], date, date);
      saved = offDayReason(date, calendar(employee.business_uuid)) ? 'holiday' : 'present';
    }

    const res = await SafeQuery.execute(
      `INSERT INTO hr.attendance (tenant_uuid, employee_uuid, attendance_date, check_in_time, check_out_time, status, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (tenant_uuid, employee_uuid, attendance_date)
       DO UPDATE SET
         check_in_time  = COALESCE($4, EXCLUDED.check_in_time),
         check_out_time = COALESCE($5, EXCLUDED.check_out_time),
         status         = COALESCE($6, EXCLUDED.status),
         notes          = COALESCE($7, EXCLUDED.notes),
         updated_at     = CURRENT_TIMESTAMP
       RETURNING attendance_uuid, employee_uuid, attendance_date::text AS attendance_date,
                 check_in_time, check_out_time, status, notes`,
      [tenantUuid, employeeUuid, date, checkInTime || null, checkOutTime || null, saved, notes || null],
    );
    return res.rows[0];
  }

  // ─── Leave Requests ─────────────────────────────────────────────────────────

  static async listLeaveRequests(tenantUuid, { employeeUuid, status, limit = 50, offset = 0 } = {}) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) throw badRequest('Invalid tenant UUID');
    const conditions = ['l.tenant_uuid = $1'];
    const params = [tenantUuid];

    if (employeeUuid && SecurityUtils.isValidUUID(employeeUuid)) { params.push(employeeUuid); conditions.push(`l.employee_uuid = $${params.length}`); }
    if (status) { params.push(status); conditions.push(`l.status = $${params.length}`); }

    params.push(Number(limit) || 50, Number(offset) || 0);
    const res = await SafeQuery.execute(
      `SELECT l.leave_uuid, l.employee_uuid, e.name AS employee_name,
              l.leave_type, l.start_date, l.end_date,
              (l.end_date - l.start_date + 1)::int AS days,
              l.reason, l.status, l.approved_by_uuid, l.created_at
         FROM hr.leave_requests l
         JOIN hr.employees e ON e.employee_uuid = l.employee_uuid
        WHERE ${conditions.join(' AND ')}
        ORDER BY l.created_at DESC
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return res.rows;
  }

  static async createLeaveRequest(tenantUuid, data, createdByUuid = null) {
    if (!SecurityUtils.isValidUUID(tenantUuid) || !SecurityUtils.isValidUUID(data.employee_uuid)) throw badRequest('Invalid UUID');
    if (!data.start_date || !data.end_date) throw badRequest('ছুটির শুরু ও শেষ তারিখ প্রয়োজন');

    const res = await SafeQuery.execute(
      `INSERT INTO hr.leave_requests
         (tenant_uuid, employee_uuid, leave_type, start_date, end_date, reason, status, created_by_uuid)
       VALUES ($1,$2,$3,$4,$5,$6,'pending',$7) RETURNING *`,
      [
        tenantUuid, data.employee_uuid,
        SecurityUtils.sanitizeString(data.leave_type || 'casual', 50),
        data.start_date, data.end_date,
        data.reason ? SecurityUtils.sanitizeString(data.reason, 1000) : null,
        createdByUuid,
      ],
    );
    return res.rows[0];
  }

  static async approveLeaveRequest(tenantUuid, leaveUuid, { action, approvedByUuid } = {}) {
    if (!SecurityUtils.isValidUUID(tenantUuid) || !SecurityUtils.isValidUUID(leaveUuid)) throw badRequest('Invalid UUID');
    const status = action === 'reject' ? 'rejected' : 'approved';
    const res = await SafeQuery.execute(
      `UPDATE hr.leave_requests
          SET status = $3, approved_by_uuid = $4, updated_at = CURRENT_TIMESTAMP
        WHERE tenant_uuid = $1 AND leave_uuid = $2 AND status = 'pending'
        RETURNING *`,
      [tenantUuid, leaveUuid, status, approvedByUuid || null],
    );
    if (!res.rows[0]) throw notFound('ছুটির আবেদন পাওয়া যায়নি বা ইতিমধ্যে প্রক্রিয়া করা হয়েছে');
    return res.rows[0];
  }

  // ─── Payroll ─────────────────────────────────────────────────────────────────

  static async listPayrollRuns(tenantUuid, { year, month, limit = 24, offset = 0 } = {}) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) throw badRequest('Invalid tenant UUID');
    const conditions = ['r.tenant_uuid = $1'];
    const params = [tenantUuid];

    if (year) { params.push(Number(year)); conditions.push(`r.year = $${params.length}`); }
    if (month) { params.push(Number(month)); conditions.push(`r.month = $${params.length}`); }

    params.push(Number(limit) || 24, Number(offset) || 0);
    const res = await SafeQuery.execute(
      `SELECT r.run_uuid, r.year, r.month, r.status,
              r.total_gross::numeric, r.total_deductions::numeric, r.total_net::numeric,
              r.employee_count::int, r.processed_at, r.created_at
         FROM hr.payroll_runs r
        WHERE ${conditions.join(' AND ')}
        ORDER BY r.year DESC, r.month DESC
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return res.rows;
  }

  static async getPayrollRun(tenantUuid, runUuid) {
    if (!SecurityUtils.isValidUUID(tenantUuid) || !SecurityUtils.isValidUUID(runUuid)) throw badRequest('Invalid UUID');
    const [runRes, itemsRes] = await Promise.all([
      SafeQuery.execute(
        `SELECT * FROM hr.payroll_runs WHERE tenant_uuid = $1 AND run_uuid = $2`,
        [tenantUuid, runUuid],
      ),
      SafeQuery.execute(
        `SELECT pi.*, e.name AS employee_name, e.designation, e.employee_code
           FROM hr.payroll_items pi
           JOIN hr.employees e ON e.employee_uuid = pi.employee_uuid
          WHERE pi.run_uuid = $1
          ORDER BY e.name`,
        [runUuid],
      ),
    ]);
    const run = runRes.rows[0];
    if (!run) throw notFound('পে-রোল রান পাওয়া যায়নি');
    return { ...run, items: itemsRes.rows };
  }

  static async processPayroll(tenantUuid, { year, month }, processedByUuid = null) {
    if (!SecurityUtils.isValidUUID(tenantUuid)) throw badRequest('Invalid tenant UUID');
    const y = Number(year);
    const m = Number(month);
    if (!y || !m || m < 1 || m > 12) throw badRequest('বৈধ বছর ও মাস প্রয়োজন');

    return SafeQuery.transaction(async (client) => {
      const existingRes = await client.query(
        `SELECT run_uuid FROM hr.payroll_runs WHERE tenant_uuid = $1 AND year = $2 AND month = $3 AND status = 'processed'`,
        [tenantUuid, y, m],
      );
      if (existingRes.rows[0]) throw badRequest(`${m}/${y} মাসের পে-রোল ইতিমধ্যে প্রক্রিয়া করা হয়েছে`);

      const employeesRes = await client.query(
        `SELECT employee_uuid, name, base_salary, business_uuid FROM hr.employees WHERE tenant_uuid = $1 AND status = 'active'`,
        [tenantUuid],
      );
      const employees = employeesRes.rows;
      if (!employees.length) throw badRequest('সক্রিয় কর্মচারী নেই');

      const month = workingDaysOf({ year: y, month: m }).dates;
      const startDate = month[0];
      const endDate = month[month.length - 1];
      // Each employee's pay follows the working days of their own business.
      const calendar = await this._calendars(client, tenantUuid, [...new Set(employees.map((e) => e.business_uuid))], startDate, endDate);

      const runRes = await client.query(
        `INSERT INTO hr.payroll_runs
           (tenant_uuid, year, month, status, total_gross, total_deductions, total_net, employee_count, processed_at, processed_by_uuid)
         VALUES ($1,$2,$3,'processed',0,0,0,$4,CURRENT_TIMESTAMP,$5) RETURNING run_uuid`,
        [tenantUuid, y, m, employees.length, processedByUuid],
      );
      const runUuid = runRes.rows[0].run_uuid;

      let totalGross = 0;
      let totalNet = 0;

      for (const emp of employees) {
        const baseSalary = Number(emp.base_salary) || 0;

        // Working days of the employee's business, and those they were present on
        const open = workingDaysOf({ year: y, month: m, ...calendar(emp.business_uuid) });
        // eslint-disable-next-line no-await-in-loop
        const attendRes = await client.query(
          `SELECT COUNT(*)::int AS working_days
             FROM hr.attendance
            WHERE tenant_uuid = $1 AND employee_uuid = $2
              AND attendance_date = ANY($3::date[])
              AND status IN ('present', 'late')`,
          [tenantUuid, emp.employee_uuid, open.dates],
        );
        const workingDays = attendRes.rows[0]?.working_days || 0;
        const totalDays = open.count;
        const earned = earnedSalary(baseSalary, workingDays, totalDays);

        // Deductions: approved leave taken this month (unpaid leaves)
        const leaveDeduction = 0; // simplified: no unpaid leave deduction in this version

        const netPay = Math.max(earned - leaveDeduction, 0);
        totalGross += earned;
        totalNet += netPay;

        await client.query(
          `INSERT INTO hr.payroll_items
             (run_uuid, tenant_uuid, employee_uuid, base_salary, earned_salary, deductions, net_pay, working_days, total_days)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [runUuid, tenantUuid, emp.employee_uuid, baseSalary, earned, leaveDeduction, netPay, workingDays, totalDays],
        );
      }

      await client.query(
        `UPDATE hr.payroll_runs SET total_gross=$2, total_net=$3, total_deductions=0 WHERE run_uuid=$1`,
        [runUuid, totalGross, totalNet],
      );

      return { run_uuid: runUuid, year: y, month: m, total_gross: totalGross, total_net: totalNet, employee_count: employees.length };
    });
  }

  static async getPayslip(tenantUuid, runUuid, employeeUuid) {
    if (!SecurityUtils.isValidUUID(tenantUuid) || !SecurityUtils.isValidUUID(runUuid) || !SecurityUtils.isValidUUID(employeeUuid)) throw badRequest('Invalid UUID');
    const res = await SafeQuery.execute(
      `SELECT pi.*, e.name, e.designation, e.employee_code, d.name AS department_name,
              r.year, r.month
         FROM hr.payroll_items pi
         JOIN hr.payroll_runs r ON r.run_uuid = pi.run_uuid
         JOIN hr.employees e ON e.employee_uuid = pi.employee_uuid
         LEFT JOIN hr.departments d ON d.department_uuid = e.department_uuid
        WHERE pi.run_uuid = $1 AND pi.tenant_uuid = $2 AND pi.employee_uuid = $3`,
      [runUuid, tenantUuid, employeeUuid],
    );
    if (!res.rows[0]) throw notFound('পে-স্লিপ পাওয়া যায়নি');
    return res.rows[0];
  }
}

module.exports = HRModel;
