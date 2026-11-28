export const MARKETPLACE_STATUS_LABELS = {
  draft: 'ড্রাফট',
  pending_review: 'পর্যালোচনাধীন',
  approved: 'লাইভ',
  paused: 'বিরতিতে',
  rejected: 'প্রত্যাখ্যাত',
  suspended: 'স্থগিত',
  unpublished: 'অপ্রকাশিত',
};

export const MARKETPLACE_STATUS_COLORS = {
  draft: 'default',
  pending_review: 'warning',
  approved: 'success',
  paused: 'info',
  rejected: 'error',
  suspended: 'error',
};

export const STOCK_MODE_LABELS = {
  live: 'লাইভ স্টক (বাফার সহ)',
  fixed: 'নির্দিষ্ট অনলাইন স্টক',
  unlimited: 'সীমাহীন',
};

export function statusLabel(status) {
  return MARKETPLACE_STATUS_LABELS[status] || status || 'ড্রাফট';
}

export function statusColor(status) {
  return MARKETPLACE_STATUS_COLORS[status] || 'default';
}

export function normalizeSellerProduct(row = {}) {
  const cfg = row.marketplace_config || {};
  return {
    product_uuid: row.product_uuid,
    name: row.name || '',
    sku: row.sku || '',
    primary_image_url: row.primary_image_url || '',
    selling_price: Number(row.selling_price) || 0,
    online_price: row.online_price != null ? Number(row.online_price) : null,
    effective_price: row.effective_price != null
      ? Number(row.effective_price)
      : (row.online_price != null ? Number(row.online_price) : (Number(row.selling_price) || 0)),
    online_description: row.online_description || '',
    is_marketplace_enabled: Boolean(row.is_marketplace_enabled),
    marketplace_status: row.marketplace_status || 'draft',
    live_stock: Number(row.live_stock) || 0,
    online_stock: Number(row.online_stock) || 0,
    stock_mode: cfg.stock_mode || 'live',
    stock_buffer: Number(cfg.stock_buffer) || 0,
    fixed_stock: Number(cfg.fixed_stock) || 0,
    rejection_reason: cfg.rejection_reason || '',
  };
}

export function buildListingUpdatePayload(form = {}, action = 'save_draft') {
  const payload = {
    action,
    stock_mode: form.stock_mode || 'live',
    stock_buffer: Number(form.stock_buffer) || 0,
    fixed_stock: Number(form.fixed_stock) || 0,
    online_description: (form.online_description || '').trim(),
  };
  if (form.online_price !== '' && form.online_price !== null && form.online_price !== undefined) {
    payload.online_price = Number(form.online_price);
  } else {
    payload.online_price = null;
  }
  return payload;
}

export function summarizeSellerProducts(items = []) {
  return items.reduce(
    (acc, item) => {
      acc.total += 1;
      if (item.is_marketplace_enabled && item.marketplace_status === 'approved') acc.live += 1;
      if (item.is_marketplace_enabled && item.marketplace_status === 'pending_review') acc.pending += 1;
      if (!item.is_marketplace_enabled || item.marketplace_status === 'draft') acc.draft += 1;
      return acc;
    },
    { total: 0, live: 0, pending: 0, draft: 0 },
  );
}

export const KYC_STATUS_LABELS = {
  new: 'নতুন / জমা হয়নি',
  pending_verification: 'যাচাই চলছে',
  verified: 'যাচাইকৃত',
  suspended: 'স্থগিত',
};

export const KYC_STATUS_COLORS = {
  new: 'default',
  pending_verification: 'warning',
  verified: 'success',
  suspended: 'error',
};

export const PAYOUT_METHOD_LABELS = {
  bkash: 'বিকাশ (bKash)',
  nagad: 'নগদ (Nagad)',
  rocket: 'রকেট (Rocket)',
  bank: 'ব্যাংক অ্যাকাউন্ট',
};

export const PAYOUT_SCHEDULE_LABELS = {
  weekly: 'সাপ্তাহিক (৭ দিন)',
  biweekly: 'পাক্ষিক (১৫ দিন)',
  monthly: 'মাসিক (৩০ দিন)',
};

export function normalizeVendorKyc(row = {}) {
  return {
    business_uuid: row.business_uuid || '',
    business_name: row.business_name || '',
    nid_number: row.nid_number || '',
    trade_license: row.trade_license || '',
    tin_number: row.tin_number || '',
    payout_method: row.payout_method || 'bkash',
    payout_account: row.payout_account || '',
    payout_account_name: row.payout_account_name || '',
    payout_bank_name: row.payout_bank_name || '',
    payout_schedule: row.payout_schedule || 'weekly',
    verification_status: row.verification_status || 'new',
    rejection_reason: row.rejection_reason || '',
    submitted_at: row.submitted_at || null,
    reviewed_at: row.reviewed_at || null,
    migration_pending: Boolean(row.migration_pending),
  };
}

export function buildKycPayload(form = {}) {
  return {
    nid_number: String(form.nid_number || '').trim(),
    trade_license: String(form.trade_license || '').trim(),
    tin_number: String(form.tin_number || '').trim(),
    payout_method: form.payout_method || 'bkash',
    payout_account: String(form.payout_account || '').trim(),
    payout_account_name: String(form.payout_account_name || '').trim(),
    payout_bank_name: form.payout_method === 'bank' ? String(form.payout_bank_name || '').trim() : '',
    payout_schedule: form.payout_schedule || 'weekly',
  };
}

export const FULFILLMENT_LABELS = {
  placed: 'নতুন অর্ডার',
  packed: 'প্যাক করা হয়েছে',
  shipped: 'পাঠানো হয়েছে',
  delivered: 'ডেলিভারি সম্পন্ন',
  cancelled: 'বাতিল',
};

export const FULFILLMENT_COLORS = {
  placed: 'warning',
  packed: 'info',
  shipped: 'primary',
  delivered: 'success',
  cancelled: 'error',
};

export const NEXT_FULFILLMENT_ACTION = {
  placed: { next: 'packed', label: 'প্যাক করুন' },
  packed: { next: 'shipped', label: 'শিপ করুন' },
  shipped: { next: 'delivered', label: 'ডেলিভারি সম্পন্ন' },
};
