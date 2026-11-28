import { avatarCrossOrigin, pickAddress, pictureError } from '../profileData';

describe('profile data rules', () => {
  it('picks the default active address, else the first active one', () => {
    const rows = [
      { id: 'old', isActive: false, isDefault: true },
      { id: 'b', isActive: true },
      { id: 'c', isActive: true, isDefault: true },
    ];
    expect(pickAddress(rows).id).toBe('c');
    expect(pickAddress(rows.slice(0, 2)).id).toBe('b');
    expect(pickAddress([])).toBeNull();
  });

  it('accepts only image files up to 5MB', () => {
    expect(pictureError({ name: 'a.PNG', size: 1000 })).toBeNull();
    expect(pictureError({ name: 'a.pdf', size: 1000 })).toMatch(/JPG/);
    expect(pictureError({ name: 'a.png', size: 6 * 1024 * 1024 })).toMatch(/5MB/);
  });

  // The auth server marks its uploads Cross-Origin-Resource-Policy: same-origin, so an <img> on
  // another origin is blocked unless it is requested with CORS.
  it('asks for CORS only for pictures served by the auth server itself', () => {
    const auth = 'http://localhost:5001/api/v1';
    expect(avatarCrossOrigin('http://localhost:5001/uploads/profiles/a.png', auth)).toBe('anonymous');
    expect(avatarCrossOrigin('https://files.example.com/profiles/a.png', auth)).toBeUndefined();
    expect(avatarCrossOrigin('http://localhost:50010/uploads/a.png', auth)).toBeUndefined();
    expect(avatarCrossOrigin('data:image/png;base64,AAAA', auth)).toBeUndefined();
    expect(avatarCrossOrigin(null, auth)).toBeUndefined();
  });
});
