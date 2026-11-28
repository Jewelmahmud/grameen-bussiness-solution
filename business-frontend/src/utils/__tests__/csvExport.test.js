import { escapeCsvCell, buildCsv, downloadCsv } from '../csvExport';

describe('csvExport', () => {
  test('escapeCsvCell handles nulls, numbers, Bangla, commas, quotes and newlines', () => {
    expect(escapeCsvCell(null)).toBe('');
    expect(escapeCsvCell(undefined)).toBe('');
    expect(escapeCsvCell(250)).toBe('250');
    expect(escapeCsvCell(-250.5)).toBe('-250.5');
    expect(escapeCsvCell('রহিম ট্রেডার্স')).toBe('রহিম ট্রেডার্স');
    expect(escapeCsvCell('ঢাকা, বাংলাদেশ')).toBe('"ঢাকা, বাংলাদেশ"');
    expect(escapeCsvCell('He said "hi"')).toBe('"He said ""hi"""');
    expect(escapeCsvCell('line1\nline2')).toBe('"line1\nline2"');
  });

  test('escapeCsvCell neutralizes spreadsheet formula injection without breaking negative numbers', () => {
    expect(escapeCsvCell('=CMD|"/c calc"')).toBe('"\'=CMD|""/c calc"""');
    expect(escapeCsvCell('+1+2')).toBe("'+1+2");
    expect(escapeCsvCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(escapeCsvCell('-cmd')).toBe("'-cmd");
    expect(escapeCsvCell('-1250')).toBe('-1250');
    expect(escapeCsvCell('-12.50')).toBe('-12.50');
  });

  test('buildCsv outputs UTF-8 BOM, headers, and CRLF rows', () => {
    const columns = [
      { label: 'ফেরত নম্বর', key: 'number' },
      { label: 'সরবরাহকারী', key: 'supplierName' },
      { label: 'মোট মূল্য', value: (r) => r.total.toFixed(2) },
    ];
    const rows = [
      { number: 'PR-202611-0001', supplierName: 'রহিম, ট্রেডার্স', total: 300 },
    ];
    const csv = buildCsv(columns, rows);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv.slice(1)).toBe(
      'ফেরত নম্বর,সরবরাহকারী,মোট মূল্য\r\nPR-202611-0001,"রহিম, ট্রেডার্স",300.00',
    );
  });

  test('downloadCsv creates a UTF-8 CSV blob, clicks an anchor, and revokes the URL', () => {
    const createObjectURL = jest.fn(() => 'blob:mock-url');
    const revokeObjectURL = jest.fn();
    const click = jest.fn();
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;

    const origCreateElement = document.createElement.bind(document);
    const spyCreate = jest.spyOn(document, 'createElement').mockImplementation((tag) => {
      const el = origCreateElement(tag);
      if (tag === 'a') el.click = click;
      return el;
    });

    try {
      downloadCsv({
        filename: 'purchase-returns',
        columns: [{ label: 'নম্বর', key: 'number' }],
        rows: [{ number: 'PR-1' }],
      });
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(click).toHaveBeenCalledTimes(1);
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');
    } finally {
      spyCreate.mockRestore();
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
    }
  });
});
