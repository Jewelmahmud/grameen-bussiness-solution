import React, { useEffect, useState } from 'react';
import { Alert, Autocomplete, Box, Chip, Grid, TextField, Typography } from '@mui/material';
import { PACK_META } from '../config/packs';
import {
  businessTypesOf,
  displayIndustryName,
  getWebsiteLanguage,
  groupsFromCatalog,
  packsForSelection,
  subIndustriesOf,
} from './industryData';

const COPY = {
  bn: {
    groupLabel: 'ইন্ডাস্ট্রি গ্রুপ',
    groupPlaceholder: 'ইন্ডাস্ট্রি গ্রুপ বেছে নিন',
    subLabel: 'সাব-ইন্ডাস্ট্রি',
    subPlaceholder: 'সাব-ইন্ডাস্ট্রি বেছে নিন',
    typeLabel: 'ব্যবসার ধরন',
    typePlaceholder: 'ব্যবসার ধরন বেছে নিন',
    plannedNotice: 'এই খাতের কিছু বিশেষ প্যাক শীঘ্রই যুক্ত হচ্ছে — এখন থেকেই মূল ERP ফিচারগুলো ব্যবহার করতে পারবেন।',
    packsHeading: 'এই ব্যবসার ধরনের অন্তর্ভুক্ত প্যাকসমূহ:',
    comingSoon: 'শীঘ্রই আসছে',
  },
  en: {
    groupLabel: 'Industry Group',
    groupPlaceholder: 'Select industry group',
    subLabel: 'Sub-Industry',
    subPlaceholder: 'Select sub-industry',
    typeLabel: 'Business Type',
    typePlaceholder: 'Select business type',
    plannedNotice: 'Some specialized packs for this sector are coming soon — you can use the core ERP features right away.',
    packsHeading: 'Included capability packs for this business type:',
    comingSoon: 'Coming soon',
  },
};

/** Match either English or Bangla name regardless of active UI language. */
const bilingualFilter = (options, { inputValue }) => {
  const q = String(inputValue || '').trim().toLowerCase();
  if (!q) return options;
  return options.filter((o) => {
    const en = String(o?.name || '').toLowerCase();
    const bn = String(o?.nameBn || '').toLowerCase();
    return en.includes(q) || bn.includes(q);
  });
};

/**
 * 3-step cascading selector: Industry Group -> Sub-industry -> Business Type.
 * Automatically renders Bangla or English based on website language (`preferredLanguage`).
 */
