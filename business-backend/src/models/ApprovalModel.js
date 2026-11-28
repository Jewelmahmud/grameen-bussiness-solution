const crypto = require('crypto');
const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const rules = require('../approvals/queueRules');
const { optionalText } = require('../purchasing/documentRules');
const { assertScope } = require('../utils/businessScope');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const num = (v) => Number(v || 0);
const personName = (alias) => `NULLIF(concat_ws(' ', ${alias}.first_name, ${alias}.last_name), '')`;
const DECISIONS = ['approved', 'rejected'];

const shapeRule = (row, kind) => ({
  kind,
  enabled: Boolean(row?.enabled),
  threshold: num(row?.threshold),
  manager_can_approve: Boolean(row?.manager_can_approve),
});

/**
 * Approval rules and requests of one business. The `...In(client, ...)` methods run inside the
 * transaction of the document they guard.
 */
class ApprovalModel {
  async ruleIn(client, scope, kind) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await client.query(
      `SELECT enabled, threshold, manager_can_approve FROM core.approval_rules
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND kind = $3`,
      [tenantUuid, businessUuid, kind],
    );
    return res.rows[0] || null;
  }

  /** The open request on a document, locked, or null. */
  async pendingIn(client, scope, kind, subjectUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await client.query(
      `SELECT approval_uuid, status, requested_by_uuid FROM core.approval_requests
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND kind = $3 AND subject_uuid = $4 AND status = 'pending'
       FOR UPDATE`,
      [tenantUuid, businessUuid, kind, subjectUuid],
    );
    return res.rows[0] || null;
  }

  async assertNotPending(client, scope, kind, subjectUuid) {
    if (await this.pendingIn(client, scope, kind, subjectUuid)) {
      throw fail(409, 'এটি অনুমোদনের অপেক্ষায় আছে; অনুমোদনের আগে এই কাজ করা যাবে না');
    }
  }

  async fileIn(client, scope, { kind, subjectUuid, subjectNumber = null, amount, summary = null, userId = null }) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await client.query(
      `INSERT INTO core.approval_requests
         (tenant_uuid, business_uuid, kind, subject_uuid, subject_number, amount, summary, requested_by_uuid)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING approval_uuid, status`,
      [tenantUuid, businessUuid, kind, subjectUuid, subjectNumber, amount, summary, userId],
    );
    return res.rows[0];
  }

  /**
   * Files an expense or supplier payment of a staff member that has to wait: only the request is written,
   * with what was asked for. Returns null when it need not wait (owner, small amount, rule off).
   */
  async queueIn(client, scope, { kind, actor, amount, payload, subjectNumber = null, summary = null, userId = null }) {
    if (!actor) return null;
    if (!rules.needsApproval(await this.ruleIn(client, scope, kind), actor, amount)) return null;
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await client.query(
      `INSERT INTO core.approval_requests
         (tenant_uuid, business_uuid, kind, subject_uuid, subject_number, amount, summary, requested_by_uuid, payload)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
       RETURNING approval_uuid, status`,
      [tenantUuid, businessUuid, kind, crypto.randomUUID(), subjectNumber, amount, summary, userId, JSON.stringify(payload)],
    );
    return { queued: true, approval: res.rows[0] };
  }

  /** Records an approved expense or supplier payment, checking again that it is still possible. */
  async _recordIn(client, scope, asked, approverId) {
    const payload = asked.payload || {};
    // Required here: these models need this one to file requests.
    if (asked.kind === 'expense') {
      const AccountingModel = require('./AccountingModel');
      const made = await AccountingModel.createExpenseIn(client, scope, payload, asked.requested_by_uuid, approverId);
      return { uuid: made.expense_uuid, number: made.expense_number };
    }
    if (payload.type === 'advance') {
      const SupplierAdvanceModel = require('./SupplierAdvanceModel');
      const made = await SupplierAdvanceModel.createIn(client, scope, payload.supplier_uuid, payload, asked.requested_by_uuid);
      return { uuid: made.payment_uuid, number: made.payment_number };
    }
    const PurchasingModel = require('./PurchasingModel');
    const made = await PurchasingModel.payOrderIn(client, scope, payload.po_uuid, payload, asked.requested_by_uuid);
    return { uuid: made.payment.payment_uuid, number: made.payment.payment_number };
  }

  async closeIn(client, scope, approvalUuid, status, userId = null, note = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    await client.query(
      `UPDATE core.approval_requests
       SET status = $1, decided_by_uuid = $2, decision_note = $3, decided_at = CURRENT_TIMESTAMP
       WHERE tenant_uuid = $4 AND business_uuid = $5 AND approval_uuid = $6`,
      [status, userId, note, tenantUuid, businessUuid, approvalUuid],
    );
  }

  async listRules(scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const res = await SafeQuery.execute(
      `SELECT kind, enabled, threshold, manager_can_approve FROM core.approval_rules
       WHERE tenant_uuid = $1 AND business_uuid = $2`,
      [tenantUuid, businessUuid],
    );
    return rules.KINDS.map((kind) => shapeRule(res.rows.find((r) => r.kind === kind), kind));
  }

  async saveRule(scope, kind, body = {}, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const plan = rules.planRule(kind, body);
    const res = await SafeQuery.execute(
      `INSERT INTO core.approval_rules
         (tenant_uuid, business_uuid, kind, enabled, threshold, manager_can_approve, updated_by_uuid)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (tenant_uuid, business_uuid, kind) DO UPDATE
         SET enabled = EXCLUDED.enabled, threshold = EXCLUDED.threshold,
             manager_can_approve = EXCLUDED.manager_can_approve,
             updated_by_uuid = EXCLUDED.updated_by_uuid, updated_at = CURRENT_TIMESTAMP
       RETURNING kind, enabled, threshold, manager_can_approve`,
      [tenantUuid, businessUuid, plan.kind, plan.enabled, plan.threshold, plan.managerCanApprove, userId],
    );
    return shapeRule(res.rows[0], plan.kind);
  }

  /** Newest first; open ones before decided ones. `requestedBy` limits to one person's requests. */
  async list(scope, { status, limit = 100 } = {}, { requestedBy = null } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const where = ['r.tenant_uuid = $1', 'r.business_uuid = $2'];
    if (status) { params.push(String(status)); where.push(`r.status = $${params.length}`); }
    if (requestedBy) { params.push(requestedBy); where.push(`r.requested_by_uuid = $${params.length}`); }
    params.push(Math.min(Math.max(Number(limit) || 100, 1), 200));
    const res = await SafeQuery.execute(
      `SELECT r.approval_uuid, r.kind, r.subject_uuid, r.subject_number, r.summary, r.amount, r.status,
              r.requested_by_uuid, r.requested_at, r.decided_at, r.decision_note,
              ${personName('asked')} AS requested_by_name, ${personName('decided')} AS decided_by_name
       FROM core.approval_requests r
       LEFT JOIN core.user_cache asked ON asked.user_uuid = r.requested_by_uuid
       LEFT JOIN core.user_cache decided ON decided.user_uuid = r.decided_by_uuid
       WHERE ${where.join(' AND ')}
       ORDER BY (r.status = 'pending') DESC, r.id DESC
       LIMIT $${params.length}`,
      params,
    );
    return res.rows.map((r) => ({ ...r, amount: num(r.amount) }));
  }

  /** Approve or reject: the request and its effect on the document are one transaction. */
  async decide(scope, approvalUuid, decision, body = {}, { userId = null, actor = null } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!DECISIONS.includes(decision)) throw fail(400, 'সিদ্ধান্ত অবৈধ');
    if (!SecurityUtils.isValidUUID(String(approvalUuid || ''))) throw fail(400, 'অবৈধ অনুরোধ আইডি');
    const note = optionalText(body.note, 1000, 'সিদ্ধান্তের কারণ');

    return SafeQuery.transaction(async (client) => {
      const found = await client.query(
        `SELECT approval_uuid, business_uuid, kind, subject_uuid, status, requested_by_uuid, payload
         FROM core.approval_requests
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND approval_uuid = $3
         FOR UPDATE`,
        [tenantUuid, businessUuid, approvalUuid],
      );
      const asked = found.rows[0];
      if (!asked) throw fail(404, 'অনুরোধটি পাওয়া যায়নি');
      if (asked.status !== 'pending') throw fail(409, 'এই অনুরোধে আগেই সিদ্ধান্ত হয়েছে');
      rules.assertMayDecide(await this.ruleIn(client, scope, asked.kind), actor, asked, userId);

      let recorded = null;
      if (asked.kind === 'expense' || asked.kind === 'supplier_payment') {
        if (decision === 'approved') recorded = await this._recordIn(client, scope, asked, userId);
      } else if (asked.kind === 'purchase_order') {
        const order = await client.query(
          `UPDATE purchasing.purchase_orders SET status = $1, updated_at = CURRENT_TIMESTAMP
           WHERE tenant_uuid = $2 AND business_uuid = $3 AND po_uuid = $4 AND status = 'pending'
           RETURNING po_uuid`,
          [decision === 'approved' ? 'approved' : 'cancelled', tenantUuid, businessUuid, asked.subject_uuid],
        );
        if (!order.rows[0]) throw fail(409, 'ক্রয় আদেশটি আর অনুমোদনের অপেক্ষায় নেই');
      } else if (decision === 'approved') {
        // Required here: InventoryModel needs this model to file requests.
        const InventoryModel = require('./InventoryModel');
        await InventoryModel.applyAdjustmentIn(client, tenantUuid, asked.subject_uuid, userId);
      }

      await this.closeIn(client, scope, approvalUuid, decision, userId, note);
      // Point the history at what was recorded.
      if (recorded) {
        await client.query(
          `UPDATE core.approval_requests SET subject_uuid = $1, subject_number = $2
           WHERE tenant_uuid = $3 AND business_uuid = $4 AND approval_uuid = $5`,
          [recorded.uuid, recorded.number, tenantUuid, businessUuid, approvalUuid],
        );
      }
      return {
        approval_uuid: approvalUuid, kind: asked.kind, subject_uuid: recorded?.uuid || asked.subject_uuid, status: decision,
      };
    });
  }
}

module.exports = new ApprovalModel();
