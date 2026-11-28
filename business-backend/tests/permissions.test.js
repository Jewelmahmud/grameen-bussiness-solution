/** Phase 2: the role -> permission matrix is pure code (owner approved the matrix 2026-11-21). */
const P = require('../src/auth/permissions');

describe('permission matrix', () => {
  it('knows exactly four local roles', () => {
    expect(P.MEMBER_ROLES).toEqual(['manager', 'accountant', 'cashier', 'staff']);
  });

  it('manager does everything in the business modules but not staff or billing', () => {
    for (const m of ['sales', 'catalog', 'inventory', 'purchasing', 'finance', 'halkhata', 'customers', 'reports', 'hr', 'warranty', 'logistics', 'branches']) {
      for (const a of ['read', 'write', 'approve', 'receive']) expect(P.can('manager', m, a)).toBe(true);
    }
    expect(P.can('manager', 'staff', 'read')).toBe(false);
    expect(P.can('manager', 'billing', 'read')).toBe(false);
  });

  it('accountant runs finance and halkhata, only reads sales and purchases, cannot sell or adjust stock', () => {
    expect(P.can('accountant', 'finance', 'write')).toBe(true);
    expect(P.can('accountant', 'finance', 'approve')).toBe(true);
    expect(P.can('accountant', 'halkhata', 'write')).toBe(true);
    expect(P.can('accountant', 'reports', 'read')).toBe(true);
    expect(P.can('accountant', 'sales', 'read')).toBe(true);
    expect(P.can('accountant', 'purchasing', 'read')).toBe(true);
    expect(P.can('accountant', 'sales', 'write')).toBe(false);
    expect(P.can('accountant', 'inventory', 'write')).toBe(false);
    expect(P.can('accountant', 'purchasing', 'write')).toBe(false);
  });

  it('cashier sells, serves customers and collects dues, reads stock, no accounting, no override', () => {
    expect(P.can('cashier', 'sales', 'write')).toBe(true);
    expect(P.can('cashier', 'customers', 'write')).toBe(true);
    expect(P.can('cashier', 'halkhata', 'write')).toBe(true);
    expect(P.can('cashier', 'inventory', 'read')).toBe(true);
    expect(P.can('cashier', 'inventory', 'write')).toBe(false);
    expect(P.can('cashier', 'finance', 'read')).toBe(false);
    expect(P.can('cashier', 'reports', 'read')).toBe(false);
    expect(P.can('cashier', 'sales', 'approve')).toBe(false);
  });

  it('staff handles stock and receives goods, nothing involving money', () => {
    expect(P.can('staff', 'inventory', 'write')).toBe(true);
    expect(P.can('staff', 'purchasing', 'receive')).toBe(true);
    expect(P.can('staff', 'purchasing', 'read')).toBe(true);
    expect(P.can('staff', 'purchasing', 'write')).toBe(false);
    expect(P.can('staff', 'sales', 'read')).toBe(false);
    expect(P.can('staff', 'finance', 'read')).toBe(false);
    expect(P.can('staff', 'halkhata', 'read')).toBe(false);
  });

  it('an unknown role or module is denied', () => {
    expect(P.can('hacker', 'sales', 'read')).toBe(false);
    expect(P.can('manager', 'nonsense', 'read')).toBe(false);
  });

  it('permissionsOf lists a role as module -> actions', () => {
    expect(P.permissionsOf('cashier').sales).toEqual(['read', 'write']);
    expect(P.permissionsOf('nobody')).toEqual({});
  });
});

describe('what a request means', () => {
  const req = (method, path) => ({ method, path });
  it('GET is read, other methods write', () => {
    expect(P.actionOf('sales', req('GET', '/orders'))).toBe('read');
    expect(P.actionOf('sales', req('POST', '/pos'))).toBe('write');
    expect(P.actionOf('catalog', req('DELETE', '/products/1'))).toBe('write');
  });
  it('receiving goods is its own action, approving too', () => {
    expect(P.actionOf('purchasing', req('POST', '/purchase-orders/1/receive'))).toBe('receive');
    expect(P.actionOf('sales', req('POST', '/returns/1/approve'))).toBe('approve');
    expect(P.actionOf('finance', req('POST', '/journal-entries/1/post'))).toBe('approve');
  });
  it('finance splits halkhata from the rest', () => {
    expect(P.financeModuleOf(req('GET', '/halkhata'))).toBe('halkhata');
    expect(P.financeModuleOf(req('POST', '/halkhata/payment'))).toBe('halkhata');
    expect(P.financeModuleOf(req('GET', '/expenses'))).toBe('finance');
  });
});
