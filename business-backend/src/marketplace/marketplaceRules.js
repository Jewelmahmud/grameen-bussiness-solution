const STOCK_MODES = ['live', 'fixed', 'unlimited'];
const LISTING_STATUSES = ['draft', 'pending_review', 'approved', 'paused', 'rejected', 'suspended'];
const SELLER_ACTIONS = ['save_draft', 'submit', 'pause', 'unpublish'];
const MODERATION_ACTIONS = ['approve', 'reject', 'suspend'];
const PAYOUT_METHODS = ['bkash', 'nagad', 'rocket', 'bank'];
const PAYOUT_SCHEDULES = ['weekly', 'biweekly', 'monthly'];
const KYC_STATUSES = ['new', 'pending_verification', 'verified', 'suspended'];
const KYC_REVIEW_ACTIONS = ['verify', 'reject', 'suspend'];

function createValidationError(message) {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
}

/**
 * Compute available marketplace stock from live warehouse quantity and marketplace config.
 */
function computeOnlineStock(liveQty, mpConfig) {
  const live = Math.max(0, Number(liveQty) || 0);
  const cfg = mpConfig && typeof mpConfig === 'object' ? mpConfig : {};
  const mode = STOCK_MODES.includes(cfg.stock_mode) ? cfg.stock_mode : 'live';

  if (mode === 'unlimited') return 999999;
  if (mode === 'fixed') {
    const fixed = Number(cfg.fixed_stock);
    return Number.isFinite(fixed) && fixed >= 0 ? Math.floor(fixed) : 0;
  }
  const buffer = Number(cfg.stock_buffer);
  const safeBuffer = Number.isFinite(buffer) && buffer >= 0 ? Math.floor(buffer) : 0;
  return Math.max(0, live - safeBuffer);
}

/**
 * Validate and plan a seller's marketplace listing update for a product.
 */
function planListingUpdate(product, input = {}) {
  const existingAttr = (product?.attributes && typeof product.attributes === 'object') ? product.attributes : {};
  const prevMp = (existingAttr.marketplace && typeof existingAttr.marketplace === 'object') ? existingAttr.marketplace : {};

  let onlinePrice = product?.online_price != null ? Number(product.online_price) : null;
  if (input.online_price !== undefined) {
    if (input.online_price === null || input.online_price === '') {
      onlinePrice = null;
    } else {
      const parsed = Number(input.online_price);
      if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 999999999) {
        throw createValidationError('অনলাইন মূল্য অবশ্যই ০-এর বেশি এবং ৯৯,৯৯,৯৯,৯৯৯-এর মধ্যে হতে হবে');
      }
      onlinePrice = Math.round(parsed * 100) / 100;
    }
  }

  const stockMode = input.stock_mode !== undefined ? String(input.stock_mode) : (prevMp.stock_mode || 'live');
  if (!STOCK_MODES.includes(stockMode)) {
    throw createValidationError('অবৈধ স্টক মোড (live, fixed, বা unlimited হতে হবে)');
  }

  let stockBuffer = prevMp.stock_buffer != null ? Number(prevMp.stock_buffer) : 0;
  if (input.stock_buffer !== undefined) {
    const parsedBuf = Number(input.stock_buffer);
    if (!Number.isInteger(parsedBuf) || parsedBuf < 0 || parsedBuf > 999999) {
      throw createValidationError('স্টক বাফার অবশ্যই ০ বা তার বেশি পূর্ণসংখ্যা হতে হবে');
    }
    stockBuffer = parsedBuf;
  }

  let fixedStock = prevMp.fixed_stock != null ? Number(prevMp.fixed_stock) : 0;
  if (input.fixed_stock !== undefined) {
    const parsedFixed = Number(input.fixed_stock);
    if (!Number.isInteger(parsedFixed) || parsedFixed < 0 || parsedFixed > 999999) {
      throw createValidationError('নির্দিষ্ট স্টক অবশ্যই ০ বা তার বেশি পূর্ণসংখ্যা হতে হবে');
    }
    fixedStock = parsedFixed;
  }

  const onlineDescription = input.online_description !== undefined
    ? (input.online_description ? String(input.online_description).trim() : null)
    : (product?.online_description ?? null);

  let isMarketplaceEnabled = Boolean(product?.is_marketplace_enabled);
  let marketplaceStatus = product?.marketplace_status || 'draft';

  if (input.action !== undefined) {
    const action = String(input.action);
    if (!SELLER_ACTIONS.includes(action)) {
      throw createValidationError('অবৈধ অ্যাকশন (save_draft, submit, pause, বা unpublish হতে হবে)');
    }
    if (action === 'save_draft') {
      isMarketplaceEnabled = true;
      marketplaceStatus = 'draft';
    } else if (action === 'submit') {
      isMarketplaceEnabled = true;
      marketplaceStatus = 'pending_review';
    } else if (action === 'pause') {
      isMarketplaceEnabled = true;
      marketplaceStatus = 'paused';
    } else if (action === 'unpublish') {
      isMarketplaceEnabled = false;
      marketplaceStatus = 'draft';
    }
  }

  const mpConfig = {
    ...prevMp,
    stock_mode: stockMode,
    stock_buffer: stockBuffer,
    fixed_stock: fixedStock,
    rejection_reason: input.action === 'submit' ? null : (prevMp.rejection_reason ?? null),
    updated_at: new Date().toISOString(),
  };

  return {
    isMarketplaceEnabled,
    marketplaceStatus,
    onlinePrice,
    onlineDescription,
    mpConfig,
    mergedAttributes: { ...existingAttr, marketplace: mpConfig },
  };
}

