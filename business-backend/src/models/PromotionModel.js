const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const { assertScope } = require('../utils/businessScope');
const { todayInDhaka } = require('../warranty/warrantyRules');
const {
  DEFAULT_LOYALTY_SETTINGS,
  planPromotion,
  evaluatePromoCode,
  planLoyaltySettings,
  computeEarnedPoints,
  planRedemption,
} = require('../promotions/promotionRules');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const isMissingTable = (err) => err && err.code === '42P01';
const migMissing = () => fail(503, 'প্রোমোশন ও লয়ালটি টেবিল এখনও মাইগ্রেট হয়নি (Migration 014 প্রয়োজন)');

const PROMO_SELECT = `
  promotion_uuid, tenant_uuid, business_uuid, code, name, promo_type,
  discount_value, min_order_amount, max_discount_amount,
  usage_limit, usage_count,
  valid_from::text AS valid_from, valid_until::text AS valid_until,
  is_active, notes, created_at, updated_at`;

class PromotionModel {
  static async listPromotions(scope, { activeOnly = false, search } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const params = [tenantUuid, businessUuid];
    const conds = ['tenant_uuid = $1', 'business_uuid = $2'];
    if (activeOnly) conds.push('is_active = true');
    if (search) {
      params.push(`%${String(search).trim().toLowerCase()}%`);
      conds.push(`(LOWER(code) LIKE $${params.length} OR LOWER(name) LIKE $${params.length})`);
    }
    try {
      const res = await SafeQuery.execute(
        `SELECT ${PROMO_SELECT}
         FROM sales.promotions
         WHERE ${conds.join(' AND ')}
         ORDER BY created_at DESC
         LIMIT 200`,
        params,
      );
      return res.rows;
    } catch (err) {
      if (isMissingTable(err)) return [];
      throw err;
    }
  }

  static async createPromotion(scope, data = {}, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const clean = planPromotion(data);
    try {
      const res = await SafeQuery.execute(
        `INSERT INTO sales.promotions
           (tenant_uuid, business_uuid, code, name, promo_type, discount_value,
            min_order_amount, max_discount_amount, usage_limit, valid_from, valid_until,
            is_active, notes, created_by_uuid)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::date,$11::date,$12,$13,$14)
         RETURNING ${PROMO_SELECT}`,
        [
          tenantUuid, businessUuid, clean.code, clean.name, clean.promo_type,
          clean.discount_value, clean.min_order_amount, clean.max_discount_amount,
          clean.usage_limit, clean.valid_from, clean.valid_until,
          clean.is_active, clean.notes, userId || null,
        ],
      );
      return res.rows[0];
    } catch (err) {
      if (isMissingTable(err)) throw migMissing();
      if (err && err.code === '23505') throw fail(409, 'এই প্রোমো কোডটি আগেই ব্যবহৃত হয়েছে');
      throw err;
    }
  }

  static async updatePromotion(scope, promotionUuid, data = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(String(promotionUuid || ''))) throw fail(400, 'অবৈধ প্রোমোশন UUID');

    let cur;
    try {
      const curRes = await SafeQuery.execute(
        `SELECT ${PROMO_SELECT} FROM sales.promotions
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND promotion_uuid = $3 LIMIT 1`,
        [tenantUuid, businessUuid, promotionUuid],
      );
      cur = curRes.rows[0];
    } catch (err) {
      if (isMissingTable(err)) throw migMissing();
      throw err;
    }
    if (!cur) throw fail(404, 'প্রোমোশন খুঁজে পাওয়া যায়নি');

    const clean = planPromotion({
      code: data.code ?? cur.code,
      name: data.name ?? cur.name,
      promo_type: data.promo_type ?? cur.promo_type,
      discount_value: data.discount_value ?? cur.discount_value,
      min_order_amount: data.min_order_amount ?? cur.min_order_amount,
      max_discount_amount: data.max_discount_amount !== undefined ? data.max_discount_amount : cur.max_discount_amount,
      usage_limit: data.usage_limit !== undefined ? data.usage_limit : cur.usage_limit,
      valid_from: data.valid_from !== undefined ? data.valid_from : cur.valid_from,
      valid_until: data.valid_until !== undefined ? data.valid_until : cur.valid_until,
      is_active: data.is_active !== undefined ? data.is_active : cur.is_active,
      notes: data.notes !== undefined ? data.notes : cur.notes,
    });

