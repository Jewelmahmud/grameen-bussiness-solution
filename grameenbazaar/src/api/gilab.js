/**
 * Sign-in for the shopper's GiLab account (single sign-on for the Grameen ecosystem).
 * The storefront never calls GiLab itself: these requests go to the Grameen Business API
 * (/auth/...), which talks to GiLab and returns its access token.
 */
export class GilabError extends Error {
  constructor(message, { code = 'UNKNOWN', status = null } = {}) {
    super(message);
    this.name = 'GilabError';
    this.code = code;
    this.status = status;
  }
}

/** Bangladeshi mobile number as 01XXXXXXXXX, or null. */
export function normalizeBdPhone(input) {
  if (!input) return null;
  let digits = String(input).replace(/[\s-]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('880')) digits = digits.slice(2);
  return /^01[3-9]\d{8}$/.test(digits) ? digits : null;
}

function toGilabError(error) {
  if (error instanceof GilabError) return error;
  const response = error && error.response;
  if (!response) return new GilabError('সার্ভারে সংযোগ করা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।', { code: 'NETWORK_ERROR' });
  const body = response.data || {};
  const err = body.error || {};
  return new GilabError(err.message || body.message || 'কিছু একটা ভুল হয়েছে', {
    code: err.code || body.code || 'UNKNOWN',
    status: response.status,
  });
}

export function createGilabApi(http) {
  const headers = (accessToken) => ({
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  });

  const post = async (path, body, accessToken) => {
    try {
      const { data } = await http.post(path, body, headers(accessToken));
      return data;
    } catch (error) {
      throw toGilabError(error);
    }
  };

  return {
    /** identifier is a phone number or an email address */
    async login({ identifier, password }) {
      const phone = normalizeBdPhone(identifier);
      const credentials = phone
        ? { phone, password }
        : { email: String(identifier || '').trim().toLowerCase(), password };
      const data = await post('/auth/login', credentials);
      return { user: data.user, tokens: data.tokens };
    },

    async register({ phone, password, firstName, lastName, email }) {
      const normalized = normalizeBdPhone(phone);
      if (!normalized) {
        throw new GilabError('সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)', { code: 'INVALID_PHONE' });
      }
      const body = { phone: normalized, password, firstName, lastName };
      if (email && email.trim()) body.email = email.trim().toLowerCase();
      const data = await post('/auth/register/customer', body);
      return data.user;
    },

    async verifyPhone({ phone, code }) {
      return post('/auth/verify-phone', { phone: normalizeBdPhone(phone) || phone, code });
    },

    async resendPhoneCode(phone) {
      return post('/auth/resend-verification', { type: 'phone', phone: normalizeBdPhone(phone) || phone });
    },

    /** GiLab does not rotate refresh tokens, so the same one is kept. */
    async refresh(refreshToken) {
      const data = await post('/auth/refresh', { refreshToken });
      return { ...data.tokens, refreshToken };
    },

    async logout({ accessToken, refreshToken }) {
      return post('/auth/logout', { refreshToken }, accessToken);
    },

    async me(accessToken) {
      try {
        const { data } = await http.get('/auth/me', headers(accessToken));
        return data.user;
      } catch (error) {
        throw toGilabError(error);
      }
    },
  };
}
