import React, { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  Check as CheckIcon,
  PointOfSale as CashDrawerIcon,
  Print as PrinterIcon,
  QrCodeScanner as ScannerIcon,
  ShoppingBagOutlined as OrderIcon,
  VerifiedOutlined as VerifiedIcon,
  WhatsApp as WhatsAppIcon,
} from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import {
  ALL_HARDWARE_ITEMS,
  HARDWARE_BUNDLES,
  HARDWARE_COMPONENTS,
  buildHardwareWhatsAppUrl,
  formatBdt,
} from './hardwareData';
import {
  LANDING_COLORS as C,
  LANDING_RADIUS as R,
  PrimaryBtn,
  SecondaryBtn,
} from './LandingChrome';

const COMPONENT_ICONS = {
  'thermal-printer': PrinterIcon,
  'barcode-scanner': ScannerIcon,
  'cash-drawer': CashDrawerIcon,
};

const HardwareSection = () => {
  const { t, i18n } = useTranslation('landing');
  const lang = (i18n.resolvedLanguage || i18n.language || 'bn').slice(0, 2);

  const [selectedItemId, setSelectedItemId] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [form, setForm] = useState({ customerName: '', shopName: '', phone: '', address: '' });
  const [submitted, setSubmitted] = useState(false);

  const selectedItem = ALL_HARDWARE_ITEMS.find((i) => i.id === selectedItemId) || null;

  const openOrderModal = (itemId) => {
    setSelectedItemId(itemId);
    setQuantity(1);
    setSubmitted(false);
  };

  const closeOrderModal = () => {
    setSelectedItemId(null);
    setSubmitted(false);
  };

  const handleSubmitRequest = (e) => {
    e.preventDefault();
    if (!form.customerName.trim() || !form.phone.trim()) return;
    setSubmitted(true);
  };

  const orderTotal = selectedItem ? selectedItem.price * Math.max(1, Number(quantity) || 1) : 0;

  return (
    <Box
      component="section"
      id="hardware"
      sx={{
        py: { xs: 8, md: 12 },
        borderTop: `1px solid ${C.line}`,
        scrollMarginTop: 64,
      }}
    >
      <Container maxWidth="lg">
        {/* Section header */}
        <Box sx={{ maxWidth: 680, mb: { xs: 5, md: 6 } }}>
          <Typography
            sx={{
              fontSize: '0.8125rem',
              fontWeight: 600,
              color: C.brand,
              mb: 1.5,
            }}
          >
            {t('hardware.eyebrow')}
          </Typography>
          <Typography
            component="h2"
            sx={{
              fontSize: { xs: '1.75rem', sm: '2rem', md: '2.25rem' },
              fontWeight: 700,
              lineHeight: 1.25,
              letterSpacing: '-0.01em',
              color: C.ink,
              mb: 2,
            }}
          >
            {t('hardware.title')}
          </Typography>
          <Typography sx={{ fontSize: '1.0625rem', lineHeight: 1.7, color: C.body }}>
            {t('hardware.subtitle')}
          </Typography>
        </Box>

        {/* Tier 1: Ready Packages */}
        <Typography sx={{ fontSize: '0.9375rem', fontWeight: 700, color: C.ink, mb: 2 }}>
          {t('hardware.packagesHeading')}
        </Typography>
        <Grid container spacing={3} sx={{ mb: 6 }}>
          {HARDWARE_BUNDLES.map((bundle, idx) => {
            const highlighted = idx === 0;
            const itemName = t(`hardware.items.${bundle.id}.name`, { defaultValue: bundle.name });
            const includes = t(`hardware.items.${bundle.id}.includes`, {
              returnObjects: true,
              defaultValue: bundle.includes,
            });
            return (
              <Grid item xs={12} md={6} key={bundle.id}>
                <Paper
                  elevation={0}
                  sx={{
                    p: { xs: 3, md: 4 },
                    height: '100%',
                    borderRadius: R,
                    border: highlighted ? `1.5px solid ${C.brand}` : `1px solid ${C.line}`,
                    bgcolor: highlighted ? '#fff' : C.surface,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <Box>
                    <Box
                      sx={{
                        mb: 2.5,
                        p: 1.5,
                        borderRadius: R,
                        bgcolor: '#fff',
                        border: `1px solid ${C.line}`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        height: 200,
                      }}
                    >
                      <Box
                        component="img"
                        src={bundle.image}
                        alt={itemName}
                        loading="lazy"
                        sx={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                      />
                    </Box>

                    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
                      <Chip
                        size="small"
                        label={t(`hardware.items.${bundle.id}.badge`, { defaultValue: bundle.badge })}
                        sx={{
                          bgcolor: highlighted ? C.brandSoft : '#fff',
                          color: highlighted ? C.brandDark : C.ink,
                          border: highlighted ? 'none' : `1px solid ${C.line}`,
                          fontWeight: 600,
                          borderRadius: R,
                        }}
                      />
                      <Chip
                        size="small"
                        icon={<VerifiedIcon sx={{ fontSize: 15 }} />}
                        label={t('hardware.verifiedBadge')}
                        sx={{
                          bgcolor: C.greenSoft,
                          color: C.green,
                          fontWeight: 600,
                          borderRadius: R,
                          '& .MuiChip-icon': { color: C.green },
                        }}
                      />
                    </Stack>

                    <Typography variant="h6" sx={{ fontWeight: 700, color: C.ink, mb: 0.75 }}>
                      {itemName}
                    </Typography>
                    <Typography sx={{ fontSize: '0.9375rem', color: C.muted, mb: 2.5 }}>
                      {t(`hardware.items.${bundle.id}.subtitle`, { defaultValue: bundle.subtitle })}
                    </Typography>

                    <Stack direction="row" spacing={1.5} alignItems="baseline" sx={{ mb: 2.5 }}>
                      <Typography sx={{ fontSize: '1.875rem', fontWeight: 700, color: C.ink }}>
                        {formatBdt(bundle.price, lang)}
                      </Typography>
                      {bundle.regularPrice && (
                        <Typography sx={{ fontSize: '0.9375rem', color: C.muted, textDecoration: 'line-through' }}>
                          {formatBdt(bundle.regularPrice, lang)}
                        </Typography>
                      )}
                    </Stack>

                    <Stack spacing={1} sx={{ mb: 3 }}>
                      {(Array.isArray(includes) ? includes : bundle.includes).map((line) => (
                        <Stack key={line} direction="row" spacing={1.25} alignItems="flex-start">
                          <CheckIcon sx={{ fontSize: 18, color: C.brand, mt: '2px', flexShrink: 0 }} />
                          <Typography sx={{ fontSize: '0.9375rem', color: C.ink }}>{line}</Typography>
                        </Stack>
                      ))}
                    </Stack>
                  </Box>

                  <Box>
                    <Typography sx={{ fontSize: '0.8125rem', color: C.muted, mb: 1.5 }}>
                      {t(`hardware.items.${bundle.id}.warranty`, { defaultValue: bundle.warranty })}
                    </Typography>
                    {highlighted ? (
                      <PrimaryBtn
                        fullWidth
                        data-testid={`order-btn-${bundle.id}`}
                        startIcon={<OrderIcon />}
                        onClick={() => openOrderModal(bundle.id)}
                      >
                        {t('hardware.orderPackageBtn')}
                      </PrimaryBtn>
                    ) : (
                      <SecondaryBtn
                        fullWidth
                        data-testid={`order-btn-${bundle.id}`}
                        startIcon={<OrderIcon />}
                        onClick={() => openOrderModal(bundle.id)}
                      >
                        {t('hardware.orderPackageBtn')}
                      </SecondaryBtn>
                    )}
                  </Box>
                </Paper>
              </Grid>
            );
          })}
        </Grid>

        {/* Tier 2: Single Components */}
        <Typography sx={{ fontSize: '0.9375rem', fontWeight: 700, color: C.ink, mb: 2 }}>
          {t('hardware.componentsHeading')}
        </Typography>
        <Grid container spacing={3}>
          {HARDWARE_COMPONENTS.map((comp) => {
            const IconComp = COMPONENT_ICONS[comp.id] || OrderIcon;
            const compName = t(`hardware.items.${comp.id}.name`, { defaultValue: comp.name });
            const specs = t(`hardware.items.${comp.id}.specs`, {
              returnObjects: true,
              defaultValue: comp.specs,
            });
            return (
              <Grid item xs={12} md={4} key={comp.id}>
                <Paper
                  elevation={0}
                  sx={{
                    p: 3,
                    height: '100%',
                    borderRadius: R,
                    border: `1px solid ${C.line}`,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <Box>
                    <Box
                      sx={{
                        mb: 2,
                        p: 1.5,
                        borderRadius: R,
                        bgcolor: '#fff',
                        border: `1px solid ${C.line}`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        height: 170,
                      }}
                    >
                      <Box
                        component="img"
                        src={comp.image}
                        alt={compName}
                        loading="lazy"
                        sx={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                      />
                    </Box>

                    <Stack direction="row" spacing={1.25} alignItems="center" sx={{ mb: 1.5 }}>
                      <Box
                        sx={{
                          width: 36,
                          height: 36,
                          borderRadius: R,
                          bgcolor: C.brandSoft,
                          color: C.brand,
                          display: 'grid',
                          placeItems: 'center',
                        }}
                      >
                        <IconComp sx={{ fontSize: 20 }} />
                      </Box>
                      <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, color: C.brand }}>
                        {t(`hardware.items.${comp.id}.category`, { defaultValue: comp.category })}
                      </Typography>
                    </Stack>

                    <Typography sx={{ fontSize: '1.0625rem', fontWeight: 700, color: C.ink, mb: 1 }}>
                      {compName}
                    </Typography>

                    <Typography sx={{ fontSize: '1.5rem', fontWeight: 700, color: C.ink, mb: 2 }}>
                      {formatBdt(comp.price, lang)}
                    </Typography>

                    <Stack spacing={0.9} sx={{ mb: 3 }}>
                      {(Array.isArray(specs) ? specs : comp.specs).map((spec) => (
                        <Stack key={spec} direction="row" spacing={1} alignItems="flex-start">
                          <CheckIcon sx={{ fontSize: 16, color: C.green, mt: '3px', flexShrink: 0 }} />
                          <Typography sx={{ fontSize: '0.875rem', color: C.body }}>{spec}</Typography>
                        </Stack>
                      ))}
                    </Stack>
                  </Box>

                  <Box>
                    <Typography sx={{ fontSize: '0.8125rem', color: C.muted, mb: 1.5 }}>
                      {t(`hardware.items.${comp.id}.warranty`, { defaultValue: comp.warranty })}
                    </Typography>
                    <SecondaryBtn
                      fullWidth
                      data-testid={`order-btn-${comp.id}`}
                      startIcon={<OrderIcon />}
                      onClick={() => openOrderModal(comp.id)}
                    >
                      {t('hardware.orderBtn')}
                    </SecondaryBtn>
                  </Box>
                </Paper>
              </Grid>
            );
          })}
        </Grid>
      </Container>

      {/* Hardware Order / Inquiry Dialog */}
      <Dialog open={Boolean(selectedItem)} onClose={closeOrderModal} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 700, color: C.ink }}>
          {t('hardware.dialog.title')}
        </DialogTitle>
        <Box component="form" onSubmit={handleSubmitRequest}>
          <DialogContent dividers>
            {submitted ? (
              <Alert
                data-testid="hardware-order-success"
                severity="success"
                sx={{ borderRadius: R }}
              >
                {t('hardware.dialog.successMessage', { phone: form.phone })}
              </Alert>
            ) : (
              <Stack spacing={2}>
                <TextField
                  select
                  fullWidth
                  label={t('hardware.dialog.selectLabel')}
                  value={selectedItemId || ''}
                  onChange={(e) => setSelectedItemId(e.target.value)}
                >
                  {ALL_HARDWARE_ITEMS.map((item) => (
                    <MenuItem key={item.id} value={item.id}>
                      {`${t(`hardware.items.${item.id}.name`, { defaultValue: item.name })} — ${formatBdt(item.price, lang)}`}
                    </MenuItem>
                  ))}
                </TextField>

                <Stack direction="row" spacing={2} alignItems="center">
                  <TextField
                    label={t('hardware.dialog.quantityLabel')}
                    type="number"
                    inputProps={{ min: 1, max: 20 }}
                    value={quantity}
                    onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                    sx={{ width: 120 }}
                  />
                  <Box sx={{ flex: 1, p: 1.5, bgcolor: C.surface, border: `1px solid ${C.line}`, borderRadius: R }}>
                    <Typography sx={{ fontSize: '0.75rem', color: C.muted }}>{t('hardware.dialog.totalLabel')}</Typography>
                    <Typography data-testid="order-dialog-total" sx={{ fontSize: '1.125rem', fontWeight: 700, color: C.ink }}>
                      {formatBdt(orderTotal, lang)}
                    </Typography>
                  </Box>
                </Stack>

                <TextField
                  required
                  fullWidth
                  label={t('hardware.dialog.nameLabel')}
                  value={form.customerName}
                  onChange={(e) => setForm((f) => ({ ...f, customerName: e.target.value }))}
                />
                <TextField
                  fullWidth
                  label={t('hardware.dialog.shopLabel')}
                  value={form.shopName}
                  onChange={(e) => setForm((f) => ({ ...f, shopName: e.target.value }))}
                />
                <TextField
                  required
                  fullWidth
                  label={t('hardware.dialog.phoneLabel')}
                  placeholder="01XXXXXXXXX"
                  value={form.phone}
                  onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                />
                <TextField
                  fullWidth
                  label={t('hardware.dialog.addressLabel')}
                  value={form.address}
                  onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                />
              </Stack>
            )}
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2, gap: 1, flexWrap: 'wrap' }}>
            <Button onClick={closeOrderModal} sx={{ textTransform: 'none', color: C.body }}>
              {t('hardware.dialog.close')}
            </Button>
            {!submitted && selectedItem && (
              <>
                <Button
                  component="a"
                  href={buildHardwareWhatsAppUrl({
                    item: {
                      ...selectedItem,
                      name: t(`hardware.items.${selectedItem.id}.name`, { defaultValue: selectedItem.name }),
                    },
                    quantity,
                    ...form,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  variant="outlined"
                  startIcon={<WhatsAppIcon />}
                  sx={{
                    textTransform: 'none',
                    fontWeight: 600,
                    borderRadius: R,
                    color: C.green,
                    borderColor: C.green,
                    '&:hover': { borderColor: C.green, bgcolor: C.greenSoft },
                  }}
                >
                  {t('hardware.dialog.whatsappBtn')}
                </Button>
                <PrimaryBtn type="submit">
                  {t('hardware.dialog.submitBtn')}
                </PrimaryBtn>
              </>
            )}
          </DialogActions>
        </Box>
      </Dialog>
    </Box>
  );
};

export default HardwareSection;
