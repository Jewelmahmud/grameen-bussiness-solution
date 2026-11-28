import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Box,
  Typography,
  Grid,
  TextField,
  Button,
  Card,
  CardContent,
  Avatar,
  Alert,
  Snackbar,
  InputAdornment,
  CircularProgress,
} from '@mui/material';
import {
  Save as SaveIcon,
  Person as PersonIcon,
  Email as EmailIcon,
  Phone as PhoneIcon,
  LocationOn as LocationIcon,
  PhotoCamera as PhotoCameraIcon,
  Refresh as RefreshIcon,
  Lock as LockIcon
} from '@mui/icons-material';
import { getAuthApiBaseUrl } from '../../config/api';
import profileApi from '../../profile/profileApi';
import {
  addressToForm, avatarCrossOrigin, pickAddress, pictureError, sameAddress,
} from '../../profile/profileData';

const NOT_STORED = 'এখনো সংরক্ষণ করা যায় না';
const COUNTRY_NAMES = { BD: 'বাংলাদেশ', IN: 'ভারত', NP: 'নেপাল', LK: 'শ্রীলঙ্কা' };

const SectionTitle = ({ icon, children }) => (
  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 3 }}>
    {icon}
    <Typography variant="h6" sx={{ fontWeight: 600 }}>
      {children}
    </Typography>
  </Box>
);

const adornment = (icon) => ({
  startAdornment: <InputAdornment position="start">{icon}</InputAdornment>,
});

/** A value kept by the Grameen account: shown, never edited here. */
const AccountField = ({ label, value, icon }) => (
  <TextField
    label={label}
    fullWidth
    value={value || ''}
    InputProps={{ readOnly: true, ...adornment(icon) }}
  />
);

/** A field that nothing stores yet. */
const UnsavedField = ({ label, ...props }) => (
  <TextField label={label} fullWidth disabled value="" helperText={NOT_STORED} {...props} />
);

