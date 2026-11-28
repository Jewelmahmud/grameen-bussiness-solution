import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ProfileSettingsPage from '../../pages/inventory/ProfileSettingsPage';

jest.setTimeout(20000);

const ME = {
  id: 'u1', firstName: 'রহিমা', lastName: 'বেগম', email: 'rahima@example.com',
  phone: '01711111111', avatar: null,
};
const ADDRESS = {
  id: 'a1', addressLine1: 'বাড়ি ৫', addressLine2: 'ধানমন্ডি', postalCode: '1205',
  country: 'BD', isDefault: true, isActive: true,
};

const makeApi = (over = {}) => ({
  getMe: jest.fn().mockResolvedValue(ME),
  listAddresses: jest.fn().mockResolvedValue([ADDRESS]),
  saveAddress: jest.fn().mockImplementation(async (id, form) => ({ ...ADDRESS, ...form, id: id || 'a9' })),
  uploadAvatar: jest.fn().mockResolvedValue('http://localhost:5001/uploads/profiles/a.png'),
  ...over,
});

const open = async (api) => {
  render(<MemoryRouter><ProfileSettingsPage api={api} /></MemoryRouter>);
  await screen.findByDisplayValue('01711111111');
};
const field = (label) => screen.getByLabelText(label, { exact: false, selector: 'input,textarea' });
const type = (label, value) => fireEvent.change(field(label), { target: { value } });
const saveButton = () => screen.getByRole('button', { name: /সংরক্ষণ করুন/ });
const choosePicture = (file) => fireEvent.change(screen.getByTestId('avatar-input'), { target: { files: [file] } });
const png = () => new File(['x'], 'me.png', { type: 'image/png' });

