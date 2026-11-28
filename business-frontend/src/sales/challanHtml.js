/** The printed delivery challan of a whole sale (GET /sales/:uuid/challan). Goods and quantities, no prices. */
import { escapeHtml } from '../pos/thermalReceipt';
import { formatDate, formatNumber } from '../utils/format';

export function challanHtml(challan = {}) {
  const e = escapeHtml;
  const meta = [
    ['চালান নং', challan.challan_number], ['অর্ডার', challan.order_number], ['তারিখ', formatDate(challan.challan_date)],
    ['গুদাম', challan.warehouse?.name], ['প্রাপক', challan.customer?.name], ['ফোন', challan.customer?.phone],
    ['ঠিকানা', challan.customer?.address],
  ].filter(([, value]) => value).map(([label, value]) => `<tr><th>${e(label)}</th><td>${e(value)}</td></tr>`).join('');
  const rows = (challan.items || []).map((i) => `<tr><td>${e(formatNumber(i.sl))}</td><td>${e(i.product_name || '')}</td>
    <td>${e(i.sku || '')}</td><td class="n">${e(formatNumber(i.quantity))}</td></tr>`).join('');
  return `<!DOCTYPE html><html lang="bn"><head><meta charset="utf-8"><title>${e(challan.challan_number || '')}</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { font-family: 'Noto Sans Bengali', 'SolaimanLipi', Arial, sans-serif; margin: 16px; color: #111; font-size: 13px; }
  h1 { font-size: 20px; margin: 0; text-align: center; } .addr { text-align: center; }
  h2 { font-size: 15px; text-align: center; margin: 12px 0; }
  table { border-collapse: collapse; width: 100%; }
  .meta { width: auto; margin-bottom: 14px; } .meta th { text-align: left; padding: 2px 16px 2px 0; }
  .lines th, .lines td { border: 1px solid #444; padding: 6px; text-align: left; } .n { text-align: right !important; }
  .sign { display: flex; justify-content: space-between; margin-top: 64px; }
  .sign div { border-top: 1px solid #444; padding-top: 4px; width: 200px; text-align: center; }
  @media print { body { margin: 0; } }
</style></head><body>
  <h1>${e(challan.business?.name || '')}</h1>
  <div class="addr">${e(challan.business?.address || '')}</div>
  <h2>ডেলিভারি চালান (Delivery Challan)</h2>
  <table class="meta">${meta}</table>
  <table class="lines"><thead><tr><th>ক্রমিক</th><th>পণ্যের নাম</th><th>SKU</th><th class="n">পরিমাণ</th></tr></thead>
  <tbody>${rows}<tr><th colspan="3" class="n">মোট পরিমাণ</th><th class="n">${e(formatNumber(challan.total_quantity))}</th></tr></tbody></table>
  <div class="sign"><div>প্রেরকের স্বাক্ষর</div><div>গ্রহীতার স্বাক্ষর</div></div>
</body></html>`;
}
