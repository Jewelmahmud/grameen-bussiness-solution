const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const { assertScope } = require('../utils/businessScope');
const { todayInDhaka } = require('../warranty/warrantyRules');
const { planBooking, validateBookingTransition } = require('../appointments/appointmentRules');

function httpErr(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

class AppointmentModel {
  static async listBookings(scope, { bookingDate, status } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const conds = ['tenant_uuid = $1', 'business_uuid = $2'];
    if (bookingDate) { params.push(bookingDate); conds.push(`booking_date = $${params.length}::date`); }
    if (status) { params.push(status); conds.push(`status = $${params.length}`); }

    const res = await SafeQuery.execute(
      `SELECT booking_uuid, token_number, customer_name, customer_phone, service_name,
              staff_name, booking_date::text AS booking_date, time_slot, fee, status, notes, created_at
       FROM appointments.bookings
       WHERE ${conds.join(' AND ')}
       ORDER BY booking_date DESC, created_at ASC LIMIT 200`,
      params,
    );
    return res.rows;
  }

  static async createBooking(scope, data = {}, userUuid = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const plan = planBooking(data, { today: todayInDhaka() });

    return SafeQuery.transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`appointments.token:${tenantUuid}:${businessUuid}:${plan.bookingDate}`]);
      const cnt = await client.query(
        `SELECT COUNT(*) AS cnt FROM appointments.bookings WHERE tenant_uuid = $1 AND business_uuid = $2 AND booking_date = $3::date`,
        [tenantUuid, businessUuid, plan.bookingDate],
      );
      const tokenNumber = `Q-${String(Number(cnt.rows[0]?.cnt || 0) + 1).padStart(3, '0')}`;

      const res = await client.query(
        `INSERT INTO appointments.bookings
           (tenant_uuid, business_uuid, token_number, customer_name, customer_phone, service_name,
            staff_name, booking_date, time_slot, fee, status, notes, created_by_uuid)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date,$9,$10,'waiting',$11,$12)
         RETURNING booking_uuid, token_number, customer_name, customer_phone, service_name,
                   staff_name, booking_date::text AS booking_date, time_slot, fee, status, notes`,
        [
          tenantUuid, businessUuid, tokenNumber, plan.customerName, plan.customerPhone,
          plan.serviceName, plan.staffName, plan.bookingDate, plan.timeSlot, plan.fee, plan.notes, userUuid || null,
        ],
      );
      return res.rows[0];
    });
  }

  static async updateStatus(scope, bookingUuid, { status } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(bookingUuid)) throw httpErr('অবৈধ বুকিং UUID', 400);

    return SafeQuery.transaction(async (client) => {
      const cur = await client.query(
        `SELECT booking_uuid, status FROM appointments.bookings
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND booking_uuid = $3 FOR UPDATE`,
        [tenantUuid, businessUuid, bookingUuid],
      );
      if (!cur.rows[0]) throw httpErr('বুকিং পাওয়া যায়নি', 404);
      validateBookingTransition(cur.rows[0].status, status);

      const upd = await client.query(
        `UPDATE appointments.bookings SET status = $1, updated_at = CURRENT_TIMESTAMP
         WHERE booking_uuid = $2
         RETURNING booking_uuid, token_number, status, updated_at`,
        [status, bookingUuid],
      );
      return upd.rows[0];
    });
  }
}

module.exports = AppointmentModel;
