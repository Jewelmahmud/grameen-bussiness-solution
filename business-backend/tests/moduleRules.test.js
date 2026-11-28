const { checkEnable, checkDisable } = require('../src/modules/moduleRules');

describe('checkEnable', () => {
  it('allows a module with no dependencies', () => {
    expect(checkEnable('crm', ['inventory'])).toEqual({ ok: true });
  });

  it('allows a module when its dependencies are on', () => {
    expect(checkEnable('accounts_payable', ['inventory', 'accounting'])).toEqual({ ok: true });
  });

  it('refuses a module whose dependency is off and names it', () => {
    expect(checkEnable('payroll', ['inventory'])).toEqual({ ok: false, missing: ['hr'] });
  });
});

describe('checkDisable', () => {
  it('never lets the core inventory module be switched off', () => {
    expect(checkDisable('inventory', ['inventory'])).toMatchObject({ ok: false, reason: 'required' });
  });

  it('refuses while another enabled module depends on it, naming them', () => {
    const r = checkDisable('accounting', ['inventory', 'accounting', 'accounts_payable', 'accounts_receivable']);
    expect(r).toEqual({ ok: false, reason: 'dependents', dependents: ['accounts_payable', 'accounts_receivable'] });
  });

  it('ignores dependents that are already off', () => {
    expect(checkDisable('accounting', ['inventory', 'accounting'])).toEqual({ ok: true });
  });
});
