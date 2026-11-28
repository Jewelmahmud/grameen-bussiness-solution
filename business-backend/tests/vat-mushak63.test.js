jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const vatRules = require('../src/finance/vatRules');
const VatModel = require('../src/models/VatModel');
const TenantContext = require('../src/utils/tenantContext');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const BusinessScope = require('../src/utils/businessScope');
const PlanModel = require('../src/models/PlanModel');
const BusinessIndustryModel = require('../src/models/BusinessIndustryModel');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const BIZ_A = 'b1111111-1111-4111-8111-111111111111';
const SCOPE_A = { tenantUuid: TENANT_A, businessUuid: BIZ_A };
const ORD_1 = 'c1111111-1111-4111-8111-111111111111';

afterEach(() => jest.restoreAllMocks());

describe('vatRules Bangladesh VAT & Mushak 6.3', () => {
  it('computeLineVat handles exclusive, inclusive, and exempt accurately', () => {
    expect(vatRules.computeLineVat({ unitPrice: 100, quantity: 2, vatRate: 15, taxType: 'exclusive' }))
      .toEqual({ taxable_value: 200, vat_amount: 30, total: 230, vat_rate: 15 });

    const inc = vatRules.computeLineVat({ unitPrice: 115, quantity: 1, vatRate: 15, taxType: 'inclusive' });
    expect(inc).toEqual({ taxable_value: 100, vat_amount: 15, total: 115, vat_rate: 15 });

    expect(vatRules.computeLineVat({ unitPrice: 500, quantity: 1, vatRate: 15, taxType: 'exempt' }))
      .toEqual({ taxable_value: 500, vat_amount: 0, total: 500, vat_rate: 0 });
  });

  it('summarizeVatPeriod computes output VAT, input VAT, and net payable', () => {
    const sum = vatRules.summarizeVatPeriod({
      business: { business_name: 'গ্রামীণ স্টোর', tin_number: 'BIN-001122334' },
      sales: [
        { subtotal: 1000, tax_amount: 150, total_amount: 1150, items: [{ subtotal: 1000, tax_percentage: 15 }] },
        { subtotal: 500, tax_amount: 0, total_amount: 500, items: [{ subtotal: 500, tax_percentage: 0 }] },
      ],
      purchases: [{ subtotal: 600, tax_amount: 90, total_amount: 690 }],
      period: { start_date: '2026-11-01', end_date: '2026-11-26' },
    });
    expect(sum.output_vat).toBe(150);
    expect(sum.input_vat).toBe(90);
    expect(sum.net_vat_payable).toBe(60);
    expect(sum.taxable_sales).toBe(1000);
    expect(sum.exempt_sales).toBe(500);
    expect(sum.bin_number).toBe('BIN-001122334');
  });

  it('buildMushak63 produces official NBR Mushak 6.3 structure', () => {
    const doc = vatRules.buildMushak63({
      business: { business_name: 'গ্রামীণ শপ', tin_number: '123456789-0101', address: 'ঢাকা' },
      order: { order_uuid: ORD_1, order_number: 'POS-100', order_date: '2026-11-26', subtotal: '1000', discount_amount: '0', tax_amount: '150', total_amount: '1150', customer_name: 'রহিম', customer_phone: '01700000001' },
      items: [{ product_name: 'ড্রিল মেশিন', sku: 'DRL-1', quantity: 1, unit_price: '1000', subtotal: '1000', tax_percentage: '15', total: '1000' }],
    });
    expect(doc.form_code).toBe('MUSHAK-6.3');
    expect(doc.seller.bin_number).toBe('123456789-0101');
    expect(doc.totals.vat_amount).toBe(150);
    expect(doc.items[0].vat_amount).toBe(150);
  });
});

describe('VAT Reports HTTP endpoints', () => {
  it('GET /reports/vat/summary and GET /reports/vat/mushak-63/:orderUuid return 200', async () => {
    jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
    jest.spyOn(BusinessScope, 'resolveBusiness').mockResolvedValue(BIZ_A);
    jest.spyOn(PlanModel, 'getForTenant').mockResolvedValue({ code: 'dokandar', features: ['reports'], limits: {} });
    jest.spyOn(BusinessIndustryModel, 'forRequest').mockResolvedValue(null);
    jest.spyOn(TenantContext, 'resolveScope').mockResolvedValue(SCOPE_A);
    jest.spyOn(VatModel, 'getVatSummary').mockResolvedValue({ output_vat: 150, input_vat: 50, net_vat_payable: 100 });
    jest.spyOn(VatModel, 'getMushak63').mockResolvedValue({ form_code: 'MUSHAK-6.3', invoice_number: 'POS-100', items: [] });

    const app = createApp();
    const sRes = await request(app).get('/api/v1/reports/vat/summary').set(bearer(USER_A, 'grameen_business_tenant'));
    expect(sRes.status).toBe(200);
    expect(sRes.body.data.net_vat_payable).toBe(100);

    const mRes = await request(app).get(`/api/v1/reports/vat/mushak-63/${ORD_1}`).set(bearer(USER_A, 'grameen_business_tenant'));
    expect(mRes.status).toBe(200);
    expect(mRes.body.data.form_code).toBe('MUSHAK-6.3');
  });
});
