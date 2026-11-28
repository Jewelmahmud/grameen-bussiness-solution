/**
 * Printable Repair Job Card Slip HTML builder (A5 standard & 80mm thermal).
 */
import { escapeHtml } from '../pos/thermalReceipt';
import { renderCode128Svg } from '../pos/barcodeLabels';
import { jobStatusInfo } from './repairJobData';

export const REPAIR_SLIP_FORMATS = {
  a5: { id: 'a5', label: 'A5 / স্ট্যান্ডার্ড' },
  '80mm': { id: '80mm', label: '৮০ মিমি থার্মাল' },
};

const money = (n) => `৳${Number(n || 0).toLocaleString('bn-BD')}`;

export function buildRepairSlipHtml(job, { format = 'a5', business = null } = {}) {
  if (!job) return '';
  const isThermal = format === '80mm';
  const shopName = business?.business_name_bn || business?.business_name_en || business?.name || 'গ্রামীণ সার্ভিস সেন্টার';
  const shopAddress = business?.address || '';
  const shopPhone = business?.phone || business?.contact_phone || '';
  const statusLabel = jobStatusInfo(job.status).label;
  const barcodeSvg = renderCode128Svg(job.job_number || '', { height: isThermal ? 28 : 34, showText: false });

  const pageCss = isThermal
    ? `
      @page { size: 80mm auto; margin: 0; }
      body { width: 80mm; margin: 0; padding: 3mm 4mm; font-size: 11px; }
      .grid-2 { display: block; }
      .sig-row { margin-top: 14px; }`
    : `
      @page { size: A5; margin: 10mm; }
      body { max-width: 148mm; margin: 0 auto; padding: 6mm; font-size: 12.5px; }
      .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 14px; }
      .sig-row { margin-top: 26px; }`;

  return `<!DOCTYPE html>
<html lang="bn">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(job.job_number || 'Repair Job Slip')}</title>
  <style>
    * { box-sizing: border-box; font-family: 'Noto Sans Bengali', 'SolaimanLipi', Arial, sans-serif; color: #000; }
    ${pageCss}
    .center { text-align: center; }
    .shop-name { font-size: 1.25em; font-weight: 700; }
    .muted { font-size: 0.85em; color: #333; }
    .title { font-weight: 700; margin: 6px 0 4px; text-transform: uppercase; letter-spacing: 0.3px; }
    .sep { border-top: 1px dashed #000; margin: 7px 0; }
    .kv { margin: 2px 0; }
    .kv strong { font-weight: 700; }
    .barcode { max-width: 190px; margin: 4px auto; }
    table { width: 100%; border-collapse: collapse; margin-top: 4px; }
    td { padding: 3px 0; border-bottom: 1px dotted #ccc; }
    td.amt { text-align: right; font-weight: 600; white-space: nowrap; }
    tr.total td { border-top: 1px solid #000; border-bottom: 1px solid #000; font-weight: 700; }
    .terms { margin-top: 8px; font-size: 0.8em; color: #333; }
    .sig-row { display: flex; justify-content: space-between; gap: 16px; }
    .sig-box { flex: 1; text-align: center; border-top: 1px solid #000; padding-top: 4px; font-size: 0.85em; }
  </style>
</head>
<body>
  <div class="center">
    <div class="shop-name">${escapeHtml(shopName)}</div>
    ${shopAddress ? `<div class="muted">${escapeHtml(shopAddress)}</div>` : ''}
    ${shopPhone ? `<div class="muted">ফোন: ${escapeHtml(shopPhone)}</div>` : ''}
    <div class="title">রিপেয়ার জব স্লিপ (Repair Job Card)</div>
    <div><strong>${escapeHtml(job.job_number)}</strong> · ${escapeHtml(statusLabel)}</div>
    ${barcodeSvg ? `<div class="barcode">${barcodeSvg}</div>` : ''}
  </div>

  <div class="sep"></div>

  <div class="grid-2">
    <div class="kv"><strong>গ্রাহক:</strong> ${escapeHtml(job.customer_name)}</div>
    <div class="kv"><strong>মোবাইল:</strong> ${escapeHtml(job.customer_phone)}</div>
    <div class="kv"><strong>গ্রহণের তারিখ:</strong> ${escapeHtml(job.received_date || '')}</div>
    ${job.promised_date ? `<div class="kv"><strong>সম্ভাব্য ডেলিভারি:</strong> ${escapeHtml(job.promised_date)}</div>` : ''}
    <div class="kv"><strong>ডিভাইস:</strong> ${escapeHtml(job.device_name)}${job.device_model ? ` (${escapeHtml(job.device_model)})` : ''}</div>
    ${job.serial_or_imei ? `<div class="kv"><strong>সিরিয়াল / IMEI:</strong> ${escapeHtml(job.serial_or_imei)}</div>` : ''}
    ${job.technician_name ? `<div class="kv"><strong>টেকনিশিয়ান:</strong> ${escapeHtml(job.technician_name)}</div>` : ''}
  </div>

  <div class="sep"></div>
  <div class="kv"><strong>সমস্যার বিবরণ:</strong> ${escapeHtml(job.problem_description)}</div>
  ${job.diagnosis ? `<div class="kv"><strong>ডায়াগনোসিস:</strong> ${escapeHtml(job.diagnosis)}</div>` : ''}

  <div class="sep"></div>
  <table>
    <tbody>
      ${Number(job.parts_cost || 0) > 0 ? `<tr><td>পার্টস খরচ</td><td class="amt">${escapeHtml(money(job.parts_cost))}</td></tr>` : ''}
      ${Number(job.labor_cost || 0) > 0 ? `<tr><td>সার্ভিস চার্জ</td><td class="amt">${escapeHtml(money(job.labor_cost))}</td></tr>` : ''}
      <tr class="total"><td>মোট সার্ভিস বিল</td><td class="amt">${escapeHtml(money(job.total_cost))}</td></tr>
      <tr><td>অগ্রিম পরিশোধ</td><td class="amt">${escapeHtml(money(job.advance_paid))}</td></tr>
      <tr class="total"><td>বাকি প্রদেয়</td><td class="amt">${escapeHtml(money(job.due_amount))}</td></tr>
    </tbody>
  </table>

  <div class="terms">
    * ডেলিভারির সময় অবশ্যই এই জব স্লিপটি সাথে নিয়ে আসুন।<br/>
    * ৩০ দিনের মধ্যে পণ্য সংগ্রহ না করলে কর্তৃপক্ষ দায়ী থাকবে না।
  </div>

  <div class="sig-row">
    <div class="sig-box">গ্রাহকের স্বাক্ষর</div>
    <div class="sig-box">সার্ভিস সেন্টারের স্বাক্ষর</div>
  </div>
</body>
</html>`;
}