    try {
      const upd = await SafeQuery.execute(
        `UPDATE sales.promotions
         SET code = $1, name = $2, promo_type = $3, discount_value = $4,
             min_order_amount = $5, max_discount_amount = $6, usage_limit = $7,
             valid_from = $8::date, valid_until = $9::date, is_active = $10,
             notes = $11, updated_at = CURRENT_TIMESTAMP
         WHERE tenant_uuid = $12 AND business_uuid = $13 AND promotion_uuid = $14
         RETURNING ${PROMO_SELECT}`,
        [
          clean.code, clean.name, clean.promo_type, clean.discount_value,
          clean.min_order_amount, clean.max_discount_amount, clean.usage_limit,
          clean.valid_from, clean.valid_until, clean.is_active, clean.notes,
          tenantUuid, businessUuid, promotionUuid,
        ],
      );
      return upd.rows[0];
    } catch (err) {
      if (isMissingTable(err)) throw migMissing();
      if (err && err.code === '23505') throw fail(409, 'এই প্রোমো কোডটি আগেই ব্যবহৃত হয়েছে');
      throw err;
    }
  }

  static async validateCode(scope, { code, order_total, orderTotal } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const cleanCode = String(code || '').trim().toUpperCase();
    if (!cleanCode) throw fail(400, 'প্রোমো কোড দিন');

    let promo;
    try {
      const res = await SafeQuery.execute(
        `SELECT ${PROMO_SELECT}
         FROM sales.promotions
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND UPPER(code) = $3
         LIMIT 1`,
        [tenantUuid, businessUuid, cleanCode],
      );
      promo = res.rows[0];
    } catch (err) {
      if (isMissingTable(err)) throw migMissing();
      throw err;
    }
    if (!promo) throw fail(404, 'প্রোমো কোড পাওয়া যায়নি');

    return evaluatePromoCode(promo, {
      orderTotal: order_total ?? orderTotal,
      today: todayInDhaka(),
    });
  }

  static async getLoyaltySettings(scope) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    try {
      const res = await SafeQuery.execute(
        `SELECT tenant_uuid, business_uuid, is_enabled, points_per_amount,
                point_value_bdt, min_redeem_points, max_redeem_pct, updated_at
         FROM sales.loyalty_settings
         WHERE tenant_uuid = $1 AND business_uuid = $2 LIMIT 1`,
        [tenantUuid, businessUuid],
      );
      return res.rows[0] || { tenant_uuid: tenantUuid, business_uuid: businessUuid, ...DEFAULT_LOYALTY_SETTINGS };
    } catch (err) {
      if (isMissingTable(err)) {
        return { tenant_uuid: tenantUuid, business_uuid: businessUuid, ...DEFAULT_LOYALTY_SETTINGS };
      }
      throw err;
    }
  }

  static async saveLoyaltySettings(scope, data = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const clean = planLoyaltySettings(data);
    try {
      const res = await SafeQuery.execute(
        `INSERT INTO sales.loyalty_settings
           (tenant_uuid, business_uuid, is_enabled, points_per_amount,
            point_value_bdt, min_redeem_points, max_redeem_pct, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,CURRENT_TIMESTAMP)
         ON CONFLICT (tenant_uuid, business_uuid) DO UPDATE
           SET is_enabled = EXCLUDED.is_enabled,
               points_per_amount = EXCLUDED.points_per_amount,
               point_value_bdt = EXCLUDED.point_value_bdt,
               min_redeem_points = EXCLUDED.min_redeem_points,
               max_redeem_pct = EXCLUDED.max_redeem_pct,
               updated_at = CURRENT_TIMESTAMP
         RETURNING tenant_uuid, business_uuid, is_enabled, points_per_amount,
                   point_value_bdt, min_redeem_points, max_redeem_pct, updated_at`,
        [
          tenantUuid, businessUuid, clean.is_enabled, clean.points_per_amount,
          clean.point_value_bdt, clean.min_redeem_points, clean.max_redeem_pct,
        ],
      );
      return res.rows[0];
    } catch (err) {
      if (isMissingTable(err)) throw migMissing();
      throw err;
    }
  }

  static async getCustomerLoyalty(scope, customerUuid) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(String(customerUuid || ''))) throw fail(400, 'অবৈধ গ্রাহক UUID');

    const custRes = await SafeQuery.execute(
      `SELECT tc.user_uuid, COALESCE(c.loyalty_points, 0)::int AS loyalty_points,
              NULLIF(concat_ws(' ', uc.first_name, uc.last_name), '') AS name,
              uc.phone
       FROM sales.tenant_customers tc
       JOIN sales.customers c ON c.user_uuid = tc.user_uuid
       LEFT JOIN core.user_cache uc ON uc.user_uuid = tc.user_uuid
       WHERE tc.tenant_uuid = $1 AND tc.business_uuid = $2 AND tc.user_uuid = $3
       LIMIT 1`,
      [tenantUuid, businessUuid, customerUuid],
    );
    const customer = custRes.rows[0];
    if (!customer) throw fail(404, 'গ্রাহক পাওয়া যায়নি');

    let transactions = [];
    try {
      const txRes = await SafeQuery.execute(
        `SELECT tx_uuid, order_uuid, tx_type, points, balance_after, notes,
                created_at::date::text AS tx_date, created_at
         FROM sales.loyalty_transactions
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND customer_uuid = $3
         ORDER BY created_at DESC LIMIT 50`,
        [tenantUuid, businessUuid, customerUuid],
      );
      transactions = txRes.rows;
    } catch (err) {
      if (!isMissingTable(err)) throw err;
    }

    return {
      customer,
      loyalty_points: Number(customer.loyalty_points || 0),
      transactions,
    };
  }

  static async _applyPointDelta(scope, customerUuid, { txType, points, orderUuid = null, notes = null }, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(String(customerUuid || ''))) throw fail(400, 'অবৈধ গ্রাহক UUID');

    try {
      return await SafeQuery.transaction(async (client) => {
        const custRes = await client.query(
          `SELECT tc.user_uuid, COALESCE(c.loyalty_points, 0)::int AS loyalty_points,
                  NULLIF(concat_ws(' ', uc.first_name, uc.last_name), '') AS name,
                  uc.phone
           FROM sales.tenant_customers tc
           JOIN sales.customers c ON c.user_uuid = tc.user_uuid
           LEFT JOIN core.user_cache uc ON uc.user_uuid = tc.user_uuid
           WHERE tc.tenant_uuid = $1 AND tc.business_uuid = $2 AND tc.user_uuid = $3
           FOR UPDATE OF c`,
          [tenantUuid, businessUuid, customerUuid],
        );
        const customer = custRes.rows[0];
        if (!customer) throw fail(404, 'গ্রাহক পাওয়া যায়নি');

        const current = Number(customer.loyalty_points || 0);
        let delta = Number(points);
        let discountAmount = null;

        if (txType === 'redeem') {
          const setRes = await client.query(
            `SELECT is_enabled, points_per_amount, point_value_bdt, min_redeem_points, max_redeem_pct
             FROM sales.loyalty_settings WHERE tenant_uuid = $1 AND business_uuid = $2 LIMIT 1`,
            [tenantUuid, businessUuid],
          );
          const settings = setRes.rows[0] || DEFAULT_LOYALTY_SETTINGS;
          const plan = planRedemption(settings, {
            availablePoints: current,
            points: delta,
            orderTotal: notes?.orderTotal,
          });
          delta = -plan.points;
          discountAmount = plan.discount_amount;
        } else if (txType === 'earn') {
          if (!Number.isInteger(delta) || delta <= 0) throw fail(400, 'অর্জিত পয়েন্ট ধনাত্মক পূর্ণসংখ্যা হতে হবে');
        } else if (!Number.isInteger(delta) || delta === 0) {
          throw fail(400, 'সমন্বয় পয়েন্ট অশূন্য পূর্ণসংখ্যা হতে হবে');
        }

        const balanceAfter = current + delta;
        if (balanceAfter < 0) throw fail(400, 'পয়েন্ট ব্যালেন্স শূন্যের নিচে নামতে পারবে না');

        await client.query(
          `UPDATE sales.customers SET loyalty_points = $1, updated_at = CURRENT_TIMESTAMP
           WHERE user_uuid = $2`,
          [balanceAfter, customerUuid],
        );

        const cleanOrder = orderUuid && SecurityUtils.isValidUUID(String(orderUuid)) ? orderUuid : null;
        const cleanNote = typeof notes === 'string' && notes.trim()
          ? SecurityUtils.sanitizeString(notes, { maxLength: 500 })
          : null;

        const txRes = await client.query(
          `INSERT INTO sales.loyalty_transactions
             (tenant_uuid, business_uuid, customer_uuid, order_uuid, tx_type, points, balance_after, notes, created_by_uuid)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
           RETURNING tx_uuid, tx_type, points, balance_after, notes, created_at::date::text AS tx_date, created_at`,
          [tenantUuid, businessUuid, customerUuid, cleanOrder, txType, delta, balanceAfter, cleanNote, userId || null],
        );

        return {
          customer_uuid: customerUuid,
          balance_after: balanceAfter,
          discount_amount: discountAmount,
          tx: txRes.rows[0],
        };
      });
    } catch (err) {
      if (isMissingTable(err)) throw migMissing();
      throw err;
    }
  }

  static earnPoints(scope, customerUuid, { points, order_uuid, notes } = {}, userId = null) {
    return this._applyPointDelta(scope, customerUuid, {
      txType: 'earn', points: Number(points), orderUuid: order_uuid, notes,
    }, userId);
  }

  static redeemPoints(scope, customerUuid, { points, order_total, order_uuid, notes } = {}, userId = null) {
    return this._applyPointDelta(scope, customerUuid, {
      txType: 'redeem',
      points: Number(points),
      orderUuid: order_uuid,
      notes: order_total !== undefined ? { orderTotal: order_total } : notes,
    }, userId);
  }

  static adjustPoints(scope, customerUuid, { points, notes } = {}, userId = null) {
    return this._applyPointDelta(scope, customerUuid, {
      txType: 'adjust', points: Number(points), notes,
    }, userId);
  }

  /**
   * Transactional helper called inside SaleModel.createOrder.
   * Redeems points (if requested) and auto-earns points on the net total in the same DB transaction.
   */
  static async settleOrderLoyalty(client, scope, {
    customerUuid,
    orderUuid = null,
    orderSubtotal = 0,
    orderTotal = 0,
    redeemPoints = 0,
    userId = null,
  } = {}) {
    const empty = { redeemed_points: 0, redeem_discount: 0, earned_points: 0, balance_after: null };
    if (!customerUuid || !SecurityUtils.isValidUUID(String(customerUuid))) return empty;
    const { tenantUuid, businessUuid } = assertScope(scope);
    const wantRedeem = Number(redeemPoints || 0);

    let settings = DEFAULT_LOYALTY_SETTINGS;
    try {
      const setRes = await client.query(
        `SELECT is_enabled, points_per_amount, point_value_bdt, min_redeem_points, max_redeem_pct
         FROM sales.loyalty_settings WHERE tenant_uuid = $1 AND business_uuid = $2 LIMIT 1`,
        [tenantUuid, businessUuid],
      );
      if (setRes.rows[0]) settings = setRes.rows[0];
    } catch (err) {
      if (isMissingTable(err)) {
        if (wantRedeem > 0) throw migMissing();
        return empty;
      }
      throw err;
    }

    if (wantRedeem <= 0 && !settings.is_enabled) return empty;

    const custRes = await client.query(
      `SELECT tc.user_uuid, COALESCE(c.loyalty_points, 0)::int AS loyalty_points
       FROM sales.tenant_customers tc
       JOIN sales.customers c ON c.user_uuid = tc.user_uuid
       WHERE tc.tenant_uuid = $1 AND tc.business_uuid = $2 AND tc.user_uuid = $3
       FOR UPDATE OF c`,
      [tenantUuid, businessUuid, customerUuid],
    );
    const cust = custRes.rows[0];
    if (!cust) {
      if (wantRedeem > 0) throw fail(404, 'গ্রাহক পাওয়া যায়নি');
      return empty;
    }

    let balance = Number(cust.loyalty_points || 0);
    let redeemed = 0;
    let redeemDiscount = 0;
    const cleanOrder = orderUuid && SecurityUtils.isValidUUID(String(orderUuid)) ? orderUuid : null;

    if (wantRedeem > 0) {
      const plan = planRedemption(settings, {
        availablePoints: balance,
        points: wantRedeem,
        orderTotal: orderSubtotal > 0 ? orderSubtotal : orderTotal,
      });
      balance -= plan.points;
      redeemed = plan.points;
      redeemDiscount = plan.discount_amount;
      await client.query(
        `INSERT INTO sales.loyalty_transactions
           (tenant_uuid, business_uuid, customer_uuid, order_uuid, tx_type, points, balance_after, notes, created_by_uuid)
         VALUES ($1,$2,$3,$4,'redeem',$5,$6,$7,$8)`,
        [tenantUuid, businessUuid, customerUuid, cleanOrder, -plan.points, balance, 'POS রিডিম', userId || null],
      );
    }

    const earned = computeEarnedPoints(settings, orderTotal);
    if (earned > 0) {
      balance += earned;
      await client.query(
        `INSERT INTO sales.loyalty_transactions
           (tenant_uuid, business_uuid, customer_uuid, order_uuid, tx_type, points, balance_after, notes, created_by_uuid)
         VALUES ($1,$2,$3,$4,'earn',$5,$6,$7,$8)`,
        [tenantUuid, businessUuid, customerUuid, cleanOrder, earned, balance, 'POS বিক্রয় থেকে অর্জিত', userId || null],
      );
    }

    if (redeemed > 0 || earned > 0) {
      await client.query(
        `UPDATE sales.customers SET loyalty_points = $1, updated_at = CURRENT_TIMESTAMP
         WHERE user_uuid = $2`,
        [balance, customerUuid],
      );
    }

    return {
      redeemed_points: redeemed,
      redeem_discount: redeemDiscount,
      earned_points: earned,
      balance_after: balance,
    };
  }
}

module.exports = PromotionModel;
