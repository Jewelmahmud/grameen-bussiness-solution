const axios = require('axios');
const authService = require('../services/authService');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });

/** GiLab stores phones as 01XXXXXXXXX; +8801…, 8801… and spaces/dashes are normalised. */
function toLocalBdPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (/^8801\d{9}$/.test(digits)) return `0${digits.slice(3)}`;
  if (/^01\d{9}$/.test(digits)) return digits;
  return String(raw || '').trim();
}

/**
 * GiLab trusted-server-application calls (account lookup, role grant) and public registration, used to
 * add staff. Needs GILAB_APP_ID and GILAB_APP_SECRET (Grameen Business on GiLab's trusted list); the
 * secret stays in the backend and never reaches the browser or the logs.
 */
class GilabAppClient {
  _headers(ip) {
    const id = process.env.GILAB_APP_ID;
    const secret = process.env.GILAB_APP_SECRET;
    if (!id || !secret) throw fail(503, 'GiLab অ্যাপ কনফিগার করা নেই (GILAB_APP_ID, GILAB_APP_SECRET)');
    return {
      ...authService.axiosConfig.headers,
      'X-Application-ID': id,
      'X-Client-Secret': secret,
      'X-End-User-IP': ip || '0.0.0.0',
    };
  }

  _config(headers) {
    return { ...authService.axiosConfig, headers };
  }

  _url(path) { return `${authService.authServerUrl}${path}`; }

  /** The GiLab account with this phone, or null. */
  async lookup(phone, ip) {
    const headers = this._headers(ip);
    try {
      const res = await axios.post(this._url('/api/v1/apps/users/lookup'), { phone: toLocalBdPhone(phone) }, this._config(headers));
      const u = res.data && res.data.data;
      if (!u || !u.id) return null;
      return {
        id: u.id, firstName: u.firstName || null, lastName: u.lastName || null, phone: u.phone || null, email: u.email || null,
      };
    } catch (error) {
      if (error.response && error.response.status === 404) return null;
      console.error('[GiLab] lookup failed:', error.response ? error.response.status : 'no response');
      throw fail(502, 'GiLab অ্যাকাউন্ট খুঁজে পাওয়া যায়নি, পরে আবার চেষ্টা করুন');
    }
  }

  /** Give the account the plain role saas_user (safe to repeat). */
  async grantRole(userId, ip) {
    const headers = this._headers(ip);
    try {
      await axios.post(this._url(`/api/v1/apps/users/${userId}/roles`), { roleName: 'saas_user' }, this._config(headers));
    } catch (error) {
      console.error('[GiLab] role grant failed:', error.response ? error.response.status : 'no response');
      throw fail(502, 'GiLab-এ ভূমিকা দেওয়া যায়নি, পরে আবার চেষ্টা করুন');
    }
  }

  /** Create a new saas_user account (public registration endpoint); returns the new user id. */
  async register({
    firstName, lastName, phone, email, password,
  }) {
    const companyId = process.env.GRAMEEN_BAZAAR_ID;
    if (!companyId) throw fail(503, 'নিবন্ধন কনফিগার করা নেই (GRAMEEN_BAZAAR_ID)');
    try {
      const res = await axios.post(this._url('/api/v1/registration'), {
        roleName: 'saas_user', companyId, phone: toLocalBdPhone(phone), email, password, firstName, lastName,
      }, authService.axiosConfig);
      const id = res.data && res.data.data && res.data.data.id;
      if (!id) throw fail(502, 'নিবন্ধন সম্পন্ন হয়নি');
      return id;
    } catch (error) {
      if (error.statusCode) throw error;
      const data = error.response && error.response.data;
      let message = 'নিবন্ধন ব্যর্থ হয়েছে';
      if (data && typeof data.message === 'string') message = data.message;
      else if (data && data.error && typeof data.error.message === 'string') message = data.error.message;
      const status = error.response && error.response.status;
      throw fail(status && status < 500 ? status : 502, message);
    }
  }
}

module.exports = new GilabAppClient();
module.exports.toLocalBdPhone = toLocalBdPhone;
