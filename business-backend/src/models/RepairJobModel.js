const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const { assertScope } = require('../utils/businessScope');
const { todayInDhaka } = require('../warranty/warrantyRules');
const {
  JOB_STATUSES,
  computeJobTotals,
  planCreateJob,
  planUpdateJob,
} = require('../warranty/repairJobRules');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const isMissingTable = (err) => err && err.code === '42P01';
const migMissing = () => fail(503, 'রিপেয়ার জব কার্ড টেবিল এখনও মাইগ্রেট হয়নি (Migration 015 প্রয়োজন)');

const JOB_SELECT = `
  job_uuid, tenant_uuid, business_uuid, job_number, warranty_uuid,
  customer_uuid, customer_name, customer_phone,
  device_name, device_model, serial_or_imei,
  problem_description, diagnosis, technician_name,
  estimated_cost, parts_cost, labor_cost, total_cost, advance_paid,
  status, received_date::text AS received_date,
  promised_date::text AS promised_date, delivered_date::text AS delivered_date,
  notes, created_at, updated_at`;

const decorate = (row) => (row ? { ...row, ...computeJobTotals(row) } : null);

class RepairJobModel {
  static async listJobs(scope, { status, search, limit = 50, offset = 0 } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const conds = ['tenant_uuid = $1', 'business_uuid = $2'];
    if (status && JOB_STATUSES.includes(String(status))) {
      params.push(String(status));
      conds.push(`status = $${params.length}`);
    }
    if (search) {
      params.push(`%${String(search).trim().toLowerCase()}%`);
      conds.push(`(
        LOWER(job_number) LIKE $${params.length}
        OR LOWER(customer_name) LIKE $${params.length}
        OR LOWER(customer_phone) LIKE $${params.length}
        OR LOWER(device_name) LIKE $${params.length}
        OR LOWER(COALESCE(serial_or_imei, '')) LIKE $${params.length}
      )`);
    }
    params.push(Math.min(Number(limit) || 50, 200));
    params.push(Math.max(Number(offset) || 0, 0));

    try {
      const res = await SafeQuery.execute(
        `SELECT ${JOB_SELECT}
         FROM warranty.repair_jobs
         WHERE ${conds.join(' AND ')}
         ORDER BY received_date DESC, created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      );
      return res.rows.map(decorate);
    } catch (err) {
      if (isMissingTable(err)) return [];
      throw err;
    }
  }

  static async getJob(scope, jobUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(String(jobUuid || ''))) throw fail(400, 'অবৈধ জব কার্ড UUID');
    try {
      const res = await SafeQuery.execute(
        `SELECT ${JOB_SELECT} FROM warranty.repair_jobs
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND job_uuid = $3 LIMIT 1`,
        [tenantUuid, businessUuid, jobUuid],
      );
      if (!res.rows[0]) throw fail(404, 'রিপেয়ার জব কার্ড পাওয়া যায়নি');
      return decorate(res.rows[0]);
    } catch (err) {
      if (isMissingTable(err)) throw migMissing();
      throw err;
    }
  }

  static async createJob(scope, data = {}, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const today = todayInDhaka();
    const clean = planCreateJob(data, today);

    try {
      return await SafeQuery.transaction(async (client) => {
        if (clean.warranty_uuid) {
          const wRes = await client.query(
            `SELECT warranty_uuid FROM warranty.warranties
             WHERE tenant_uuid = $1 AND business_uuid = $2 AND warranty_uuid = $3 LIMIT 1`,
            [tenantUuid, businessUuid, clean.warranty_uuid],
          );
          if (!wRes.rows[0]) throw fail(404, 'ওয়ারেন্টি তথ্য পাওয়া যায়নি');
        }

        const month = today.slice(0, 7).replace('-', '');
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`warranty.repair_jobs:${tenantUuid}:${businessUuid}`]);
        const cntRes = await client.query(
          `SELECT COUNT(*) AS cnt FROM warranty.repair_jobs
           WHERE tenant_uuid = $1 AND business_uuid = $2`,
          [tenantUuid, businessUuid],
        );
        const jobNumber = `JOB-${month}-${String(Number(cntRes.rows[0]?.cnt || 0) + 1).padStart(4, '0')}`;

        const res = await client.query(
          `INSERT INTO warranty.repair_jobs
             (tenant_uuid, business_uuid, job_number, warranty_uuid, customer_uuid,
              customer_name, customer_phone, device_name, device_model, serial_or_imei,
              problem_description, diagnosis, technician_name,
              estimated_cost, parts_cost, labor_cost, total_cost, advance_paid,
              status, received_date, promised_date, notes, created_by_uuid)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,'received',$19::date,$20::date,$21,$22)
           RETURNING ${JOB_SELECT}`,
          [
            tenantUuid, businessUuid, jobNumber, clean.warranty_uuid, clean.customer_uuid,
            clean.customer_name, clean.customer_phone, clean.device_name, clean.device_model, clean.serial_or_imei,
            clean.problem_description, clean.diagnosis, clean.technician_name,
            clean.estimated_cost, clean.parts_cost, clean.labor_cost, clean.total_cost, clean.advance_paid,
            clean.received_date, clean.promised_date, clean.notes, userId || null,
          ],
        );
        return decorate(res.rows[0]);
      });
    } catch (err) {
      if (isMissingTable(err)) throw migMissing();
      throw err;
    }
  }

  static async updateJob(scope, jobUuid, patch = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(String(jobUuid || ''))) throw fail(400, 'অবৈধ জব কার্ড UUID');

    try {
      return await SafeQuery.transaction(async (client) => {
        const curRes = await client.query(
          `SELECT ${JOB_SELECT} FROM warranty.repair_jobs
           WHERE tenant_uuid = $1 AND business_uuid = $2 AND job_uuid = $3
           FOR UPDATE`,
          [tenantUuid, businessUuid, jobUuid],
        );
        const current = curRes.rows[0];
        if (!current) throw fail(404, 'রিপেয়ার জব কার্ড পাওয়া যায়নি');

        const next = planUpdateJob(current, patch, todayInDhaka());
        const updRes = await client.query(
          `UPDATE warranty.repair_jobs
           SET status = $1, diagnosis = $2, technician_name = $3,
               estimated_cost = $4, parts_cost = $5, labor_cost = $6,
               total_cost = $7, advance_paid = $8,
               promised_date = $9::date, delivered_date = $10::date,
               notes = $11, updated_at = CURRENT_TIMESTAMP
           WHERE tenant_uuid = $12 AND business_uuid = $13 AND job_uuid = $14
           RETURNING ${JOB_SELECT}`,
          [
            next.status, next.diagnosis, next.technician_name,
            next.estimated_cost, next.parts_cost, next.labor_cost,
            next.total_cost, next.advance_paid,
            next.promised_date, next.delivered_date, next.notes,
            tenantUuid, businessUuid, jobUuid,
          ],
        );
        return decorate(updRes.rows[0]);
      });
    } catch (err) {
      if (isMissingTable(err)) throw migMissing();
      throw err;
    }
  }
}

module.exports = RepairJobModel;
