const crypto = require('crypto');
const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const CustomerDuesModel = require('./CustomerDuesModel');
const rules = require('../sales/halkhataRules');
const { round2 } = require('../purchasing/purchaseRules');
const { assertScope } = require('../utils/businessScope');

const MAX_INVITES = 500;
const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const num = (v) => Number(v || 0);
const NAME = `NULLIF(concat_ws(' ', uc.first_name, uc.last_name), '')`;

const checkId = (id, what) => {
  if (!SecurityUtils.isValidUUID(String(id || ''))) throw fail(400, `অবৈধ ${what}`);
};

/** Counts come from the invitations themselves, so they cannot drift. */
const EVENT_COLUMNS = `e.event_uuid, e.event_name, e.event_date::text AS event_date, e.event_time::text AS event_time, e.venue,
  e.invitation_message_bn AS message, e.treat_budget, e.status, e.created_at,
  (SELECT COUNT(*) FROM finance.halkhata_invitations i WHERE i.event_uuid = e.event_uuid AND i.status <> 'cancelled') AS invited,
  (SELECT COUNT(*) FROM finance.halkhata_invitations i WHERE i.event_uuid = e.event_uuid AND i.status = 'attended') AS attended,
  (SELECT COALESCE(SUM(i.amount_paid), 0) FROM finance.halkhata_invitations i WHERE i.event_uuid = e.event_uuid) AS collected`;

const eventRow = (r) => ({
  ...r,
  treat_budget: num(r.treat_budget),
  invited: num(r.invited),
  attended: num(r.attended),
  collected: num(r.collected),
});

class HalkhataEventModel {
  async list(scope, { status, limit = 100 } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    let filter = '';
    if (status) { params.push(String(status)); filter = `AND e.status = $${params.length}`; }
    params.push(Math.min(Math.max(Number(limit) || 100, 1), 200));
    const res = await SafeQuery.execute(
      `SELECT ${EVENT_COLUMNS} FROM finance.halkhata_events e
       WHERE e.tenant_uuid = $1 AND e.business_uuid = $2 ${filter}
       ORDER BY e.event_date DESC, e.id DESC
       LIMIT $${params.length}`,
      params,
    );
    return res.rows.map(eventRow);
  }

  async get(scope, eventUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    checkId(eventUuid, 'হালখাতা');
    const key = [tenantUuid, businessUuid, eventUuid];
    const found = await SafeQuery.execute(
      `SELECT ${EVENT_COLUMNS} FROM finance.halkhata_events e
       WHERE e.tenant_uuid = $1 AND e.business_uuid = $2 AND e.event_uuid = $3`,
      key,
    );
    if (!found.rows[0]) throw fail(404, 'হালখাতা পাওয়া যায়নি');
    const invitations = await SafeQuery.execute(
      `SELECT i.invitation_uuid, i.user_uuid, ${NAME} AS name, uc.phone, i.invitation_code,
              i.outstanding_balance AS due_at_invite, ${CustomerDuesModel.dueExpression('tc')} AS current_due,
              i.status, i.sent_at, i.attended_at, i.amount_paid, i.treat_received
       FROM finance.halkhata_invitations i
       JOIN sales.tenant_customers tc
         ON tc.tenant_uuid = i.tenant_uuid AND tc.business_uuid = i.business_uuid AND tc.user_uuid = i.user_uuid
       LEFT JOIN core.user_cache uc ON uc.user_uuid = i.user_uuid
       WHERE i.tenant_uuid = $1 AND i.business_uuid = $2 AND i.event_uuid = $3
       ORDER BY i.outstanding_balance DESC, i.id`,
      key,
    );
    return {
      ...eventRow(found.rows[0]),
      invitations: invitations.rows.map((r) => ({
        ...r, due_at_invite: num(r.due_at_invite), current_due: num(r.current_due), amount_paid: num(r.amount_paid),
      })),
    };
  }

  async create(scope, body = {}, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const plan = rules.planEvent(body);
    const res = await SafeQuery.execute(
      `INSERT INTO finance.halkhata_events
         (tenant_uuid, business_uuid, event_name, event_date, event_time, venue, invitation_message_bn,
          treat_budget, status, created_by_uuid)
       VALUES ($1, $2, $3, $4::date, $5::time, $6, $7, $8, 'planned', $9)
       RETURNING event_uuid, event_name, event_date::text AS event_date, status`,
      [tenantUuid, businessUuid, plan.name, plan.date, plan.time, plan.venue, plan.message, plan.treatBudget, userId],
    );
    return res.rows[0];
  }

  async update(scope, eventUuid, body = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    checkId(eventUuid, 'হালখাতা');
    const key = [tenantUuid, businessUuid, eventUuid];
    return SafeQuery.transaction(async (client) => {
      const current = await this._lockEvent(client, key);
      const changes = rules.planEventUpdate(current, body);
      const columns = {
        name: 'event_name', date: 'event_date', time: 'event_time', venue: 'venue',
        message: 'invitation_message_bn', treatBudget: 'treat_budget', status: 'status',
      };
      const params = [...key];
      const sets = Object.entries(changes).map(([field, value]) => {
        params.push(value);
        return `${columns[field]} = $${params.length}`;
      });
      const res = await client.query(
        `UPDATE finance.halkhata_events SET ${sets.join(', ')}, updated_at = CURRENT_TIMESTAMP
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND event_uuid = $3
         RETURNING event_uuid, event_name, event_date::text AS event_date, status`,
        params,
      );
      return res.rows[0];
    });
  }

