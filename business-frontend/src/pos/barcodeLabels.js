/**
 * Pure Code 128B SVG barcode generator and batch label print-sheet builder.
 * Zero external dependencies — generates exact ISO/IEC 15417 Code 128B bars.
 */
import { escapeHtml } from './thermalReceipt';

// Standard Code 128 bar/space width patterns (values 0..106)
const CODE128_PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

const START_B = 104;
const STOP_CODE = 106;

export const LABEL_PRESETS = {
  thermal_50x25: {
    id: 'thermal_50x25',
    label: '৫০ × ২৫ মিমি (থার্মাল রোল, ১ কলাম)',
    mode: 'thermal',
    pageSize: '50mm 25mm',
    columns: 1,
    widthMm: 50,
    heightMm: 25,
    barcodeHeight: 28,
  },
  thermal_38x25: {
    id: 'thermal_38x25',
    label: '৩৮ × ২৫ মিমি (থার্মাল রোল, ২ কলাম)',
    mode: 'thermal',
    pageSize: '78mm 25mm',
    columns: 2,
    widthMm: 38,
    heightMm: 25,
    barcodeHeight: 26,
  },
  a4_3x8: {
    id: 'a4_3x8',
    label: 'A4 শিট (৩ × ৮ = ২৪ লেবেল)',
    mode: 'sheet',
    pageSize: 'A4',
    columns: 3,
    widthMm: 64,
    heightMm: 33,
    barcodeHeight: 34,
  },
  a4_4x10: {
    id: 'a4_4x10',
    label: 'A4 শিট (৪ × ১০ = ৪০ লেবেল)',
    mode: 'sheet',
    pageSize: 'A4',
    columns: 4,
    widthMm: 48,
    heightMm: 27,
    barcodeHeight: 28,
  },
};

function patternToBits(pattern) {
  let out = '';
  for (let i = 0; i < pattern.length; i += 1) {
    const count = Number(pattern[i]);
    const bit = i % 2 === 0 ? '1' : '0';
    out += bit.repeat(count);
  }
  return out;
}

/**
 * Encodes an ASCII string (char codes 32..126) into a Code 128B binary bar string.
 * Returns null if the input is empty or contains no encodable ASCII characters.
 */
export function encodeCode128B(rawText) {
  const clean = String(rawText ?? '').trim().replace(/[^\x20-\x7E]/g, '');
  if (!clean) return null;

  const codes = [START_B];
  let checksum = START_B;
  for (let i = 0; i < clean.length; i += 1) {
    const val = clean.charCodeAt(i) - 32;
    codes.push(val);
    checksum += val * (i + 1);
  }
  codes.push(checksum % 103);
  codes.push(STOP_CODE);

  return codes.map((c) => patternToBits(CODE128_PATTERNS[c])).join('');
}

export function renderCode128Svg(code, { height = 34, barWidth = 1.35, showText = true } = {}) {
  const bits = encodeCode128B(code);
  if (!bits) return '';

  const quiet = 6;
  const totalWidth = (bits.length + quiet * 2) * barWidth;
  const textHeight = showText ? 12 : 0;
  const totalHeight = height + textHeight;

  const rects = [];
  let i = 0;
  while (i < bits.length) {
    if (bits[i] === '1') {
      let run = 1;
      while (i + run < bits.length && bits[i + run] === '1') run += 1;
      const x = ((i + quiet) * barWidth).toFixed(2);
      const w = (run * barWidth).toFixed(2);
      rects.push(`<rect x="${x}" y="0" width="${w}" height="${height}" fill="#000"/>`);
      i += run;
    } else {
      i += 1;
    }
  }

  const textEl = showText
    ? `<text x="${(totalWidth / 2).toFixed(2)}" y="${height + 10}" text-anchor="middle" font-family="monospace" font-size="9.5" fill="#000">${escapeHtml(code)}</text>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth.toFixed(2)} ${totalHeight}" width="100%" height="${totalHeight}" preserveAspectRatio="xMidYMid meet">${rects.join('')}${textEl}</svg>`;
}

export function resolveProductBarcode(product) {
  if (!product) return '';
  const candidate = product.barcode || product.sku || product.id || '';
  return String(candidate).trim().replace(/[^\x20-\x7E]/g, '').slice(0, 32);
}

export function expandLabelBatch(items, { maxPerItem = 200, maxTotal = 500 } = {}) {
  const labels = [];
  for (const row of items || []) {
    const product = row?.product;
    const rawCopies = Math.floor(Number(row?.copies || 0));
    const copies = Math.min(maxPerItem, Math.max(0, Number.isFinite(rawCopies) ? rawCopies : 0));
    if (!product || copies <= 0) continue;

    const code = resolveProductBarcode(product);
    if (!code) continue;

    for (let i = 0; i < copies; i += 1) {
      if (labels.length >= maxTotal) return labels;
      labels.push({
        id: product.id,
        name: product.name || '',
        code,
        price: Number(product.price || 0),
      });
    }
  }
  return labels;
}

function formatPrice(n) {
  return `৳${Number(n || 0).toLocaleString('bn-BD')}`;
}

export function buildBarcodeSheetHtml(labels, {
  presetId = 'thermal_50x25',
  businessName = '',
  showPrice = true,
  showBusinessName = true,
} = {}) {
  const preset = LABEL_PRESETS[presetId] || LABEL_PRESETS.thermal_50x25;
  const cardsHtml = (labels || []).map((label) => {
    const svg = renderCode128Svg(label.code, { height: preset.barcodeHeight, showText: true });
    return `
      <div class="label-card">
        ${showBusinessName && businessName ? `<div class="biz">${escapeHtml(businessName)}</div>` : ''}
        <div class="name">${escapeHtml(label.name)}</div>
        <div class="svg-wrap">${svg}</div>
        ${showPrice ? `<div class="price">${escapeHtml(formatPrice(label.price))}</div>` : ''}
      </div>`;
  }).join('');

  const sheetCss = preset.mode === 'sheet'
    ? `
      @page { size: ${preset.pageSize}; margin: 6mm; }
      body { margin: 0; padding: 0; background: #fff; }
      .grid {
        display: grid;
        grid-template-columns: repeat(${preset.columns}, 1fr);
        gap: 3mm;
      }
      .label-card {
        border: 0.3mm dashed #bbb;
        padding: 2mm;
        height: ${preset.heightMm}mm;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        align-items: center;
        text-align: center;
        page-break-inside: avoid;
        overflow: hidden;
      }`
    : `
      @page { size: ${preset.pageSize}; margin: 0; }
      body { margin: 0; padding: 0; background: #fff; }
      .grid {
        display: grid;
        grid-template-columns: repeat(${preset.columns}, ${preset.widthMm}mm);
        gap: 0 2mm;
      }
      .label-card {
        width: ${preset.widthMm}mm;
        height: ${preset.heightMm}mm;
        padding: 1.2mm 1.5mm;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        align-items: center;
        text-align: center;
        page-break-inside: avoid;
        overflow: hidden;
      }`;

  return `<!DOCTYPE html>
<html lang="bn">
<head>
  <meta charset="utf-8" />
  <title>Barcode Labels</title>
  <style>
    * { box-sizing: border-box; font-family: 'Noto Sans Bengali', Arial, sans-serif; color: #000; }
    ${sheetCss}
    .biz { font-size: 7.5pt; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
    .name { font-size: 8pt; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
    .svg-wrap { width: 100%; display: flex; justify-content: center; align-items: center; }
    .price { font-size: 9pt; font-weight: 700; }
  </style>
</head>
<body>
  <div class="grid">${cardsHtml}</div>
</body>
</html>`;
}
