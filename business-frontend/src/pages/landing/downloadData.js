/**
 * OS detection & download metadata for Grameen Desktop POS and Grameen Business Solution Mobile App.
 */

export const DESKTOP_OS_ORDER = ['windows', 'macos', 'linux'];

export const DESKTOP_POS_OPTIONS = {
  windows: {
    id: 'windows',
    name: 'Windows',
    shortLabel: 'Windows',
    ctaLabel: 'Windows-এর জন্য ডাউনলোড (.exe)',
    fileName: 'GrameenPOS-Setup-x64.exe',
    format: '.exe ইনস্টলার (64-bit)',
    version: 'v1.0.0',
    requirements: 'Windows 10 বা ১১ (64-bit) · .NET 8 অন্তর্ভুক্ত',
    downloadUrl:
      process.env.REACT_APP_POS_DOWNLOAD_WINDOWS ||
      'https://downloads.grameenbazaar.com/pos/windows/GrameenPOS-Setup-x64.exe',
    notes: [
      'থার্মাল রসিদ প্রিন্টার (58mm/80mm) ও ক্যাশ ড্রয়ার প্লাগ-অ্যান্ড-প্লে',
      'ইন্টারনেট ছাড়াই অফলাইন বিলিং ও অটো সিঙ্ক',
      'বারকোড স্ক্যানার ও সিরিয়াল/IMEI সাপোর্ট',
    ],
  },
  macos: {
    id: 'macos',
    name: 'macOS',
    shortLabel: 'macOS',
    ctaLabel: 'macOS-এর জন্য ডাউনলোড (.dmg)',
    fileName: 'GrameenPOS-Universal.dmg',
    format: '.dmg (Apple Silicon ও Intel)',
    version: 'v1.0.0',
    requirements: 'macOS 12 Monterey বা তার পরের সংস্করণ',
    downloadUrl:
      process.env.REACT_APP_POS_DOWNLOAD_MACOS ||
      'https://downloads.grameenbazaar.com/pos/macos/GrameenPOS-Universal.dmg',
    notes: [
      'Apple Silicon (M1–M4) ও Intel Mac-এ নেটিভ পারফরম্যান্স',
      'অফলাইন POS কিউ ও স্বয়ংক্রিয় ব্যাকআপ',
      'USB ও নেটওয়ার্ক থার্মাল প্রিন্টার সাপোর্ট',
    ],
  },
  linux: {
    id: 'linux',
    name: 'Linux',
    shortLabel: 'Linux',
    ctaLabel: 'Linux-এর জন্য ডাউনলোড (.AppImage)',
    fileName: 'GrameenPOS-x86_64.AppImage',
    format: '.AppImage / .deb (64-bit)',
    version: 'v1.0.0',
    requirements: 'Ubuntu 20.04+ বা সমমানের 64-bit Linux',
    downloadUrl:
      process.env.REACT_APP_POS_DOWNLOAD_LINUX ||
      'https://downloads.grameenbazaar.com/pos/linux/GrameenPOS-x86_64.AppImage',
    notes: [
      'হালকা ও দ্রুত — পুরনো কাউন্টার পিসিতেও মসৃণ চলে',
      'অফলাইন SQLite লোকাল স্টোরেজ ও অটো-সিঙ্ক',
      'ESC/POS USB প্রিন্টার ও বারকোড স্ক্যানার সাপোর্ট',
    ],
  },
};

export const MOBILE_APP_STORES = {
  googlePlay: {
    id: 'googlePlay',
    storeName: 'Google Play Store',
    badgeSubtext: 'GET IT ON',
    badgeTitle: 'Google Play',
    platform: 'Android 8.0+',
    description: 'অ্যান্ড্রয়েড ফোনে বিক্রি, স্টক চেক, বাকি হিসাব ও ব্লুটুথ প্রিন্টার রসিদ।',
    url:
      process.env.REACT_APP_PLAY_STORE_URL ||
      'https://play.google.com/store/apps/details?id=com.grameenbazaar.business',
  },
  appleAppStore: {
    id: 'appleAppStore',
    storeName: 'Apple App Store',
    badgeSubtext: 'Download on the',
    badgeTitle: 'App Store',
    platform: 'iOS 14.0+ (iPhone ও iPad)',
    description: 'যেকোনো জায়গা থেকে রিয়েল-টাইম বিক্রি, রিপোর্ট ও ব্যবসার অবস্থা দেখুন।',
    url:
      process.env.REACT_APP_APP_STORE_URL ||
      'https://apps.apple.com/app/grameen-business-solution/id0000000000',
  },
};

/**
 * Auto-detects desktop OS ('windows' | 'macos' | 'linux') from browser navigator.
 * Falls back to 'windows' when OS cannot be determined.
 */
export function detectDesktopOS(navigatorObj = typeof navigator !== 'undefined' ? navigator : undefined) {
  if (!navigatorObj) return 'windows';

  const uaPlatform = (navigatorObj.userAgentData && navigatorObj.userAgentData.platform) || '';
  const platform = navigatorObj.platform || '';
  const userAgent = navigatorObj.userAgent || '';
  const combined = `${uaPlatform} ${platform} ${userAgent}`.toLowerCase();

  if (combined.includes('win')) return 'windows';
  if (combined.includes('mac') || combined.includes('darwin')) return 'macos';
  if (combined.includes('linux') && !combined.includes('android')) return 'linux';
  if (combined.includes('x11')) return 'linux';

  return 'windows';
}
