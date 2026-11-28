import React, { useMemo, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Container,
  Grid,
  Paper,
  Stack,
  SvgIcon,
  Typography,
} from '@mui/material';
import {
  Apple as AppleIcon,
  CheckCircleOutline as CheckIcon,
  Computer as ComputerIcon,
  Download as DownloadIcon,
  LaptopMac as LaptopMacIcon,
  PhoneAndroid as PhoneAndroidIcon,
  Shop as PlayStoreIcon,
  Window as WindowsIcon,
} from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import {
  DESKTOP_OS_ORDER,
  DESKTOP_POS_OPTIONS,
  MOBILE_APP_STORES,
  detectDesktopOS,
} from './downloadData';
import { LANDING_COLORS as C, LANDING_RADIUS as R, LandingFooter, LandingHeader } from './LandingChrome';

const LinuxTuxIcon = (props) => (
  <SvgIcon viewBox="0 0 24 24" data-testid="linux-tux-icon" {...props}>
    <path
      fill="#1d1d1d"
      d="M12 2c-2.5 0-4.2 1.8-4.2 4.3 0 1.1.3 2.1.6 3-.9 1.4-2.4 3.5-2.6 5.8-.2 1.7.7 3.2 2 3.9h8.4c1.3-.7 2.2-2.2 2-3.9-.2-2.3-1.7-4.4-2.6-5.8.3-.9.6-1.9.6-3C16.2 3.8 14.5 2 12 2z"
    />
    <ellipse cx="12" cy="14.5" rx="3.5" ry="4.1" fill="#ffffff" />
    <ellipse cx="10.4" cy="5.7" rx="0.9" ry="1.1" fill="#ffffff" />
    <ellipse cx="13.6" cy="5.7" rx="0.9" ry="1.1" fill="#ffffff" />
    <circle cx="10.5" cy="5.8" r="0.45" fill="#1d1d1d" />
    <circle cx="13.5" cy="5.8" r="0.45" fill="#1d1d1d" />
    <path fill="#f59e0b" d="M10.1 7.2c.6-.4 3.2-.4 3.8 0 .3.2.2.8-.2 1.1-.6.5-1.1.8-1.7.8s-1.1-.3-1.7-.8c-.4-.3-.5-.9-.2-1.1z" />
    <path fill="#f59e0b" d="M6.2 19.6c-.7.3-1.1 1-.6 1.5.5.4 2.2.5 3.3.3.7-.1 1.2-.5 1.1-1-.1-.6-.8-.9-1.6-1-.7-.1-1.5-.1-2.2.2zM17.8 19.6c.7.3 1.1 1 .6 1.5-.5.4-2.2.5-3.3.3-.7-.1-1.2-.5-1.1-1 .1-.6.8-.9 1.6-1 .7-.1 1.5-.1 2.2.2z" />
  </SvgIcon>
);

const OS_ICONS = {
  windows: WindowsIcon,
  macos: LaptopMacIcon,
  linux: LinuxTuxIcon,
};

