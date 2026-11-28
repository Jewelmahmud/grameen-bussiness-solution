/**
 * POS hardware catalog (bundles + single components) and order helpers for the landing page.
 */

export const formatBdt = (amount, lang = 'bn') =>
  `৳${Number(amount || 0).toLocaleString(lang === 'en' ? 'en-US' : 'bn-BD')}`;

export const HARDWARE_BUNDLES = [
  {
    id: 'peripheral-kit',
    kind: 'package',
    badge: 'জনপ্রিয় প্যাকেজ',
    name: 'POS পেরিফেরাল কিট (প্রিন্টার + স্ক্যানার + ক্যাশ ড্রয়ার)',
    subtitle: 'যাদের দোকানে কম্পিউটার বা ল্যাপটপ আগে থেকেই আছে',
    image: '/images/hardware/peripheral-kit.jpg',
    price: 11500,
    regularPrice: 11700,
    warranty: '১ বছরের ওয়ারেন্টি (প্রিন্টার ও স্ক্যানার)',
    includes: [
      'Rongta RP335 80mm থার্মাল POS প্রিন্টার (অটো-কাটার)',
      'Sunlux XL-6500 1D USB বারকোড স্ক্যানার',
      'Rongta RT335 মিনি ক্যাশ ড্রয়ার (RJ11 অটো-ওপেন)',
      'ফ্রি Grameen POS ড্রাইভার ও সেটআপ গাইড',
    ],
  },
  {
    id: 'full-counter',
    kind: 'package',
    badge: 'সম্পূর্ণ কাউন্টার সেটআপ',
    name: 'ফুল কাউন্টার প্যাকেজ (RPBC-01 — পিসি সহ)',
    subtitle: 'সম্পূর্ণ নতুন দোকানের জন্য রেডি-টু-বিল কাউন্টার সেটআপ',
    image: '/images/hardware/full-counter.jpg',
    price: 109000,
    regularPrice: null,
    warranty: 'অফিশিয়াল ব্র্যান্ড ওয়ারেন্টি ও রিমোট সেটআপ সাপোর্ট',
    includes: [
      'ফুল সেট ব্র্যান্ড ডেস্কটপ পিসি (Intel Core i3 12th Gen + মনিটর)',
      'Rongta RP335 80mm থার্মাল প্রিন্টার + Sunlux XL-6500 স্ক্যানার',
      'Rongta RT335 ক্যাশ ড্রয়ার (অটো-কিক RJ11 কানেকশন)',
      'Grameen Desktop POS প্রি-ইনস্টলড ও পরীক্ষিত',
    ],
  },
];

export const HARDWARE_COMPONENTS = [
  {
    id: 'thermal-printer',
    kind: 'component',
    category: 'থার্মাল প্রিন্টার',
    name: 'Rongta RP335 80mm থার্মাল POS প্রিন্টার',
    image: '/images/hardware/thermal-printer.jpg',
    price: 5500,
    warranty: '১ বছরের ওয়ারেন্টি',
    specs: [
      '80mm থার্মাল পেপার · 200–250 mm/sec দ্রুত প্রিন্ট',
      'অটো-কাটার ও USB প্লাগ-অ্যান্ড-প্লে (কালি লাগে না)',
      'Windows, macOS ও Linux CUPS সাপোর্ট',
    ],
  },
  {
    id: 'barcode-scanner',
    kind: 'component',
    category: 'বারকোড স্ক্যানার',
    name: 'Sunlux XL-6500 1D বারকোড স্ক্যানার',
    image: '/images/hardware/barcode-scanner.jpg',
    price: 2300,
    warranty: '১ বছরের ওয়ারেন্টি',
    specs: [
      '300 scans/sec দ্রুত 650nm লেজার স্ক্যানিং',
      'USB কেবলসহ প্লাগ-অ্যান্ড-প্লে (HID / Virtual COM)',
      'হালকা দাগ বা কম কনট্রাস্টের বারকোডও সহজে পড়ে',
    ],
  },
  {
    id: 'cash-drawer',
    kind: 'component',
    category: 'ক্যাশ ড্রয়ার',
    name: 'Rongta RT335 মিনি ক্যাশ ড্রয়ার',
    image: '/images/hardware/cash-drawer.jpg',
    price: 3900,
    warranty: 'মজবুত স্টিল বডি · ১M সাইকেল টেস্টেড',
    specs: [
      '৪টি নোট ও খোলারযোগ্য কয়েন কম্পার্টমেন্ট',
      'RJ11/RJ12 ইন্টারফেস — রসিদ প্রিন্ট হলেই অটো খুলবে',
      '৩-পজিশন সিকিউরিটি লক ও চেক স্লট',
    ],
  },
];

export const ALL_HARDWARE_ITEMS = [...HARDWARE_BUNDLES, ...HARDWARE_COMPONENTS];

export function buildHardwareWhatsAppUrl({
  item,
  quantity = 1,
  customerName = '',
  shopName = '',
  phone = '',
  address = '',
}) {
  const whatsappNumber = process.env.REACT_APP_HARDWARE_WHATSAPP || '8801700000000';
  const qty = Math.max(1, Number(quantity) || 1);
  const total = (item?.price || 0) * qty;

  const lines = [
    'আসসালামু আলাইকুম, আমি Grameen Business POS হার্ডওয়্যার অর্ডার করতে চাই:',
    `পণ্য: ${item?.name || ''}`,
    `পরিমাণ: ${qty} টি`,
    `মোট মূল্য: ${formatBdt(total)}`,
    customerName ? `নাম: ${customerName}` : null,
    shopName ? `দোকান: ${shopName}` : null,
    phone ? `মোবাইল: ${phone}` : null,
    address ? `ঠিকানা: ${address}` : null,
  ].filter(Boolean);

  return `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(lines.join('\n'))}`;
}