describe('ProfileSettingsPage', () => {
  it('shows the signed-in account, not sample data', async () => {
    await open(makeApi());
    expect(field('প্রথম নাম').value).toBe('রহিমা');
    expect(field('ইমেইল').value).toBe('rahima@example.com');
    expect(field('ঠিকানা').value).toBe('বাড়ি ৫');
    expect(screen.queryByDisplayValue('abdul.karim@example.com')).toBeNull();
    expect(screen.queryByDisplayValue('হাবিব ট্রেডার্স')).toBeNull();
  });

  it('does not let people edit what cannot be saved', async () => {
    await open(makeApi());
    ['প্রথম নাম', 'শেষ নাম', 'প্রদর্শিত নাম', 'ইমেইল', 'ফোন নম্বর'].forEach((label) => {
      expect(field(label)).toHaveAttribute('readonly');
    });
    ['পদবী', 'বিবরণ', 'কোম্পানি/প্রতিষ্ঠানের নাম', 'ডিপার্টমেন্ট', 'বিভাগ/রাজ্য'].forEach((label) => {
      expect(field(label)).toBeDisabled();
    });
  });

  it('offers no password boxes and says the password cannot be changed here', async () => {
    await open(makeApi());
    expect(screen.queryByLabelText(/বর্তমান পাসওয়ার্ড|নতুন পাসওয়ার্ড/)).toBeNull();
    expect(screen.getByText(/পাসওয়ার্ড এখান থেকে এখনো পরিবর্তন করা যায় না/)).toBeInTheDocument();
  });

  it('has nothing to save until something changes', async () => {
    const api = makeApi();
    await open(api);
    expect(saveButton()).toBeDisabled();
    type('পোস্টাল কোড', '1207');
    expect(saveButton()).toBeEnabled();
  });

  it('saves a changed address on the server, then says so', async () => {
    const api = makeApi();
    await open(api);
    type('পোস্টাল কোড', '1207');
    fireEvent.click(saveButton());
    expect(await screen.findByText('ঠিকানা সংরক্ষণ হয়েছে')).toBeInTheDocument();
    expect(api.saveAddress).toHaveBeenCalledWith('a1', expect.objectContaining({ postalCode: '1207' }));
    expect(api.uploadAvatar).not.toHaveBeenCalled();
    await waitFor(() => expect(saveButton()).toBeDisabled());
  });

  it('shows the server message and no success when saving fails', async () => {
    const api = makeApi({ saveAddress: jest.fn().mockRejectedValue(new Error('সার্ভার মানেনি')) });
    await open(api);
    type('পোস্টাল কোড', '1207');
    fireEvent.click(saveButton());
    expect(await screen.findByText(/ঠিকানা সংরক্ষণ হয়নি: সার্ভার মানেনি/)).toBeInTheDocument();
    expect(screen.queryByText('ঠিকানা সংরক্ষণ হয়েছে')).toBeNull();
    expect(field('পোস্টাল কোড').value).toBe('1207');
    expect(saveButton()).toBeEnabled();
  });

  it('refuses to save an empty address line', async () => {
    const api = makeApi();
    await open(api);
    type('ঠিকানা', '  ');
    fireEvent.click(saveButton());
    expect(await screen.findByText('ঠিকানা লিখুন')).toBeInTheDocument();
    expect(api.saveAddress).not.toHaveBeenCalled();
  });

  it('creates the address once, then updates it', async () => {
    const api = makeApi({ listAddresses: jest.fn().mockResolvedValue([]) });
    await open(api);
    type('ঠিকানা', 'নতুন বাড়ি');
    fireEvent.click(saveButton());
    await waitFor(() => expect(saveButton()).toBeDisabled());
    expect(api.saveAddress).toHaveBeenLastCalledWith(null, expect.objectContaining({ country: 'BD' }));
    type('পোস্টাল কোড', '1300');
    fireEvent.click(saveButton());
    await waitFor(() => expect(api.saveAddress).toHaveBeenCalledTimes(2));
    expect(api.saveAddress.mock.calls[1][0]).toBe('a9');
  });

  it('keeps the address closed when it could not be loaded, so no duplicate is created', async () => {
    const api = makeApi({ listAddresses: jest.fn().mockRejectedValue(new Error('বন্ধ')) });
    await open(api);
    expect(screen.getByText(/ঠিকানা লোড করা যায়নি/)).toBeInTheDocument();
    expect(field('ঠিকানা')).toBeDisabled();
  });

  it('uploads a chosen picture only when saved', async () => {
    const api = makeApi();
    await open(api);
    const file = png();
    choosePicture(file);
    expect(api.uploadAvatar).not.toHaveBeenCalled();
    fireEvent.click(saveButton());
    expect(await screen.findByText('প্রোফাইল ছবি সংরক্ষণ হয়েছে')).toBeInTheDocument();
    expect(api.uploadAvatar).toHaveBeenCalledWith(file);
    expect(api.saveAddress).not.toHaveBeenCalled();
  });

  it('refuses a file that is not a picture', async () => {
    await open(makeApi());
    choosePicture(new File(['x'], 'doc.pdf', { type: 'application/pdf' }));
    expect(await screen.findByText(/JPG, PNG/)).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });

  it('says which part failed when only one of two saves works', async () => {
    const api = makeApi({ uploadAvatar: jest.fn().mockRejectedValue(new Error('ফাইল বড়')) });
    await open(api);
    choosePicture(png());
    type('পোস্টাল কোড', '1207');
    fireEvent.click(saveButton());
    expect(await screen.findByText(/ছবি সংরক্ষণ হয়নি: ফাইল বড়/)).toBeInTheDocument();
    expect(screen.getByText(/ঠিকানা সংরক্ষণ হয়েছে/)).toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
  });

  it('reset goes back to the saved values', async () => {
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    await open(makeApi());
    type('পোস্টাল কোড', '9999');
    fireEvent.click(screen.getByRole('button', { name: /রিসেট করুন/ }));
    expect(field('পোস্টাল কোড').value).toBe('1205');
    window.confirm.mockRestore();
  });

  it('shows an error with a retry when the account cannot be loaded', async () => {
    const getMe = jest.fn().mockRejectedValueOnce(new Error('সংযোগ নেই')).mockResolvedValue(ME);
    render(<MemoryRouter><ProfileSettingsPage api={makeApi({ getMe })} /></MemoryRouter>);
    expect(await screen.findByText(/সংযোগ নেই/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'আবার চেষ্টা করুন' }));
    expect(await screen.findByDisplayValue('01711111111')).toBeInTheDocument();
  });
});
