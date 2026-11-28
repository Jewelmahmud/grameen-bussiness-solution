/**
 * GiLab stores users.phone as 01XXXXXXXXX (BD local form) and looks it up exactly in
 * /oauth/verify-phone and /oauth/resend-verification. The ERP verify page sends +8801…,
 * so the backend must send the local form or verification says "user not found".
 */
jest.mock('../src/config/database', () => require('./helpers/noDb'));

const authService = require('../src/services/authService');

afterEach(() => jest.restoreAllMocks());

describe('phone sent to GiLab in local BD form', () => {
  it.each([
    ['+8801885970882', '01885970882'],
    ['8801885970882', '01885970882'],
    ['01885970882', '01885970882'],
    ['+880 1885-970882', '01885970882'],
  ])('verifyPhone %s → %s', async (input, expected) => {
    const fwd = jest.spyOn(authService, '_forwardToAuthServer').mockResolvedValue({ success: true });
    await authService.verifyPhone(input, '123456');
    expect(fwd.mock.calls[0][0]).toMatch(/\/oauth\/verify-phone$/);
    expect(fwd.mock.calls[0][1]).toEqual({ phone: expected, code: '123456' });
  });

  it('leaves non-BD numbers as typed', async () => {
    const fwd = jest.spyOn(authService, '_forwardToAuthServer').mockResolvedValue({ success: true });
    await authService.verifyPhone('+447700900123', '123456');
    expect(fwd.mock.calls[0][1].phone).toBe('+447700900123');
  });

  it('resendVerification sends the local form too', async () => {
    const fwd = jest.spyOn(authService, '_forwardToAuthServer').mockResolvedValue({ success: true });
    await authService.resendVerification({ type: 'phone', phone: '+8801885970882' });
    expect(fwd.mock.calls[0][1]).toMatchObject({ type: 'phone', phone: '01885970882' });
  });
});