const ProfileSettingsPage = ({ api = profileApi }) => {
  const [me, setMe] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [addressId, setAddressId] = useState(null);
  const [saved, setSaved] = useState(addressToForm(null));
  const [form, setForm] = useState(addressToForm(null));
  const [addressLoadError, setAddressLoadError] = useState('');
  const [picture, setPicture] = useState(null); // { file, preview }
  const [lineError, setLineError] = useState('');
  const [saving, setSaving] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });

  const notify = (message, severity) => setSnackbar({ open: true, message, severity });

  const load = useCallback(async () => {
    setLoadError('');
    setAddressLoadError('');
    const [account, addresses] = await Promise.allSettled([api.getMe(), api.listAddresses()]);
    if (account.status === 'rejected') {
      setLoadError(account.reason.message);
      return;
    }
    if (addresses.status === 'rejected') {
      setAddressLoadError(addresses.reason.message);
    } else {
      const address = pickAddress(addresses.value);
      setAddressId(address?.id || null);
      setSaved(addressToForm(address));
      setForm(addressToForm(address));
    }
    setMe(account.value);
  }, [api]);

  useEffect(() => { load(); }, [load]);

  const addressChanged = !sameAddress(form, saved);
  const changed = addressChanged || Boolean(picture);

  const handleAddress = (key) => (event) => {
    setForm((prev) => ({ ...prev, [key]: event.target.value }));
    if (key === 'addressLine1') setLineError('');
  };

  const handlePicture = (event) => {
    const file = event.target.files[0];
    event.target.value = ''; // choosing the same file again must still fire
    if (!file) return;
    const problem = pictureError(file);
    if (problem) {
      notify(problem, 'error');
      return;
    }
    setPicture({ file, preview: null });
    const reader = new FileReader();
    reader.onloadend = () => {
      setPicture((prev) => (prev?.file === file ? { file, preview: reader.result } : prev));
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    if (addressChanged && !form.addressLine1.trim()) {
      setLineError('ঠিকানা লিখুন');
      return;
    }
    setSaving(true);
    const done = [];
    const failed = [];

    if (picture) {
      try {
        const avatar = await api.uploadAvatar(picture.file);
        setMe((prev) => ({ ...prev, avatar }));
        setPicture(null);
        done.push('প্রোফাইল ছবি');
      } catch (error) {
        failed.push(`ছবি সংরক্ষণ হয়নি: ${error.message}`);
      }
    }

    if (addressChanged) {
      try {
        const address = await api.saveAddress(addressId, form);
        setAddressId(address.id);
        setSaved(addressToForm(address));
        setForm(addressToForm(address));
        done.push('ঠিকানা');
      } catch (error) {
        failed.push(`ঠিকানা সংরক্ষণ হয়নি: ${error.message}`);
      }
    }

    const success = done.length ? `${done.join(' ও ')} সংরক্ষণ হয়েছে` : '';
    notify([...failed, success].filter(Boolean).join('। '), failed.length ? 'error' : 'success');
    setSaving(false);
  };

  const handleReset = () => {
    if (window.confirm('আপনি কি নিশ্চিত যে আপনি সমস্ত পরিবর্তন বাতিল করতে চান?')) {
      setForm(saved);
      setPicture(null);
      setLineError('');
      notify('ফর্ম রিসেট করা হয়েছে', 'info');
    }
  };

  if (loadError) {
    return (
      <Alert
        severity="error"
        action={<Button color="inherit" onClick={load}>আবার চেষ্টা করুন</Button>}
      >
        প্রোফাইল লোড করা যায়নি: {loadError}
      </Alert>
    );
  }

  if (!me) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  const displayName = [me.firstName, me.lastName].filter(Boolean).join(' ');
  const addressLocked = Boolean(addressLoadError) || saving;

  return (
    <Box>
      {/* Header Section */}
      <Box sx={{ mb: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
        <Typography variant="h4" sx={{ fontWeight: 600 }}>
          প্রোফাইল সেটিংস
        </Typography>
        <Box sx={{ display: 'flex', gap: 2 }}>
          <Button
            variant="outlined"
            startIcon={<RefreshIcon />}
            onClick={handleReset}
            disabled={!changed || saving}
          >
            রিসেট করুন
          </Button>
          <Button
            variant="contained"
            startIcon={<SaveIcon />}
            onClick={handleSave}
            disabled={!changed || saving}
          >
            {saving ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}
          </Button>
        </Box>
      </Box>

      <Grid container spacing={3}>
        {/* Profile Picture Card */}
        <Grid item xs={12} md={4}>
          <Card>
            <CardContent sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', p: 3 }}>
              <Avatar
                src={picture?.preview || me.avatar || undefined}
                imgProps={{
                  crossOrigin: picture ? undefined : avatarCrossOrigin(me.avatar, getAuthApiBaseUrl()),
                }}
                sx={{ width: 120, height: 120, mb: 2, bgcolor: 'primary.main' }}
              >
                <PersonIcon sx={{ fontSize: 60 }} />
              </Avatar>

              <input
                accept=".jpg,.jpeg,.png,.webp,.heic"
                style={{ display: 'none' }}
                id="profile-picture-upload"
                data-testid="avatar-input"
                type="file"
                disabled={saving}
                onChange={handlePicture}
              />
              <label htmlFor="profile-picture-upload">
                <Button
                  variant="outlined"
                  component="span"
                  startIcon={<PhotoCameraIcon />}
                  disabled={saving}
                  sx={{ mb: 2 }}
                >
                  ছবি পরিবর্তন করুন
                </Button>
              </label>
              {picture && (
                <Typography variant="caption" color="text.secondary" sx={{ mb: 1 }}>
                  {picture.file.name} — “সংরক্ষণ করুন” চাপলে আপলোড হবে
                </Typography>
              )}

              <Typography variant="h6" sx={{ fontWeight: 600, mb: 1 }}>
                {displayName}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {me.email}
              </Typography>
            </CardContent>
          </Card>
        </Grid>

        {/* Personal Information */}
        <Grid item xs={12} md={8}>
          <Card>
            <CardContent>
              <SectionTitle icon={<PersonIcon color="primary" />}>ব্যক্তিগত তথ্য</SectionTitle>
              <Alert severity="info" sx={{ mb: 2 }}>
                নাম, ইমেইল ও ফোন নম্বর আপনার গ্রামীণ অ্যাকাউন্টের তথ্য। এখান থেকে এখনো পরিবর্তন করা যায় না।
              </Alert>

              <Grid container spacing={2}>
                <Grid item xs={12} sm={6}>
                  <AccountField label="প্রথম নাম" value={me.firstName} icon={<PersonIcon />} />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <AccountField label="শেষ নাম" value={me.lastName} icon={<PersonIcon />} />
                </Grid>
                <Grid item xs={12}>
                  <AccountField label="প্রদর্শিত নাম" value={displayName} icon={<PersonIcon />} />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <AccountField label="ইমেইল" value={me.email} icon={<EmailIcon />} />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <AccountField label="ফোন নম্বর" value={me.phone} icon={<PhoneIcon />} />
                </Grid>
                <Grid item xs={12}>
                  <UnsavedField label="পদবী" />
                </Grid>
                <Grid item xs={12}>
                  <UnsavedField label="বিবরণ" multiline rows={3} />
                </Grid>
              </Grid>
            </CardContent>
          </Card>
        </Grid>

        {/* Address Information */}
        <Grid item xs={12}>
          <Card>
            <CardContent>
              <SectionTitle icon={<LocationIcon color="primary" />}>ঠিকানা তথ্য</SectionTitle>
              {addressLoadError && (
                <Alert
                  severity="error"
                  sx={{ mb: 2 }}
                  action={<Button color="inherit" onClick={load}>আবার চেষ্টা করুন</Button>}
                >
                  ঠিকানা লোড করা যায়নি: {addressLoadError}
                </Alert>
              )}

              <Grid container spacing={2}>
                <Grid item xs={12}>
                  <TextField
                    label="ঠিকানা"
                    fullWidth
                    multiline
                    rows={2}
                    value={form.addressLine1}
                    onChange={handleAddress('addressLine1')}
                    disabled={addressLocked}
                    error={!!lineError}
                    helperText={lineError}
                    InputProps={adornment(<LocationIcon />)}
                  />
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                  <TextField
                    label="এলাকা / শহর"
                    fullWidth
                    value={form.addressLine2}
                    onChange={handleAddress('addressLine2')}
                    disabled={addressLocked}
                  />
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                  <UnsavedField label="বিভাগ/রাজ্য" />
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                  <TextField
                    label="পোস্টাল কোড"
                    fullWidth
                    value={form.postalCode}
                    onChange={handleAddress('postalCode')}
                    disabled={addressLocked}
                  />
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                  <TextField
                    label="দেশ"
                    fullWidth
                    value={COUNTRY_NAMES[form.country] || form.country}
                    InputProps={{ readOnly: true }}
                  />
                </Grid>
              </Grid>
            </CardContent>
          </Card>
        </Grid>

        {/* Company Information */}
        <Grid item xs={12} md={6}>
          <Card>
            <CardContent>
              <SectionTitle icon={<PersonIcon color="primary" />}>কোম্পানি তথ্য</SectionTitle>
              <Grid container spacing={2}>
                <Grid item xs={12}>
                  <UnsavedField label="কোম্পানি/প্রতিষ্ঠানের নাম" />
                </Grid>
                <Grid item xs={12}>
                  <UnsavedField label="ডিপার্টমেন্ট" />
                </Grid>
                <Grid item xs={12}>
                  <Button component={Link} to="/business/dashboard/settings/business">
                    ব্যবসার তথ্য পরিবর্তন করুন
                  </Button>
                </Grid>
              </Grid>
            </CardContent>
          </Card>
        </Grid>

        {/* Change Password */}
        <Grid item xs={12} md={6}>
          <Card>
            <CardContent>
              <SectionTitle icon={<LockIcon color="primary" />}>পাসওয়ার্ড পরিবর্তন</SectionTitle>
              <Alert severity="info">
                পাসওয়ার্ড এখান থেকে এখনো পরিবর্তন করা যায় না।
              </Alert>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Snackbar */}
      <Snackbar
        open={snackbar.open}
        autoHideDuration={6000}
        onClose={() => setSnackbar({ ...snackbar, open: false })}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert onClose={() => setSnackbar({ ...snackbar, open: false })} severity={snackbar.severity}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};

export default ProfileSettingsPage;
