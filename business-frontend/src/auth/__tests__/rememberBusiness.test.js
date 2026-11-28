import { rememberBusiness } from '../rememberBusiness';

const memoryStorage = () => {
  const data = {};
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
  };
};

describe('rememberBusiness', () => {
  it('stores the primary business so later API calls carry business_uuid', () => {
    const storage = memoryStorage();
    const id = rememberBusiness([
      { business_uuid: 'b-other', business_type_uuid: 't-other', is_primary: false, is_active: true },
      { business_uuid: 'b-main', business_type_uuid: 't-main', is_primary: true, is_active: true },
    ], storage);
    expect(id).toBe('b-main');
    expect(storage.data.business_uuid).toBe('b-main');
    expect(storage.data.business_type_uuid).toBe('t-main');
    expect(storage.data.hasBusiness).toBe('true');
  });

  it('falls back to the first active business when none is primary', () => {
    const storage = memoryStorage();
    rememberBusiness([
      { business_uuid: 'b-off', is_active: false },
      { business_uuid: 'b-on', is_active: true },
    ], storage);
    expect(storage.data.business_uuid).toBe('b-on');
  });

  it('marks no business and clears a stale id for an empty list', () => {
    const storage = memoryStorage();
    storage.setItem('business_uuid', 'old');
    expect(rememberBusiness([], storage)).toBeNull();
    expect(storage.data.hasBusiness).toBe('false');
    expect(storage.data.business_uuid).toBeUndefined();
  });

  it('keeps the existing business type when the business has none', () => {
    const storage = memoryStorage();
    storage.setItem('business_type_uuid', 't-login');
    rememberBusiness([{ business_uuid: 'b1', is_active: true }], storage);
    expect(storage.data.business_type_uuid).toBe('t-login');
  });
});
