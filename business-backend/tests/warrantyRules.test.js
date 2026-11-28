const {
  addMonths, validity, normalizePhone, normalizeImei, isValidImei, expandUnits, toDateStr, todayInDhaka,
} = require('../src/warranty/warrantyRules');

describe('todayInDhaka', () => {
  it('uses the Bangladesh calendar day whatever the server or DB clock zone', () => {
    expect(todayInDhaka(new Date('2026-11-30T19:30:00Z'))).toBe('2026-12-01'); // 01:30 in Dhaka
    expect(todayInDhaka(new Date('2026-11-30T17:59:00Z'))).toBe('2026-11-30'); // 23:59 in Dhaka
  });
});

describe('expandUnits length limits', () => {
  const p = { has_warranty: true, warranty_period: 12, requires_serial: true };
  it('rejects a serial longer than 100 characters (e.g. a scanned QR payload)', () => {
    expect(expandUnits({ quantity: 1, serials: [{ serial_number: 'x'.repeat(101) }] }, p).error)
      .toBe('Serial number is too long (max 100)');
  });
});

describe('toDateStr', () => {
  it('keeps the calendar day of a pg DATE (local-midnight Date), whatever the timezone offset', () => {
    expect(toDateStr(new Date(2026, 10, 19))).toBe('2026-11-19');
  });
  it('cuts ISO strings to the day', () => {
    expect(toDateStr('2026-11-19')).toBe('2026-11-19');
    expect(toDateStr('2026-11-19T00:00:00.000Z')).toBe('2026-11-19');
  });
  it('null stays null', () => expect(toDateStr(null)).toBeNull());
});

describe('addMonths', () => {
  it.each([
    ['2026-01-31', 1, '2026-02-28'],
    ['2028-01-31', 1, '2028-02-29'],
    ['2026-11-19', 12, '2027-11-19'],
    ['2026-08-31', 6, '2027-02-28'],
    ['2026-03-15', 0, '2026-03-15'],
  ])('%s + %i months = %s', (d, m, out) => expect(addMonths(d, m)).toBe(out));
});

describe('validity', () => {
  it('expiry day itself is still valid', () => {
    expect(validity('2026-11-19', '2026-11-19')).toEqual({ valid: true, daysLeft: 0 });
  });
  it('day after expiry is expired with negative days', () => {
    expect(validity('2026-11-18', '2026-11-19')).toEqual({ valid: false, daysLeft: -1 });
  });
  it('counts days left', () => {
    expect(validity('2027-01-03', '2026-11-19')).toEqual({ valid: true, daysLeft: 45 });
  });
});

describe('normalizePhone', () => {
  it.each(['+880 1712-345678', '8801712345678', '01712345678', '1712345678'])('%s → 1712345678', (p) => {
    expect(normalizePhone(p)).toBe('1712345678');
  });
  it.each(['123', '', null, undefined, 'abc'])('%p → null', (p) => expect(normalizePhone(p)).toBeNull());
});

describe('IMEI', () => {
  it('strips non-digits', () => expect(normalizeImei('35-209900 176148-1')).toBe('352099001761481'));
  it('accepts exactly 15 digits after stripping', () => {
    expect(isValidImei('35-209900-176148-1')).toBe(true);
    expect(isValidImei('12345')).toBe(false);
    expect(isValidImei('3520990017614812')).toBe(false);
    expect(isValidImei(null)).toBe(false);
  });
});

describe('expandUnits', () => {
  const warrantyProduct = { has_warranty: true, warranty_period: 12, requires_serial: false };
  const serialProduct = { has_warranty: true, warranty_period: 12, requires_serial: true };

  it('makes one unit per whole quantity, quantity given as "2.000"', () => {
    expect(expandUnits({ quantity: '2.000' }, warrantyProduct)).toEqual({
      units: [{ serial_number: null, imei: null }, { serial_number: null, imei: null }], error: null,
    });
  });

  it('rejects fractional quantity for warranty products', () => {
    expect(expandUnits({ quantity: 1.5 }, warrantyProduct).error).toBe('Warranty items need a whole-number quantity');
  });

  it('needs one serial or IMEI per unit when the product requires it', () => {
    expect(expandUnits({ quantity: 2, serials: [{ serial_number: 'A1' }] }, serialProduct).error)
      .toBe('Serial or IMEI needed for each unit (2)');
    expect(expandUnits({ quantity: 1, serials: [{ serial_number: '  ' }] }, serialProduct).error)
      .toBe('Serial or IMEI needed for each unit (1)');
  });

  it('rejects an invalid IMEI', () => {
    expect(expandUnits({ quantity: 1, serials: [{ imei: '12345' }] }, serialProduct).error).toBe('IMEI must be 15 digits');
  });

  it('keeps serials in order and normalizes IMEI', () => {
    expect(expandUnits({ quantity: 2, serials: [{ serial_number: ' S1 ' }, { imei: '35-209900-176148-1' }] }, serialProduct))
      .toEqual({ units: [{ serial_number: 'S1', imei: null }, { serial_number: null, imei: '352099001761481' }], error: null });
  });

  it('takes optional serials for warranty products that do not require them', () => {
    expect(expandUnits({ quantity: 2, serials: [{ serial_number: 'S1' }] }, warrantyProduct).units)
      .toEqual([{ serial_number: 'S1', imei: null }, { serial_number: null, imei: null }]);
  });

  it('rejects more serials than units', () => {
    expect(expandUnits({ quantity: 1, serials: [{ serial_number: 'A' }, { serial_number: 'B' }] }, serialProduct).error)
      .toBe('More serials than units (1)');
  });

  it('rejects the same IMEI twice in one line', () => {
    const imei = '352099001761481';
    expect(expandUnits({ quantity: 2, serials: [{ imei }, { imei }] }, serialProduct).error).toBe('Same IMEI entered twice');
  });

  it('no warranty → no units', () => {
    expect(expandUnits({ quantity: 3 }, { has_warranty: false })).toEqual({ units: [], error: null });
    expect(expandUnits({ quantity: 3 }, { has_warranty: true, warranty_period: 0 })).toEqual({ units: [], error: null });
  });

  it('serial-required product without warranty still needs serials but makes no units', () => {
    expect(expandUnits({ quantity: 1 }, { has_warranty: false, requires_serial: true }).error)
      .toBe('Serial or IMEI needed for each unit (1)');
  });
});