const DownloadPage = ({ initialOs }) => {
  const { t } = useTranslation('landing');
  const detectedOs = useMemo(() => initialOs || detectDesktopOS(), [initialOs]);
  const [selectedOs, setSelectedOs] = useState(detectedOs);

  const activeOption = DESKTOP_POS_OPTIONS[selectedOs] || DESKTOP_POS_OPTIONS.windows;
  const ActiveOsIcon = OS_ICONS[activeOption.id] || ComputerIcon;
  const isDetectedSelection = activeOption.id === detectedOs;

  const activeNotes = t(`download.os.${activeOption.id}.notes`, {
    returnObjects: true,
    defaultValue: activeOption.notes,
  });

  return (
    <Box sx={{ bgcolor: '#ffffff', color: C.body, minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <LandingHeader />

      {/* Hero + Auto-detected Desktop POS Download */}
      <Box component="section" sx={{ py: { xs: 6, md: 9 }, borderBottom: `1px solid ${C.line}`, bgcolor: C.surface }}>
        <Container maxWidth="lg">
          <Box sx={{ maxWidth: 720, mb: 5 }}>
            <Chip
              data-testid="detected-os-badge"
              icon={<ComputerIcon sx={{ fontSize: 16 }} />}
              label={t('download.detectedOs', { os: DESKTOP_POS_OPTIONS[detectedOs]?.name || 'Windows' })}
              sx={{
                mb: 2,
                bgcolor: C.greenSoft,
                color: C.green,
                fontWeight: 600,
                borderRadius: R,
                '& .MuiChip-icon': { color: C.green },
              }}
            />
            <Typography
              component="h1"
              sx={{
                fontSize: { xs: '2rem', md: '2.75rem' },
                fontWeight: 700,
                color: C.ink,
                lineHeight: 1.2,
                mb: 2,
              }}
            >
              {t('download.title')}
            </Typography>
            <Typography sx={{ fontSize: '1.0625rem', lineHeight: 1.7, color: C.body }}>
              {t('download.subtitle')}
            </Typography>
          </Box>

          {/* OS Selector Pills */}
          <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap sx={{ mb: 3 }}>
            {DESKTOP_OS_ORDER.map((osKey) => {
              const opt = DESKTOP_POS_OPTIONS[osKey];
              const IconComp = OS_ICONS[osKey] || ComputerIcon;
              const isSelected = selectedOs === osKey;
              const isDetected = detectedOs === osKey;
              return (
                <Button
                  key={osKey}
                  variant={isSelected ? 'contained' : 'outlined'}
                  disableElevation
                  startIcon={<IconComp />}
                  onClick={() => setSelectedOs(osKey)}
                  sx={{
                    textTransform: 'none',
                    fontWeight: 600,
                    borderRadius: R,
                    px: 2.5,
                    py: 1,
                    bgcolor: isSelected ? C.ink : '#fff',
                    color: isSelected ? '#fff' : C.ink,
                    borderColor: isSelected ? C.ink : C.line,
                    '&:hover': {
                      bgcolor: isSelected ? C.ink : '#f2f4f7',
                      borderColor: C.ink,
                    },
                  }}
                >
                  {opt.name}
                  {isDetected ? ` ${t('download.defaultTag')}` : ''}
                </Button>
              );
            })}
          </Stack>

          {/* Primary / Default Desktop POS Card */}
          <Paper
            elevation={0}
            sx={{
              p: { xs: 3, md: 4 },
              borderRadius: R,
              border: `1.5px solid ${C.brand}`,
              bgcolor: '#fff',
            }}
          >
            <Grid container spacing={4} alignItems="center">
              <Grid item xs={12} md={7}>
                <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 1.5 }}>
                  <ActiveOsIcon sx={{ fontSize: 28, color: C.brand }} />
                  <Typography variant="h5" sx={{ fontWeight: 700, color: C.ink }}>
                    {t('download.desktopCardTitle', { os: activeOption.name })}
                  </Typography>
                  {isDetectedSelection && (
                    <Chip
                      size="small"
                      label={t('download.recommendedBadge')}
                      sx={{ bgcolor: C.brandSoft, color: C.brandDark, fontWeight: 600, borderRadius: R }}
                    />
                  )}
                </Stack>
                <Typography sx={{ fontSize: '0.9375rem', color: C.muted, mb: 2.5 }}>
                  {t(`download.os.${activeOption.id}.format`, { defaultValue: activeOption.format })} · {activeOption.version} · {t(`download.os.${activeOption.id}.requirements`, { defaultValue: activeOption.requirements })}
                </Typography>

                <Stack spacing={1} sx={{ mb: 3 }}>
                  {(Array.isArray(activeNotes) ? activeNotes : activeOption.notes).map((note) => (
                    <Stack key={note} direction="row" spacing={1.25} alignItems="center">
                      <CheckIcon sx={{ fontSize: 18, color: C.green }} />
                      <Typography sx={{ fontSize: '0.9375rem', color: C.ink }}>{note}</Typography>
                    </Stack>
                  ))}
                </Stack>

                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
                  <Button
                    data-testid="primary-pos-download"
                    component="a"
                    href={activeOption.downloadUrl}
                    download={activeOption.fileName}
                    variant="contained"
                    size="large"
                    disableElevation
                    startIcon={<DownloadIcon />}
                    sx={{
                      bgcolor: C.brand,
                      color: '#fff',
                      textTransform: 'none',
                      fontWeight: 600,
                      px: 3.5,
                      py: 1.4,
                      borderRadius: R,
                      '&:hover': { bgcolor: C.brandDark },
                    }}
                  >
                    {t(`download.os.${activeOption.id}.ctaLabel`, { defaultValue: activeOption.ctaLabel })}
                  </Button>
                  <Typography sx={{ fontSize: '0.8125rem', color: C.muted }}>
                    {t('download.fileLabel', { file: activeOption.fileName })}
                  </Typography>
                </Stack>
              </Grid>

              <Grid item xs={12} md={5}>
                <Box sx={{ bgcolor: C.surface, border: `1px solid ${C.line}`, borderRadius: R, p: 2.5 }}>
                  <Typography sx={{ fontSize: '0.875rem', fontWeight: 700, color: C.ink, mb: 1.5 }}>
                    {t('download.otherOsTitle')}
                  </Typography>
                  <Stack spacing={1.25}>
                    {DESKTOP_OS_ORDER.map((osKey) => {
                      const opt = DESKTOP_POS_OPTIONS[osKey];
                      const IconComp = OS_ICONS[osKey] || ComputerIcon;
                      return (
                        <Box
                          key={osKey}
                          component="a"
                          href={opt.downloadUrl}
                          download={opt.fileName}
                          sx={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            p: 1.25,
                            borderRadius: R,
                            border: `1px solid ${osKey === selectedOs ? C.brand : C.line}`,
                            bgcolor: '#fff',
                            textDecoration: 'none',
                            color: C.ink,
                            '&:hover': { borderColor: C.brand, bgcolor: C.brandSoft },
                          }}
                        >
                          <Stack direction="row" spacing={1.25} alignItems="center">
                            <IconComp sx={{ fontSize: 20, color: C.brand }} />
                            <Box>
                              <Typography sx={{ fontSize: '0.875rem', fontWeight: 600 }}>
                                {opt.name}
                              </Typography>
                              <Typography sx={{ fontSize: '0.75rem', color: C.muted }}>
                                {t(`download.os.${osKey}.format`, { defaultValue: opt.format })}
                              </Typography>
                            </Box>
                          </Stack>
                          <DownloadIcon sx={{ fontSize: 18, color: C.muted }} />
                        </Box>
                      );
                    })}
                  </Stack>
                </Box>
              </Grid>
            </Grid>
          </Paper>
        </Container>
      </Box>

      {/* Mobile App Section: Google Play & Apple App Store */}
      <Box component="section" sx={{ py: { xs: 6, md: 9 }, flex: 1 }}>
        <Container maxWidth="lg">
          <Box sx={{ maxWidth: 640, mb: 4 }}>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
              <PhoneAndroidIcon sx={{ fontSize: 20, color: C.brand }} />
              <Typography sx={{ fontSize: '0.8125rem', fontWeight: 700, color: C.brand }}>
                {t('download.mobileEyebrow')}
              </Typography>
            </Stack>
            <Typography variant="h4" sx={{ fontWeight: 700, color: C.ink, mb: 1.5 }}>
              {t('download.mobileTitle')}
            </Typography>
            <Typography sx={{ fontSize: '1rem', lineHeight: 1.7, color: C.body }}>
              {t('download.mobileSubtitle')}
            </Typography>
          </Box>

          <Grid container spacing={3}>
            {/* Google Play Store */}
            <Grid item xs={12} md={6}>
              <Paper
                elevation={0}
                sx={{
                  p: 3.5,
                  height: '100%',
                  borderRadius: R,
                  border: `1px solid ${C.line}`,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <Box>
                  <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 1.5 }}>
                    <PlayStoreIcon sx={{ fontSize: 30, color: C.green }} />
                    <Box>
                      <Typography sx={{ fontSize: '1.125rem', fontWeight: 700, color: C.ink }}>
                        {MOBILE_APP_STORES.googlePlay.storeName}
                      </Typography>
                      <Typography sx={{ fontSize: '0.8125rem', color: C.muted }}>
                        {t('download.stores.googlePlay.platform', { defaultValue: MOBILE_APP_STORES.googlePlay.platform })}
                      </Typography>
                    </Box>
                  </Stack>
                  <Typography sx={{ fontSize: '0.9375rem', lineHeight: 1.65, color: C.body, mb: 3 }}>
                    {t('download.stores.googlePlay.description', { defaultValue: MOBILE_APP_STORES.googlePlay.description })}
                  </Typography>
                </Box>
                <Button
                  data-testid="play-store-link"
                  component="a"
                  href={MOBILE_APP_STORES.googlePlay.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  variant="contained"
                  disableElevation
                  startIcon={<PlayStoreIcon />}
                  sx={{
                    alignSelf: 'flex-start',
                    bgcolor: C.ink,
                    color: '#fff',
                    textTransform: 'none',
                    fontWeight: 600,
                    px: 3,
                    py: 1.25,
                    borderRadius: R,
                    '&:hover': { bgcolor: C.navy },
                  }}
                >
                  {t('download.playCta')}
                </Button>
              </Paper>
            </Grid>

            {/* Apple App Store */}
            <Grid item xs={12} md={6}>
              <Paper
                elevation={0}
                sx={{
                  p: 3.5,
                  height: '100%',
                  borderRadius: R,
                  border: `1px solid ${C.line}`,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <Box>
                  <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 1.5 }}>
                    <AppleIcon sx={{ fontSize: 32, color: C.ink }} />
                    <Box>
                      <Typography sx={{ fontSize: '1.125rem', fontWeight: 700, color: C.ink }}>
                        {MOBILE_APP_STORES.appleAppStore.storeName}
                      </Typography>
                      <Typography sx={{ fontSize: '0.8125rem', color: C.muted }}>
                        {t('download.stores.appleAppStore.platform', { defaultValue: MOBILE_APP_STORES.appleAppStore.platform })}
                      </Typography>
                    </Box>
                  </Stack>
                  <Typography sx={{ fontSize: '0.9375rem', lineHeight: 1.65, color: C.body, mb: 3 }}>
                    {t('download.stores.appleAppStore.description', { defaultValue: MOBILE_APP_STORES.appleAppStore.description })}
                  </Typography>
                </Box>
                <Button
                  data-testid="app-store-link"
                  component="a"
                  href={MOBILE_APP_STORES.appleAppStore.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  variant="contained"
                  disableElevation
                  startIcon={<AppleIcon />}
                  sx={{
                    alignSelf: 'flex-start',
                    bgcolor: C.ink,
                    color: '#fff',
                    textTransform: 'none',
                    fontWeight: 600,
                    px: 3,
                    py: 1.25,
                    borderRadius: R,
                    '&:hover': { bgcolor: C.navy },
                  }}
                >
                  {t('download.appStoreCta')}
                </Button>
              </Paper>
            </Grid>
          </Grid>
        </Container>
      </Box>

      <LandingFooter />
    </Box>
  );
};

export default DownloadPage;
