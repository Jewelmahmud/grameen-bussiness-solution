const {
  MAX_IMPORT_ROWS,
  parseCsv,
  validateProductRows,
  validateCustomerRows,
  validateOpeningStockRows,
  toCsv,
} = require('../src/data/csvParser');

describe('csvParser — parseCsv & bilingual headers', () => {
  test('strips UTF-8 BOM, handles CRLF/LF, quoted commas, and escaped quotes', () => {
    const raw = '\uFEFFname,sku,selling_price,description\r\n"Rice, Miniket",RICE-01,85,"Line ""A""\nFresh"\r\n\r\nOil,OIL-01,180,Pure\r\n';
    const { headers, rows } = parseCsv(raw);
    expect(headers).toEqual(['name', 'sku', 'selling_price', 'description']);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      _rowNumber: 2,
      name: 'Rice, Miniket',
      sku: 'RICE-01',
      selling_price: '85',
      description: 'Line "A"\nFresh',
    });
    expect(rows[1]._rowNumber).toBe(4);
  });

  test('maps Bangla and English header aliases cleanly', () => {
    const raw = 'নাম,এসকেইউ,বিক্রয় মূল্য,ক্রয় মূল্য,ফোন,আগের বাকি,পরিমাণ,গুদাম কোড\nমিনিকেট চাল,RICE-1,80,70,01711000111,500,25,WH-001\n';
    const { headers, rows } = parseCsv(raw);
    expect(headers).toEqual([
      'name',
      'sku',
      'selling_price',
      'cost_price',
      'phone',
      'opening_due',
      'quantity',
      'warehouse_code',
    ]);
    expect(rows[0]).toMatchObject({
      name: 'মিনিকেট চাল',
      sku: 'RICE-1',
      selling_price: '80',
      cost_price: '70',
      phone: '01711000111',
      opening_due: '500',
      quantity: '25',
      warehouse_code: 'WH-001',
    });
  });

  test('enforces maximum row limit', () => {
    const lines = ['name,sku,selling_price'];
    for (let i = 0; i < MAX_IMPORT_ROWS + 1; i += 1) {
      lines.push(`Product ${i},SKU-${i},100`);
    }
    expect(() => parseCsv(lines.join('\n'))).toThrow(/৫০০/);
  });
});

describe('csvParser — row validators', () => {
  test('validateProductRows accepts valid rows and rejects missing name, negative price, or duplicate SKU', () => {
    const res = validateProductRows([
      { _rowNumber: 2, name: 'Rice', sku: 'SKU-1', selling_price: '85', cost_price: '70' },
      { _rowNumber: 3, name: '', sku: 'SKU-2', selling_price: '50' },
      { _rowNumber: 4, name: 'Bad Price', sku: 'SKU-3', selling_price: '-10' },
      { _rowNumber: 5, name: 'Dup SKU', sku: 'SKU-1', selling_price: '90' },
    ]);
    expect(res.valid).toHaveLength(1);
    expect(res.valid[0]).toMatchObject({
      name: 'Rice',
      sku: 'SKU-1',
      selling_price: 85,
      cost_price: 70,
    });
    expect(res.errors).toHaveLength(3);
    expect(res.errors.map((e) => e.row)).toEqual([3, 4, 5]);
  });

  test('validateCustomerRows validates name, optional credit_limit/opening_due >= 0', () => {
    const res = validateCustomerRows([
      { _rowNumber: 2, name: 'Karim', phone: '01711223344', opening_due: '250', credit_limit: '5000' },
      { _rowNumber: 3, name: '', phone: '01700000000' },
      { _rowNumber: 4, name: 'Bad Due', phone: '01700000001', opening_due: '-5' },
    ]);
    expect(res.valid).toHaveLength(1);
    expect(res.valid[0]).toMatchObject({
      name: 'Karim',
      phone: '01711223344',
      opening_due: 250,
      credit_limit: 5000,
    });
    expect(res.errors).toHaveLength(2);
  });

  test('validateOpeningStockRows requires SKU and strictly positive finite quantity', () => {
    const res = validateOpeningStockRows([
      { _rowNumber: 2, sku: 'SKU-1', quantity: '15', warehouse_code: 'WH-001' },
      { _rowNumber: 3, sku: '', quantity: '10' },
      { _rowNumber: 4, sku: 'SKU-2', quantity: '0' },
      { _rowNumber: 5, sku: 'SKU-3', quantity: '-4' },
    ]);
    expect(res.valid).toHaveLength(1);
    expect(res.valid[0]).toEqual({
      _rowNumber: 2,
      sku: 'SKU-1',
      quantity: 15,
      warehouse_code: 'WH-001',
    });
    expect(res.errors).toHaveLength(3);
  });
});

describe('csvParser — toCsv', () => {
  test('prepends UTF-8 BOM, uses CRLF, and neutralizes spreadsheet formula prefixes', () => {
    const csv = toCsv(
      [
        { key: 'name', label: 'নাম' },
        { key: 'amount', label: 'পরিমাণ' },
        { key: 'note', label: 'নোট' },
      ],
      [
        { name: '=CMD()', amount: -50, note: '+123' },
        { name: 'Rice, 5kg', amount: 100, note: '@admin' },
      ],
    );
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines).toEqual([
      'নাম,পরিমাণ,নোট',
      '\'=CMD(),-50,\'+123',
      '"Rice, 5kg",100,\'@admin',
    ]);
  });
});