/**
 * Validate admin moderation action on a marketplace listing.
 */
function planModeration(input = {}) {
  const action = String(input.action || '');
  if (!MODERATION_ACTIONS.includes(action)) {
    throw createValidationError('অবৈধ মডারেশন অ্যাকশন (approve, reject, বা suspend হতে হবে)');
  }
  const reason = input.reason ? String(input.reason).trim() : '';
  if ((action === 'reject' || action === 'suspend') && !reason) {
    throw createValidationError('প্রত্যাখ্যান বা স্থগিত করার কারণ উল্লেখ করুন');
  }
  if (action === 'approve') {
    return { marketplaceStatus: 'approved', rejectionReason: null };
  }
  return {
    marketplaceStatus: action === 'reject' ? 'rejected' : 'suspended',
    rejectionReason: reason,
  };
}

/**
 * Validate vendor KYC & payout account submission (S9).
 */
function planKycSubmission(input = {}) {
  const nidDigits = String(input.nid_number || '').replace(/[\s-]/g, '');
  if (!/^(?:\d{10}|\d{13}|\d{17})$/.test(nidDigits)) {
    throw createValidationError('সঠিক NID নম্বর দিন (১০, ১৩ বা ১৭ সংখ্যার)');
  }

  const payoutMethod = String(input.payout_method || '').toLowerCase();
  if (!PAYOUT_METHODS.includes(payoutMethod)) {
    throw createValidationError('অবৈধ পেআউট মাধ্যম (bkash, nagad, rocket, বা bank হতে হবে)');
  }

  const payoutAccount = String(input.payout_account || '').trim();
  if (payoutMethod === 'bank') {
    if (payoutAccount.length < 6 || payoutAccount.length > 60) {
      throw createValidationError('সঠিক ব্যাংক অ্যাকাউন্ট নম্বর দিন');
    }
    const bankName = String(input.payout_bank_name || '').trim();
    if (!bankName) {
      throw createValidationError('ব্যাংকের নাম উল্লেখ করুন');
    }
  } else {
    const mobile = payoutAccount.replace(/[\s-]/g, '');
    if (!/^01[3-9]\d{8}$/.test(mobile)) {
      throw createValidationError('সঠিক বাংলাদেশি মোবাইল নম্বর দিন (01XXXXXXXXX)');
    }
  }

  const payoutSchedule = input.payout_schedule ? String(input.payout_schedule).toLowerCase() : 'weekly';
  if (!PAYOUT_SCHEDULES.includes(payoutSchedule)) {
    throw createValidationError('অবৈধ পেআউট সময়সূচী (weekly, biweekly, বা monthly হতে হবে)');
  }

  return {
    nidNumber: nidDigits,
    tradeLicense: input.trade_license ? String(input.trade_license).trim().slice(0, 100) : null,
    tinNumber: input.tin_number ? String(input.tin_number).trim().slice(0, 50) : null,
    payoutMethod,
    payoutAccount: payoutMethod === 'bank' ? payoutAccount : payoutAccount.replace(/[\s-]/g, ''),
    payoutAccountName: input.payout_account_name ? String(input.payout_account_name).trim().slice(0, 150) : null,
    payoutBankName: payoutMethod === 'bank' ? String(input.payout_bank_name || '').trim().slice(0, 150) : null,
    payoutSchedule,
  };
}

/**
 * Validate admin KYC review action (S9).
 */
function planKycReview(input = {}) {
  const action = String(input.action || '');
  if (!KYC_REVIEW_ACTIONS.includes(action)) {
    throw createValidationError('অবৈধ KYC রিভিউ অ্যাকশন (verify, reject, বা suspend হতে হবে)');
  }
  const reason = input.reason ? String(input.reason).trim() : '';
  if ((action === 'reject' || action === 'suspend') && !reason) {
    throw createValidationError('প্রত্যাখ্যান বা স্থগিত করার কারণ উল্লেখ করুন');
  }
  if (action === 'verify') {
    return { verificationStatus: 'verified', rejectionReason: null };
  }
  return {
    verificationStatus: action === 'reject' ? 'new' : 'suspended',
    rejectionReason: reason,
  };
}

function planReviewSubmission(input = {}) {
  const rating = Number(input.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw createValidationError('রেটিং অবশ্যই ১ থেকে ৫-এর মধ্যে পূর্ণসংখ্যা হতে হবে');
  }
  const comment = input.comment ? String(input.comment).trim().slice(0, 500) : '';
  const reviewerName = input.reviewer_name ? String(input.reviewer_name).trim().slice(0, 80) : 'ক্রেতা';
  return {
    rating,
    comment,
    reviewer_name: reviewerName || 'ক্রেতা',
  };
}

function summarizeReviews(reviews = []) {
  const list = Array.isArray(reviews) ? reviews : [];
  if (list.length === 0) return { average_rating: 0, review_count: 0 };
  const sum = list.reduce((acc, r) => acc + (Number(r.rating) || 0), 0);
  return {
    average_rating: Math.round((sum / list.length) * 10) / 10,
    review_count: list.length,
  };
}

module.exports = {
  STOCK_MODES,
  LISTING_STATUSES,
  SELLER_ACTIONS,
  MODERATION_ACTIONS,
  PAYOUT_METHODS,
  PAYOUT_SCHEDULES,
  KYC_STATUSES,
  KYC_REVIEW_ACTIONS,
  computeOnlineStock,
  planListingUpdate,
  planModeration,
  planKycSubmission,
  planKycReview,
  planReviewSubmission,
  summarizeReviews,
};
