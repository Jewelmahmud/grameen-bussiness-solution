/**
 * Printable A4 HTML report/document exporter (Save as PDF via browser print dialog).
 */
export function escapePrintHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildPrintableReportHtml({ title, subtitle = '', headers = [], rows = [] }) {
  const th = headers.map((h) => `<th>${escapePrintHtml(h)}</th>`).join('');
  const trs = rows
    .map((r) => `<tr>${r.map((cell) => `<td>${escapePrintHtml(cell)}</td>`).join('')}</tr>`)
    .join('');
  return `<!DOCTYPE html><html lang="bn"><head><meta charset="utf-8" /><title>${escapePrintHtml(title)}</title>
<style>
  body { font-family: 'Noto Sans Bengali', Arial, sans-serif; padding: 24px; color: #111; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  p { margin: 0 0 16px; color: #555; font-size: 13px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { border: 1px solid #ccc; padding: 6px 8px; text-align: left; }
  th { background: #f3f4f6; }
  @media print { body { padding: 0; } }
</style></head><body>
  <h1>${escapePrintHtml(title)}</h1>
  ${subtitle ? `<p>${escapePrintHtml(subtitle)}</p>` : ''}
  <table><thead><tr>${th}</tr></thead><tbody>${trs}</tbody></table>
</body></html>`;
}

export function printReportAsPdf(options) {
  const html = buildPrintableReportHtml(options);
  const win = typeof window !== 'undefined' && window.open ? window.open('', '_blank', 'width=900,height=700') : null;
  if (win && win.document) {
    win.document.write(html);
    win.document.close();
    win.focus();
    win.print();
    return true;
  }
  return false;
}
