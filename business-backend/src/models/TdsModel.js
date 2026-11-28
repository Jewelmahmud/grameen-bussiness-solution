const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const { assertScope } = require('../utils/businessScope');
const { nextFinanceNumber } = require('../finance/financeHelpers');
const { todayInDhaka } = require('../warranty/warrantyRules');
const { round2 } = require('../purchasing/purchaseRules');
const { planTdsDeduction, TDS_SECTIONS } = require('../finance/tdsRules');

function httpErr(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

class TdsModel {
  static async list(scope, { status, startDate, endDate } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const conds = ['tenant_uuid = $1', 'business_uuid = $2'];
    if (status) { params.push(status); conds.push(`status = $${params.length}`); }
    if (startDate) { params.push(startDate); conds.push(`deduction_date >= $${params.length}::date`); }
    if (endDate) { params.push(endDate); conds.push(`deduction_date <= $${params.length}::date`); }

    const res = await SafeQuery.execute(
      `SELECT tds_uuid, certificate_number, deduction_date::text AS deduction_date,
              section_code, party_type, party_name, party_tin,
              base_amount, tds_rate, tds_amount, reference_number, challan_number,
              status, deposited_date::text AS deposited_date, notes, created_at
       FROM finance.tds_deductions
       WHERE ${conds.join(' AND ')}
       ORDER BY deduction_date DESC, created_at DESC`,
      params,
    );
    const items = res.rows;
    const totalTds = round2(items.reduce((s, r) => s + Number(r.tds_amount || 0), 0));
    const deposited = round2(items.filter((r) => r.status === 'deposited').reduce((s, r) => s + Number(r.tds_amount || 0), 0));
    const pending = round2(totalTds - deposited);
    return { sections: TDS_SECTIONS, summary: { total_tds: totalTds, deposited, pending, count: items.length }, items };
  }

  static async create(scope, data = {}, userUuid = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const plan = planTdsDeduction(data, { today: todayInDhaka() });

    return SafeQuery.transaction(async (client) => {
      const certNo = await nextFinanceNumber(client, scope, 'tds_deductions', 'TDS');
      const res = await client.query(
        `INSERT INTO finance.tds_deductions
           (tenant_uuid, business_uuid, certificate_number, deduction_date, section_code,
            party_type, party_name, party_tin, base_amount, tds_rate, tds_amount,
            reference_number, status, notes, created_by_uuid)
         VALUES ($1,$2,$3,$4::date,$5,$6,$7,$8,$9,$10,$11,$12,'deducted',$13,$14)
         RETURNING tds_uuid, certificate_number, deduction_date::text AS deduction_date,
                   section_code, party_type, party_name, party_tin,
                   base_amount, tds_rate, tds_amount, reference_number, status, notes, created_at`,
        [
          tenantUuid, businessUuid, certNo, plan.deductionDate, plan.sectionCode,
          plan.partyType, plan.partyName, plan.partyTin, plan.baseAmount,
          plan.tdsRate, plan.tdsAmount, plan.referenceNumber, plan.notes, userUuid || null,
        ],
      );
      return res.rows[0];
    });
  }

  static async markDeposited(scope, tdsUuid, { challanNumber, depositedDate } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(tdsUuid)) throw httpErr('অবৈধ TDS UUID', 400);
    const chNo = String(challanNumber || '').trim();
    if (!chNo) throw httpErr('ট্রেজারি চালান নম্বর দিন', 400);
    const depDate = String(depositedDate || todayInDhaka()).slice(0, 10);

    const res = await SafeQuery.execute(
      `UPDATE finance.tds_deductions
       SET status = 'deposited', challan_number = $1, deposited_date = $2::date
       WHERE tenant_uuid = $3 AND business_uuid = $4 AND tds_uuid = $5
       RETURNING tds_uuid, certificate_number, status, challan_number, deposited_date::text AS deposited_date`,
      [chNo.slice(0, 80), depDate, tenantUuid, businessUuid, tdsUuid],
    );
    if (!res.rows[0]) throw httpErr('TDS রেকর্ড পাওয়া যায়নি', 404);
    return res.rows[0];
  }
}

module.exports = TdsModel;