const IndustrySelector = ({
  catalog,
  value,
  onChange,
  loading = false,
  error = '',
  compact = false,
  language,
}) => {
  const [siteLang, setSiteLang] = useState(() => getWebsiteLanguage());

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const syncLang = () => setSiteLang(getWebsiteLanguage());
    const onStorage = (e) => { if (!e.key || e.key === 'preferredLanguage') syncLang(); };
    window.addEventListener('preferredLanguageChanged', syncLang);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('preferredLanguageChanged', syncLang);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const lang = language === 'en' ? 'en' : language === 'bn' ? 'bn' : siteLang;
  const copy = COPY[lang];

  const groups = groupsFromCatalog(catalog);
  const groupId = value?.groupId || '';
  const subIndustryId = value?.subIndustryId || '';
  const businessTypeUuid = value?.businessTypeUuid || '';

  const selectedGroup = groups.find((g) => g.id === groupId) || null;
  const subIndustries = subIndustriesOf(catalog, groupId);
  const selectedSub = subIndustries.find((s) => s.id === subIndustryId) || null;
  const businessTypes = businessTypesOf(catalog, groupId, subIndustryId);
  const selectedType = businessTypes.find((t) => t.businessTypeUuid === businessTypeUuid) || null;

  const packIds = packsForSelection(catalog, groupId, subIndustryId, businessTypeUuid);

  const emit = (next) => {
    if (typeof onChange === 'function') onChange(next);
  };

  const handleGroupChange = (_, nextGroup) => {
    emit({
      groupId: nextGroup?.id || '',
      subIndustryId: '',
      businessTypeUuid: '',
      businessTypeName: '',
      businessTypeNameEn: '',
      businessTypeNameBn: null,
      packs: [],
    });
  };

  const handleSubChange = (_, nextSub) => {
    emit({
      groupId,
      subIndustryId: nextSub?.id || '',
      businessTypeUuid: '',
      businessTypeName: '',
      businessTypeNameEn: '',
      businessTypeNameBn: null,
      packs: [],
    });
  };

  const handleTypeChange = (_, nextType) => {
    const nextUuid = nextType?.businessTypeUuid || '';
    emit({
      groupId,
      subIndustryId,
      businessTypeUuid: nextUuid,
      businessTypeName: nextType ? displayIndustryName(nextType, lang) : '',
      businessTypeNameEn: nextType?.name || '',
      businessTypeNameBn: nextType?.nameBn || null,
      packs: nextUuid ? packsForSelection(catalog, groupId, subIndustryId, nextUuid) : [],
    });
  };

  return (
    <Box>
      {error && (
        <Alert severity="warning" sx={{ mb: 1.5 }}>
          {error}
        </Alert>
      )}
      <Grid container spacing={1.5}>
        <Grid item xs={12} md={4}>
          <Autocomplete
            fullWidth
            size={compact ? 'small' : 'medium'}
            loading={loading}
            openOnFocus
            options={groups}
            filterOptions={bilingualFilter}
            getOptionLabel={(o) => displayIndustryName(o, lang)}
            isOptionEqualToValue={(a, b) => a?.id === b?.id}
            value={selectedGroup}
            onChange={handleGroupChange}
            renderInput={(params) => (
              <TextField {...params} label={copy.groupLabel} placeholder={copy.groupPlaceholder} />
            )}
          />
        </Grid>

        <Grid item xs={12} md={4}>
          <Autocomplete
            fullWidth
            size={compact ? 'small' : 'medium'}
            disabled={!groupId}
            openOnFocus
            options={subIndustries}
            filterOptions={bilingualFilter}
            getOptionLabel={(o) => displayIndustryName(o, lang)}
            isOptionEqualToValue={(a, b) => a?.id === b?.id}
            value={selectedSub}
            onChange={handleSubChange}
            renderInput={(params) => (
              <TextField {...params} label={copy.subLabel} placeholder={copy.subPlaceholder} />
            )}
          />
        </Grid>

        <Grid item xs={12} md={4}>
          <Autocomplete
            fullWidth
            size={compact ? 'small' : 'medium'}
            disabled={!subIndustryId}
            openOnFocus
            options={businessTypes}
            filterOptions={bilingualFilter}
            getOptionLabel={(o) => displayIndustryName(o, lang)}
            isOptionEqualToValue={(a, b) => a?.businessTypeUuid === b?.businessTypeUuid}
            value={selectedType}
            onChange={handleTypeChange}
            renderInput={(params) => (
              <TextField {...params} label={copy.typeLabel} placeholder={copy.typePlaceholder} />
            )}
          />
        </Grid>
      </Grid>

      {selectedSub && selectedSub.status === 'planned' && (
        <Alert severity="info" sx={{ mt: 1.5 }}>
          {copy.plannedNotice}
        </Alert>
      )}

      {selectedType && packIds.length > 0 && (
        <Box sx={{ mt: 1.5 }}>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.75 }}>
            {copy.packsHeading}
          </Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
            {packIds.map((id) => {
              const meta = PACK_META[id];
              const packInfo = catalog?.packs?.[id];
              const labelBase = lang === 'en'
                ? (meta?.nameEn || packInfo?.name || id)
                : (meta?.nameBn || packInfo?.name || id);
              const comingSoon = meta ? meta.comingSoon : packInfo?.buildState === 'not_built';
              return (
                <Chip
                  key={id}
                  size="small"
                  variant="outlined"
                  color={comingSoon ? 'default' : 'primary'}
                  label={comingSoon ? `${labelBase} · ${copy.comingSoon}` : labelBase}
                />
              );
            })}
          </Box>
        </Box>
      )}
    </Box>
  );
};

export default IndustrySelector;
