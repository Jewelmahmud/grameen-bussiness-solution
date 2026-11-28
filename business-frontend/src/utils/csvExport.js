/**
 * Reusable UTF-8 BOM CSV export helper for ERP tables & reports.
 * Prepends \uFEFF so Bangla text opens cleanly in Microsoft Excel and neutralizes
 * spreadsheet formula injection while leaving negative numbers intact.
 */

const NUMERIC_RE = /^-?\d+(\.\d+)?$/;

export function escapeCsvCell(raw) {
  if (raw === null || raw === undefined) return '';
  let str = String(raw);

  // Neutralize spreadsheet formula prefixes (=, +, @, or non-numeric leading -)
  if (str.length > 0) {
    const first = str[0];
    const isFormula =
      first === '='
      || first === '+'
      || first === '@'
      || (first === '-' && !NUMERIC_RE.test(str));
    if (isFormula) {
      str = `'${str}`;
    }
  }

  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsv(columns, rows) {
  const cols = Array.isArray(columns) ? columns : [];
  const list = Array.isArray(rows) ? rows : [];
  const header = cols.map((c) => escapeCsvCell(c.label)).join(',');
  const lines = list.map((row) =>
    cols
      .map((c) => escapeCsvCell(typeof c.value === 'function' ? c.value(row) : row?.[c.key]))
      .join(','),
  );
  return `\uFEFF${[header, ...lines].join('\r\n')}`;
}

export function downloadCsv({ filename = 'export', columns, rows }) {
  const csv = buildCsv(columns, rows);
  const safeName = String(filename || 'export').endsWith('.csv')
    ? String(filename)
    : `${filename || 'export'}.csv`;

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}
