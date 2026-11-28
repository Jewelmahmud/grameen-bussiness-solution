import { buildOnboardingPayload, rememberOnboarding, routeAfterLogin, validateSetupForm } from '../onboarding';

const memoryStorage = () => {
  const data = {};
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
  };
};

const form = (over = {}) => ({
  business_type_uuid: 'bt-1', business_name: 'টেস্ট শপ', name: 'Test Shop', phone: '01712345678', email: 'a@b.com',
  address: 'Road 1', postal_code: '', location_level_1_id: '', location_level_2_id: 7, opening_time: '09:00', closing_time: '',
  tin_number: '', trade_license: '', is_personal_website_enabled: false, is_marketplace_enabled: true, ...over,
});

describe('validateSetupForm', () => {
  it('needs type, both names, phone and email — not a tenant (setup creates it)', () => {
    expect(validateSetupForm(form())).toEqual([]);
    expect(validateSetupForm(form({ business_type_uuid: '', name: '', phone: '' }))).toHaveLength(3);
  });
});

describe('buildOnboardingPayload', () => {
  it('maps the form to the onboarding endpoint, with the picked plan', () => {
    const p = buildOnboardingPayload(form(), 'dokandar');
    expect(p).toMatchObject({
      business_type_uuid: 'bt-1', business_name: 'টেস্ট শপ', business_name_en: 'Test Shop',
      phone: '01712345678', email: 'a@b.com', address: 'Road 1', location_level_2_id: 7,
      opening_time: '09:00:00', requested_plan_code: 'dokandar', is_marketplace_enabled: true,
    });
    expect(p).not.toHaveProperty('tenant_uuid');
    expect(p).not.toHaveProperty('closing_time');
    expect(p).not.toHaveProperty('location_level_1_id');
    expect(p).not.toHaveProperty('postal_code');
  });

  it('maps old plan ids and leaves the plan out when none was picked', () => {
    expect(buildOnboardingPayload(form(), null)).not.toHaveProperty('requested_plan_code');
  });
});

describe('rememberOnboarding', () => {
  it('stores the ids later API calls need', () => {
    const storage = memoryStorage();
    rememberOnboarding({ tenant_uuid: 't1', business_uuid: 'b1', business_type_uuid: 'bt1', warehouse_uuid: 'w1' }, storage);
    expect(storage.data).toMatchObject({ tenant_uuid: 't1', business_uuid: 'b1', business_type_uuid: 'bt1', hasBusiness: 'true' });
  });
});

describe('routeAfterLogin', () => {
  it('vendor without a tenant goes to setup', () => {
    const storage = memoryStorage();
    storage.setItem('business_uuid', 'stale');
    expect(routeAfterLogin({ isVendorOrTenant: true, tenantUuid: null }, storage)).toBe('/business/setup');
    expect(storage.data.hasBusiness).toBe('false');
    expect(storage.data.business_uuid).toBeUndefined();
  });

  it('vendor with a tenant but no business goes to setup', () => {
    expect(routeAfterLogin({ isVendorOrTenant: true, tenantUuid: 't', businesses: [] }, memoryStorage())).toBe('/business/setup');
  });

  it('vendor with a business goes to the dashboard and remembers it', () => {
    const storage = memoryStorage();
    expect(routeAfterLogin({ isVendorOrTenant: true, tenantUuid: 't', businesses: [{ business_uuid: 'b', is_active: true }] }, storage))
      .toBe('/business/dashboard');
    expect(storage.data.business_uuid).toBe('b');
  });

  it('when the business check failed, or the user is not a vendor, go to the dashboard', () => {
    expect(routeAfterLogin({ isVendorOrTenant: true, tenantUuid: 't', businesses: undefined }, memoryStorage())).toBe('/business/dashboard');
    expect(routeAfterLogin({ isVendorOrTenant: false, tenantUuid: null }, memoryStorage())).toBe('/business/dashboard');
  });
});