  async _lockEvent(client, key) {
    const res = await client.query(
      `SELECT event_uuid, status FROM finance.halkhata_events
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND event_uuid = $3 FOR UPDATE`,
      key,
    );
    if (!res.rows[0]) throw fail(404, 'হালখাতা পাওয়া যায়নি');
    return res.rows[0];
  }

  /** Invite customers of this business; each keeps the due they had at that moment. */
  async invite(scope, eventUuid, body = {}, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    checkId(eventUuid, 'হালখাতা');
    const ids = Array.isArray(body.customer_uuids) ? [...new Set(body.customer_uuids.map(String))] : [];
    if (!ids.length) throw fail(400, 'অন্তত একজন গ্রাহক বেছে নিন');
    if (ids.length > MAX_INVITES) throw fail(400, `একবারে সর্বোচ্চ ${MAX_INVITES} জনকে আমন্ত্রণ করা যায়`);
    ids.forEach((id) => checkId(id, 'গ্রাহক'));
    const key = [tenantUuid, businessUuid, eventUuid];

    return SafeQuery.transaction(async (client) => {
      const event = await this._lockEvent(client, key);
      if (!['planned', 'active'].includes(event.status)) throw fail(400, 'শেষ বা বাতিল হওয়া হালখাতায় আমন্ত্রণ করা যায় না');

      const dues = await client.query(
        `SELECT tc.user_uuid, ${CustomerDuesModel.dueExpression('tc')} AS due FROM sales.tenant_customers tc
         WHERE tc.tenant_uuid = $1 AND tc.business_uuid = $2 AND tc.user_uuid = ANY($3::uuid[])`,
        [tenantUuid, businessUuid, ids],
      );
      const dueOf = new Map(dues.rows.map((r) => [r.user_uuid, round2(num(r.due))]));

      let invited = 0;
      const skipped = [];
      for (const id of ids) {
        if (!dueOf.has(id)) { skipped.push({ customer_uuid: id, reason: 'not_a_customer' }); continue; }
        const code = `HK-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        // eslint-disable-next-line no-await-in-loop
        const res = await client.query(
          `INSERT INTO finance.halkhata_invitations
             (tenant_uuid, business_uuid, event_uuid, user_uuid, invitation_code, outstanding_balance, status, created_by_uuid)
           VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7)
           ON CONFLICT (event_uuid, user_uuid) DO NOTHING
           RETURNING invitation_uuid`,
          [tenantUuid, businessUuid, eventUuid, id, code, dueOf.get(id), userId],
        );
        if (res.rows[0]) invited += 1;
        else skipped.push({ customer_uuid: id, reason: 'already_invited' });
      }
      return { invited, skipped };
    });
  }

  /**
   * A customer came. Money they pay is an ordinary due collection (payment row, cash book, books),
   * written in the same transaction as the attendance.
   */
  async attend(scope, invitationUuid, body = {}, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    checkId(invitationUuid, 'আমন্ত্রণ');
    const plan = rules.planAttendance(body);

    return SafeQuery.transaction(async (client) => {
      const res = await client.query(
        `SELECT i.invitation_uuid, i.user_uuid, i.status, e.status AS event_status
         FROM finance.halkhata_invitations i
         JOIN finance.halkhata_events e ON e.event_uuid = i.event_uuid
         WHERE i.tenant_uuid = $1 AND i.business_uuid = $2 AND i.invitation_uuid = $3
         FOR UPDATE OF i`,
        [tenantUuid, businessUuid, invitationUuid],
      );
      const inv = res.rows[0];
      if (!inv) throw fail(404, 'আমন্ত্রণ পাওয়া যায়নি');
      if (inv.event_status === 'cancelled') throw fail(400, 'বাতিল হওয়া হালখাতায় উপস্থিতি লেখা যায় না');
      if (inv.status === 'attended') throw fail(409, 'এই গ্রাহকের উপস্থিতি আগেই লেখা হয়েছে; আরও টাকা দিলে বাকি আদায় থেকে নিন');

      const payment = plan.amount > 0
        ? await CustomerDuesModel.collectIn(client, scope, {
          customer_uuid: inv.user_uuid, amount: plan.amount, method: plan.method, advance: plan.advance, notes: 'হালখাতা',
        }, userId)
        : null;
      await client.query(
        `UPDATE finance.halkhata_invitations
         SET status = 'attended', attended_at = CURRENT_TIMESTAMP, amount_paid = $1, payment_uuid = $2,
             treat_received = $3, updated_at = CURRENT_TIMESTAMP
         WHERE invitation_uuid = $4`,
        [plan.amount, payment ? payment.payment_uuid : null, plan.treat, invitationUuid],
      );
      return {
        invitation_uuid: invitationUuid,
        status: 'attended',
        amount_paid: plan.amount,
        payment_number: payment ? payment.payment_number : null,
        new_due: payment ? payment.new_due : null,
      };
    });
  }

  /** The gateway accepted the invitation text for these customers. */
  async markSent(scope, eventUuid, customerUuids) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!customerUuids.length) return;
    await SafeQuery.execute(
      `UPDATE finance.halkhata_invitations SET sent_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND event_uuid = $3 AND user_uuid = ANY($4::uuid[])`,
      [tenantUuid, businessUuid, eventUuid, customerUuids],
    );
  }
}

module.exports = new HalkhataEventModel();
