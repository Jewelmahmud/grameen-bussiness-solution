const SafeQuery = require('../utils/safeQuery');
const rules = require('../sales/halkhataRules');
const { assertScope } = require('../utils/businessScope');

const COLUMNS = 'invitation_message, reminder_message, treat_budget_per_customer';

const shape = (row) => ({
  invitation_message: row?.invitation_message || rules.DEFAULT_INVITATION_MESSAGE,
  reminder_message: row?.reminder_message || rules.DEFAULT_REMINDER_TEMPLATE,
  treat_budget_per_customer: Number(row?.treat_budget_per_customer || 0),
  is_default: !row,
});

/** One row of halkhata settings per business: only what the app acts on. */
class HalkhataSettingsModel {
  async get(scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await SafeQuery.execute(
      `SELECT ${COLUMNS} FROM finance.halkhata_business_settings WHERE tenant_uuid = $1 AND business_uuid = $2`,
      [tenantUuid, businessUuid],
    );
    return shape(res.rows[0]);
  }

  async save(scope, body = {}, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const plan = rules.planSettings(body);
    const res = await SafeQuery.execute(
      `INSERT INTO finance.halkhata_business_settings
         (tenant_uuid, business_uuid, invitation_message, reminder_message, treat_budget_per_customer, updated_by_uuid)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (tenant_uuid, business_uuid) DO UPDATE
       SET invitation_message = EXCLUDED.invitation_message, reminder_message = EXCLUDED.reminder_message,
           treat_budget_per_customer = EXCLUDED.treat_budget_per_customer, updated_by_uuid = EXCLUDED.updated_by_uuid,
           updated_at = CURRENT_TIMESTAMP
       RETURNING ${COLUMNS}`,
      [tenantUuid, businessUuid, plan.invitationMessage, plan.reminderMessage, plan.treatBudget, userId],
    );
    return shape(res.rows[0]);
  }
}

module.exports = new HalkhataSettingsModel();
