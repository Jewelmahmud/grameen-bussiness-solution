const SecurityUtils = require('../utils/security');
const { isIsoDate, todayInDhaka } = require('../warranty/warrantyRules');

const PROMO_TYPES = Object.freeze(['percentage', 'fixed', 'coupon', 'voucher']);

const DEFAULT_LOYALTY_SETTINGS = Object.freeze({
  is_enabled: false,
  points_per_amount: 100,
  point_value_bdt: 1,
  min_redeem_points: 50,
  max_redeem_pct: 50,
});

const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const bad = (message) => Object.assign(new Error(message), { statusCode: 400 });

/** Validate and normalize a promotion / coupon / voucher definition. */
function planPromotion(data = {}) {
  const code = String(data.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!code || code.length < 2 || code.length > 50) {
    throw bad('সঠিক প্রোমো কোড দিন (অক্ষর বা সংখ্যা, ২–৫০ অক্ষর)');
  }
  const name = SecurityUtils.sanitizeString(String(data.name || ''), { maxLength: 150 });
  if (!name) throw bad('প্রোমোশনের নাম দিন');

  const promoType = String(data.promo_type || 'percentage').toLowerCase();
  if (!PROMO_TYPES.includes(promoType)) {
    throw bad('অবৈধ প্রোমো ধরন (percentage / fixed / coupon / voucher)');
  }

  const discountValue = round2(data.discount_value);
  if (!Number.isFinite(discountValue) || discountValue <= 0) {
    throw bad('ছাড়ের পরিমাণ শূন্যের চেয়ে বেশি হতে হবে');
  }
  if (promoType === 'percentage' && discountValue > 100) {
    throw bad('শতাংশ ছাড় ১০০% এর বেশি হতে পারবে না');
  }

  const minOrderAmount = round2(data.min_order_amount ?? 0);
  if (!Number.isFinite(minOrderAmount) || minOrderAmount < 0) {
    throw bad('ন্যূনতম অর্ডার শূন্য বা তার বেশি হতে হবে');
  }

  const maxDiscount = data.max_discount_amount !== undefined && data.max_discount_amount !== null && data.max_discount_amount !== ''
    ? round2(data.max_discount_amount) : null;
  if (maxDiscount !== null && (!Number.isFinite(maxDiscount) || maxDiscount < 0)) {
    throw bad('সর্বোচ্চ ছাড় শূন্য বা তার বেশি হতে হবে');
  }

  const usageLimit = data.usage_limit !== undefined && data.usage_limit !== null && data.usage_limit !== ''
    ? Number(data.usage_limit) : null;
  if (usageLimit !== null && (!Number.isInteger(usageLimit) || usageLimit < 1)) {
    throw bad('ব্যবহারের সীমা ১ বা তার বেশি পূর্ণসংখ্যা হতে হবে');
  }

  const validFrom = data.valid_from || null;
  const validUntil = data.valid_until || null;
  if (validFrom && !isIsoDate(String(validFrom))) throw bad('শুরুর তারিখ সঠিক নয়');
  if (validUntil && !isIsoDate(String(validUntil))) throw bad('শেষ তারিখ সঠিক নয়');
  if (validFrom && validUntil && validUntil < validFrom) {
    throw bad('শেষ তারিখ শুরুর তারিখের আগে হতে পারবে না');
  }

  return {
    code,
    name,
    promo_type: promoType,
    discount_value: discountValue,
    min_order_amount: minOrderAmount,
    max_discount_amount: maxDiscount,
    usage_limit: usageLimit,
    valid_from: validFrom,
    valid_until: validUntil,
    is_active: data.is_active !== false,
    notes: data.notes ? SecurityUtils.sanitizeString(String(data.notes), { maxLength: 500 }) : null,
  };
}

