jest.mock('../src/config/database', () => require('./helpers/noDb'));

const request = require('supertest');
const createApp = require('../src/app');
const ModuleModel = require('../src/models/ModuleModel');
const TenantModuleModel = require('../src/models/TenantModuleModel');
const TenantSettingsModel = require('../src/models/TenantSettingsModel');
const { bearer, TENANT_A, USER_A } = require('./helpers/auth');

const uuid = (n) => `cccccccc-cccc-4ccc-8ccc-${String(n).padStart(12, '0')}`;
const CODES = { inventory: 'INV', accounting: 'ACC', accounts_payable: 'ACP', payroll: 'PRL', hr: 'HRM', crm: 'CRM' };
const mod = (code) => ({ module_uuid: uuid(Object.values(CODES).indexOf(code) + 1), code });
const row = (id, enabled = true) => ({
  tenant_module_uuid: uuid(100 + Object.keys(CODES).indexOf(id)),
  module_uuid: mod(CODES[id]).module_uuid,
  module_code: CODES[id],
  is_enabled: enabled,
});

let app;
let enabled; // ids currently on for the tenant
beforeEach(() => {
  app = createApp();
  enabled = ['inventory', 'accounting', 'accounts_payable'];
  jest.spyOn(TenantSettingsModel, 'getTenantUuidForUser').mockResolvedValue(TENANT_A);
  jest.spyOn(ModuleModel, 'getByCode').mockImplementation(async (code) => mod(code));
  jest.spyOn(TenantModuleModel, 'listForTenant').mockImplementation(async (_t, opts = {}) => {
    const all = Object.keys(CODES).map((id) => row(id, enabled.includes(id)));
    if (opts.is_enabled === true) return all.filter((r) => r.is_enabled);
    if (opts.module_uuid) return all.filter((r) => r.module_uuid === opts.module_uuid);
    return all;
  });
  jest.spyOn(TenantModuleModel, 'upsertForTenant').mockResolvedValue({ is_enabled: true });
  jest.spyOn(TenantModuleModel, 'updateForTenant').mockResolvedValue({ is_enabled: false });
});
afterEach(() => jest.restoreAllMocks());

const owner = () => bearer(USER_A, 'grameen_business_tenant');
const post = (path, moduleId) => request(app).post(`/api/v1/modules/${path}`).set(owner()).send({ moduleId });

describe('POST /api/v1/modules/disable', () => {
  it('refuses to switch off a module that another enabled module needs (409, names the dependents)', async () => {
    const res = await post('disable', 'accounting');
    expect(res.status).toBe(409);
    expect(res.body.dependents).toEqual(['accounts_payable']);
    expect(TenantModuleModel.updateForTenant).not.toHaveBeenCalled();
  });

  it('switches off a module nothing depends on', async () => {
    enabled.push('crm');
    const res = await post('disable', 'crm');
    expect(res.status).toBe(200);
    expect(TenantModuleModel.updateForTenant).toHaveBeenCalledWith(TENANT_A, expect.any(String), expect.objectContaining({ is_enabled: false }));
  });

  it('keeps the core module on', async () => {
    const res = await post('disable', 'inventory');
    expect(res.status).toBe(400);
    expect(TenantModuleModel.updateForTenant).not.toHaveBeenCalled();
  });
});

describe('POST /api/v1/modules/enable', () => {
  it('refuses a module whose dependency is off (409, names what is missing)', async () => {
    const res = await post('enable', 'payroll');
    expect(res.status).toBe(409);
    expect(res.body.missing).toEqual(['hr']);
    expect(TenantModuleModel.upsertForTenant).not.toHaveBeenCalled();
  });

  it('switches on a module whose dependencies are on', async () => {
    enabled.push('hr');
    const res = await post('enable', 'payroll');
    expect(res.status).toBe(200);
    expect(TenantModuleModel.upsertForTenant).toHaveBeenCalledWith(TENANT_A, expect.objectContaining({ is_enabled: true }));
  });
});
