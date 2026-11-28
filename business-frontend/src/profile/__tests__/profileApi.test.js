import axios from 'axios';
import profileApi from '../profileApi';

jest.mock('axios');

const OLD_ENV = process.env;
beforeEach(() => {
  jest.resetAllMocks();
  process.env = { ...OLD_ENV };
  process.env.REACT_APP_API_BASE_AUTHSERVER_URL_STAGING = 'http://localhost:5001/api/v1/';
  localStorage.setItem('accessToken', 'token-1');
});
afterAll(() => { process.env = OLD_ENV; });

const AUTH = { headers: { Authorization: 'Bearer token-1' } };
const refused = (message) => ({ response: { status: 400, data: { success: false, error: { message } } } });

describe('getMe', () => {
  it('reads /oauth/me at the auth server root with the login token', async () => {
    axios.get.mockResolvedValue({ data: { success: true, data: { id: 'u1', firstName: 'Rahim' } } });
    expect(await profileApi.getMe()).toEqual({ id: 'u1', firstName: 'Rahim' });
    expect(axios.get).toHaveBeenCalledWith('http://localhost:5001/oauth/me', AUTH);
  });

  it('throws the server message', async () => {
    axios.get.mockRejectedValue(refused('Token expired'));
    await expect(profileApi.getMe()).rejects.toThrow('Token expired');
  });
});

describe('listAddresses', () => {
  it('reads the signed-in user addresses', async () => {
    axios.get.mockResolvedValue({ data: { success: true, data: [{ id: 'a1' }] } });
    expect(await profileApi.listAddresses()).toEqual([{ id: 'a1' }]);
    expect(axios.get).toHaveBeenCalledWith('http://localhost:5001/api/v1/addresses', AUTH);
  });
});

describe('saveAddress', () => {
  const form = { addressLine1: ' বাড়ি ৫ ', addressLine2: 'ধানমন্ডি', postalCode: '1205', country: 'BD' };

  it('creates a default home address when there is none yet', async () => {
    axios.post.mockResolvedValue({ data: { success: true, data: { id: 'a1' } } });
    expect(await profileApi.saveAddress(null, form)).toEqual({ id: 'a1' });
    expect(axios.post).toHaveBeenCalledWith(
      'http://localhost:5001/api/v1/addresses',
      {
        addressLine1: 'বাড়ি ৫', addressLine2: 'ধানমন্ডি', postalCode: '1205', country: 'BD',
        type: 'HOME', isDefault: true,
      },
      AUTH,
    );
  });

  it('updates the existing address and sends only the fields the page edits', async () => {
    axios.put.mockResolvedValue({ data: { success: true, data: { id: 'a1' } } });
    await profileApi.saveAddress('a1', { ...form, locationLevel1Id: 3 });
    expect(axios.put).toHaveBeenCalledWith(
      'http://localhost:5001/api/v1/addresses/a1',
      { addressLine1: 'বাড়ি ৫', addressLine2: 'ধানমন্ডি', postalCode: '1205', country: 'BD' },
      AUTH,
    );
    expect(axios.post).not.toHaveBeenCalled();
  });

  it('throws the server message', async () => {
    axios.put.mockRejectedValue(refused('addressLine1 is required'));
    await expect(profileApi.saveAddress('a1', form)).rejects.toThrow('addressLine1 is required');
  });
});

describe('uploadAvatar', () => {
  it('posts the file as "avatar" and returns the new picture address', async () => {
    axios.post.mockResolvedValue({
      data: { success: true, data: { avatarUrl: 'http://localhost:5001/uploads/profiles/a.png' } },
    });
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    expect(await profileApi.uploadAvatar(file)).toBe('http://localhost:5001/uploads/profiles/a.png');
    const [url, body, config] = axios.post.mock.calls[0];
    expect(url).toBe('http://localhost:5001/api/v1/users/me/avatar');
    expect(body.get('avatar').name).toBe('a.png');
    expect(config).toEqual(AUTH);
  });

  it('does not report success when the server answers success: false', async () => {
    axios.post.mockResolvedValue({ data: { success: false, error: { message: 'too big' } } });
    await expect(profileApi.uploadAvatar(new File(['x'], 'a.png'))).rejects.toThrow('too big');
  });
});