/** Validate a stored promotion against orderTotal and current Dhaka date, returning computed discount. */
function evaluatePromoCode(promo, { orderTotal, today = todayInDhaka() } = {}) {
  if (!promo || promo.is_active === false) {
    throw bad('এই প্রোমো কোডটি বর্তমানে সক্রিয় নয়');
  }
  const total = round2(orderTotal);
  if (!Number.isFinite(total) || total <= 0) {
    throw bad('সঠিক অর্ডার পরিমাণ দিন');
  }
  const minOrder = round2(promo.min_order_amount || 0);
  if (total < minOrder) {
    throw bad(`এই কোডের জন্য ন্যূনতম অর্ডার ৳${minOrder} হতে হবে`);
  }
  if (promo.valid_from && today < String(promo.valid_from).slice(0, 10)) {
    throw bad('এই প্রোমো কোডের সময় এখনো শুরু হয়নি');
  }
  if (promo.valid_until && today > String(promo.valid_until).slice(0, 10)) {
    throw bad('এই প্রোমো কোডের মেয়াদ শেষ হয়ে গেছে');
  }
  if (promo.usage_limit !== null && promo.usage_limit !== undefined
      && Number(promo.usage_count || 0) >= Number(promo.usage_limit)) {
    throw bad('এই প্রোমো কোড ব্যবহারের সীমা পূর্ণ হয়েছে');
  }

  const value = round2(promo.discount_value);
  let discount = promo.promo_type === 'percentage'
    ? round2((total * value) / 100)
    : value;

  if (promo.max_discount_amount !== null && promo.max_discount_amount !== undefined) {
    discount = Math.min(discount, round2(promo.max_discount_amount));
  }
  discount = Math.min(discount, total);

  return {
    promotion_uuid: promo.promotion_uuid || null,
    code: promo.code,
    name: promo.name || promo.code,
    promo_type: promo.promo_type,
    discount_amount: round2(discount),
    final_total: round2(total - discount),
  };
}

function planLoyaltySettings(data = {}) {
  const perAmt = round2(data.points_per_amount ?? DEFAULT_LOYALTY_SETTINGS.points_per_amount);
  const ptVal = round2(data.point_value_bdt ?? DEFAULT_LOYALTY_SETTINGS.point_value_bdt);
  const minRedeem = Number(data.min_redeem_points ?? DEFAULT_LOYALTY_SETTINGS.min_redeem_points);
  const maxPct = round2(data.max_redeem_pct ?? DEFAULT_LOYALTY_SETTINGS.max_redeem_pct);
  if (!Number.isFinite(perAmt) || perAmt <= 0) throw bad('পয়েন্ট অর্জনের টাকার পরিমাণ শূন্যের বেশি হতে হবে');
  if (!Number.isFinite(ptVal) || ptVal <= 0) throw bad('প্রতি পয়েন্টের মূল্য শূন্যের বেশি হতে হবে');
  if (!Number.isInteger(minRedeem) || minRedeem < 0) throw bad('সর্বনিম্ন রিডিম পয়েন্ট সঠিক নয়');
  if (!Number.isFinite(maxPct) || maxPct <= 0 || maxPct > 100) throw bad('সর্বোচ্চ রিডিম শতাংশ ১–১০০ এর মধ্যে দিন');
  return {
    is_enabled: Boolean(data.is_enabled),
    points_per_amount: perAmt,
    point_value_bdt: ptVal,
    min_redeem_points: minRedeem,
    max_redeem_pct: maxPct,
  };
}

function computeEarnedPoints(settings, orderTotal) {
  if (!settings || !settings.is_enabled) return 0;
  const perAmt = Number(settings.points_per_amount || 0);
  const total = Number(orderTotal || 0);
  if (perAmt <= 0 || total <= 0) return 0;
  return Math.floor(total / perAmt);
}

function planRedemption(settings, { availablePoints = 0, points, orderTotal } = {}) {
  const cfg = { ...DEFAULT_LOYALTY_SETTINGS, ...(settings || {}) };
  if (!cfg.is_enabled) throw bad('লয়ালটি পয়েন্ট প্রোগ্রাম বর্তমানে বন্ধ আছে');

  const pts = Number(points);
  if (!Number.isInteger(pts) || pts <= 0) throw bad('সঠিক পয়েন্ট সংখ্যা দিন');
  if (pts < Number(cfg.min_redeem_points || 0)) {
    throw bad(`সর্বনিম্ন ${cfg.min_redeem_points} পয়েন্ট রিডিম করা যাবে`);
  }
  if (pts > Number(availablePoints || 0)) {
    throw bad('গ্রাহকের পর্যাপ্ত লয়ালটি পয়েন্ট নেই');
  }

  const discount = round2(pts * Number(cfg.point_value_bdt || 1));
  if (orderTotal !== undefined && orderTotal !== null && orderTotal !== '') {
    const total = round2(orderTotal);
    const cap = round2((total * Number(cfg.max_redeem_pct || 100)) / 100);
    if (discount > cap) {
      throw bad(`এই বিলের সর্বোচ্চ ${cfg.max_redeem_pct}% পর্যন্ত পয়েন্ট রিডিম করা যাবে`);
    }
  }

  return {
    points: pts,
    discount_amount: discount,
    balance_after: Number(availablePoints) - pts,
  };
}

module.exports = {
  PROMO_TYPES,
  DEFAULT_LOYALTY_SETTINGS,
  planPromotion,
  evaluatePromoCode,
  planLoyaltySettings,
  computeEarnedPoints,
  planRedemption,
};
