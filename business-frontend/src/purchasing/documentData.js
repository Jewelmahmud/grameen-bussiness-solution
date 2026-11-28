/**
 * Purchase requisitions and goods received notes: what the screens show and send.
 * The server decides statuses, permissions and amounts; these checks only mirror its rules.
 */
import { escapeHtml } from '../pos/thermalReceipt';

const text = (v) => String(v == null ? '' : v).trim();

export const REQUISITION_STATUS = {
  pending: { label: 'অপেক্ষমাণ', color: 'warning' },
  approved: { label: 'অনুমোদিত', color: 'info' },
  rejected: { label: 'প্রত্যাখ্যাত', color: 'error' },
  cancelled: { label: 'বাতিল', color: 'default' },
  converted: { label: 'ক্রয় আদেশ হয়েছে', color: 'success' },
};

const filled = (lines) => lines.filter((l) => l.productId && Number(l.quantity) > 0);

export function requisitionProblem({ lines }) {
  const chosen = filled(lines);
  if (!chosen.length) return 'অন্তত একটি পণ্য ও পরিমাণ দিন';
  if (new Set(chosen.map((l) => l.productId)).size !== chosen.length) return 'একই পণ্য দুবার দেওয়া হয়েছে';
  return null;
}

export function buildRequisitionPayload({ warehouseUuid, neededBy, note, lines }) {
  const body = { items: filled(lines).map((l) => ({ product_uuid: l.productId, quantity: Number(l.quantity) })) };
  if (warehouseUuid) body.warehouse_uuid = warehouseUuid;
  if (neededBy) body.needed_by = neededBy;
  if (text(note)) body.note = text(note);
  return body;
}

export function convertProblem({ supplierUuid, warehouseUuid, items, costs }) {
  if (!supplierUuid) return 'সরবরাহকারী বেছে নিন';
  if (!warehouseUuid) return 'গুদাম বেছে নিন';
  if (items.some((_, i) => text(costs[i]) === '' || !(Number(costs[i]) >= 0))) return 'প্রতিটি পণ্যের ক্রয়মূল্য দিন';
  return null;
}

export function buildConvertPayload({ supplierUuid, warehouseUuid, items, costs }) {
  return {
    supplier_uuid: supplierUuid,
    warehouse_uuid: warehouseUuid,
    items: items.map((line, i) => ({
      product_uuid: line.product_uuid,
      ...(line.variant_uuid ? { variant_uuid: line.variant_uuid } : {}),
      unit_cost: Number(costs[i]),
    })),
  };
}

export const lineName = (line) => [line.product_name, line.variant_name].filter(Boolean).join(' · ') || 'নাম নেই';
export const quantityText = (n) => Number(n || 0).toLocaleString('bn-BD', { maximumFractionDigits: 3 });

/** A printable goods received note (পণ্য গ্রহণ রশিদ). Every value is escaped. */
export function goodsReceiptHtml(note, businessName = '') {
  const e = escapeHtml;
  const meta = [
    ['রশিদ নং', note.grn_number], ['গ্রহণের তারিখ', note.received_date], ['ক্রয় আদেশ', note.po_number],
    ['সরবরাহকারী', note.supplier_name], ['সরবরাহকারীর চালান নং', note.challan_number], ['গুদাম', note.warehouse_name],
    ['গ্রহণকারী', note.received_by_name], ['নোট', note.note],
  ].filter(([, value]) => value).map(([label, value]) => `<tr><th>${e(label)}</th><td>${e(value)}</td></tr>`).join('');
  const rows = (note.items || []).map((i, n) => `<tr><td>${n + 1}</td><td>${e(lineName(i))}</td>
    <td class="n">${e(quantityText(i.received_quantity))}</td><td class="n">${e(quantityText(i.rejected_quantity))}</td>
    <td>${e(i.reject_reason || '')}</td></tr>`).join('');
  return `<!DOCTYPE html><html lang="bn"><head><meta charset="utf-8"><title>${e(note.grn_number)}</title>
<style>
  body { font-family: 'Noto Sans Bengali', 'SolaimanLipi', Arial, sans-serif; margin: 24px; color: #111; }
  h1 { font-size: 20px; margin: 0; } h2 { font-size: 16px; font-weight: normal; margin: 4px 0 16px; }
  table { border-collapse: collapse; width: 100%; font-size: 13px; }
  .meta { width: auto; margin-bottom: 16px; } .meta th { text-align: left; padding: 2px 16px 2px 0; }
  .lines th, .lines td { border: 1px solid #444; padding: 6px; text-align: left; } .n { text-align: right !important; }
  .sign { display: flex; justify-content: space-between; margin-top: 64px; font-size: 13px; }
  .sign div { border-top: 1px solid #444; padding-top: 4px; width: 200px; text-align: center; }
</style></head><body>
  <h1>${e(businessName)}</h1><h2>পণ্য গ্রহণ রশিদ (Goods Received Note)</h2>
  <table class="meta">${meta}</table>
  <table class="lines"><thead><tr><th>#</th><th>পণ্য</th><th class="n">গৃহীত</th><th class="n">বাতিল</th><th>বাতিলের কারণ</th></tr></thead>
  <tbody>${rows}</tbody></table>
  <div class="sign"><div>সরবরাহকারীর প্রতিনিধি</div><div>গ্রহণকারী</div></div>
</body></html>`;
}
