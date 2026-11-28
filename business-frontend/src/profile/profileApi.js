/**
 * The signed-in user's own account on the GiLab auth server.
 * Only the picture and addresses can be changed by the user; there is no self-service route for
 * name, email, phone or password.
 *   GET  /oauth/me                    (picks its fields; /users/profile answers with the whole row)
 *   GET  /api/v1/addresses            POST, PUT /api/v1/addresses/:id
 *   POST /api/v1/users/me/avatar      multipart field "avatar"
 * Location level ids are never sent: /oauth/me cannot serialise an address that has them.
 */
import axios from 'axios';
import { getAuthApiBaseUrl } from '../config/api';
import { addressToForm } from './profileData';

const apiBase = () => getAuthApiBaseUrl();
const rootBase = () => apiBase().replace(/\/api\/v1$/, '');
const auth = () => ({
  headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` },
});

/** The `data` of a successful answer; otherwise an Error carrying the server's message. */
const send = async (request) => {
  let res;
  try {
    res = await request();
  } catch (error) {
    const body = error.response?.data;
    throw new Error(body?.error?.message || body?.message || error.message);
  }
  if (res.data?.success === false) {
    throw new Error(res.data.error?.message || res.data.message || 'অনুরোধটি ব্যর্থ হয়েছে');
  }
  return res.data?.data;
};

const getMe = () => send(() => axios.get(`${rootBase()}/oauth/me`, auth()));

const listAddresses = async () =>
  (await send(() => axios.get(`${apiBase()}/addresses`, auth()))) || [];

const saveAddress = (id, form) => {
  const fields = addressToForm(form);
  const body = { ...fields, addressLine1: fields.addressLine1.trim() };
  if (id) return send(() => axios.put(`${apiBase()}/addresses/${id}`, body, auth()));
  return send(() => axios.post(
    `${apiBase()}/addresses`, { ...body, type: 'HOME', isDefault: true }, auth(),
  ));
};

const uploadAvatar = async (file) => {
  const body = new FormData();
  body.append('avatar', file);
  const data = await send(() => axios.post(`${apiBase()}/users/me/avatar`, body, auth()));
  return data?.avatarUrl;
};

const profileApi = { getMe, listAddresses, saveAddress, uploadAvatar };

export default profileApi;
