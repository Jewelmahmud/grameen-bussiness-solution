import React, { useState } from 'react';
import {
  Box,
  Typography,
  Grid,
  Card,
  CardContent,
  CardActions,
  Chip,
  Alert,
  Divider,
  LinearProgress,
  Switch
} from '@mui/material';
import {
  Verified as VerifiedIcon,
  Extension as ExtensionIcon
} from '@mui/icons-material';
import { useModules } from '../../contexts/ModuleContext';
import { MODULES, MODULE_CATEGORIES, getModuleById } from '../../config/modules';
import ModuleIcon from '../../components/ModuleIcon';

const ModuleManagementPage = () => {
  const {
    isModuleEnabled,
    enableModule,
    disableModule,
    loading: modulesLoading
  } = useModules();
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState(null);

  // Group all modules by category
  const allModulesList = Object.values(MODULES);
  const totalModuleCount = allModulesList.length;
  const enabledCount = allModulesList.filter((m) => isModuleEnabled(m.id)).length;

  // Why a switch cannot be flipped: a core module, a needed module that is off, or other modules using it.
  const lockFor = (module) => {
    if (module.required) return { locked: true, hint: 'মূল মডিউল, বন্ধ করা যায় না' };
    if (isModuleEnabled(module.id)) {
      const users = allModulesList.filter((m) => (m.dependencies || []).includes(module.id) && isModuleEnabled(m.id));
      if (users.length) return { locked: true, hint: `ব্যবহার করছে: ${users.map((m) => m.nameBn).join(', ')}` };
    } else {
      const missing = (module.dependencies || []).filter((dep) => !isModuleEnabled(dep));
      if (missing.length) {
        return { locked: true, hint: `আগে চালু করুন: ${missing.map((d) => getModuleById(d)?.nameBn || d).join(', ')}` };
      }
    }
    return { locked: false, hint: null };
  };

  const handleToggle = async (module, turnOn) => {
    setBusyId(module.id);
    setError(null);
    try {
      if (turnOn) await enableModule(module.id);
      else await disableModule(module.id);
    } catch (e) {
      setError(e.message || 'মডিউল পরিবর্তন করা যায়নি');
    } finally {
      setBusyId(null);
    }
  };

  const modulesByCategory = allModulesList.reduce((acc, module) => {
    const categoryKey = module.category || 'core';
    if (!acc[categoryKey]) {
      acc[categoryKey] = [];
    }
    acc[categoryKey].push(module);
    return acc;
  }, {});

  if (modulesLoading) {
    return (
      <Box sx={{ p: 3 }}>
        <LinearProgress />
        <Typography variant="body2" color="text.secondary" sx={{ mt: 2, textAlign: 'center' }}>
          মডিউল লোড হচ্ছে...
        </Typography>
      </Box>
    );
  }

  return (
    <Box>
      {/* Header Info */}
      <Box sx={{ mb: 4 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1 }}>
          <ExtensionIcon color="primary" sx={{ fontSize: 32 }} />
          <Typography variant="h4" sx={{ fontWeight: 600 }}>
            সিস্টেম মডিউলসমূহ (System Modules)
          </Typography>
        </Box>
        <Typography variant="body1" color="text.secondary" sx={{ mb: 2.5 }}>
          আপনার ব্যবসার যে মডিউলগুলো দরকার সেগুলো চালু রাখুন, বাকিগুলো বন্ধ করুন। একটি মডিউল অন্যটির ওপর নির্ভর করলে আগে সেটি চালু করতে হবে। কোন মডিউল ব্যবহার করা যাবে তা আপনার প্ল্যান ঠিক করে।
        </Typography>
        {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>{error}</Alert>}

        <Alert
          severity="success"
          icon={<VerifiedIcon fontSize="inherit" />}
          sx={{
            borderRadius: 2,
            backgroundColor: 'rgba(46, 125, 50, 0.08)',
            border: '1px solid rgba(46, 125, 50, 0.25)',
            '& .MuiAlert-message': { width: '100%' }
          }}
        >
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, color: 'success.dark' }}>
                {totalModuleCount}টির মধ্যে {enabledCount}টি মডিউল চালু আছে
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
                বন্ধ করা মডিউল মেনুতে দেখা যাবে না। আপনার তথ্য মুছে যাবে না, আবার চালু করলে ফিরে পাবেন।
              </Typography>
            </Box>
          </Box>
        </Alert>
      </Box>

      {/* Module Categories */}
      {Object.entries(MODULE_CATEGORIES).map(([categoryKey, category]) => {
        const categoryModules = modulesByCategory[categoryKey] || [];
        if (categoryModules.length === 0) return null;

        return (
          <Box key={categoryKey} sx={{ mb: 4.5 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', mb: 2.5 }}>
              <Box
                sx={{
                  width: 5,
                  height: 28,
                  backgroundColor: category.color,
                  mr: 1.5,
                  borderRadius: 1
                }}
              />
              <Typography variant="h6" sx={{ fontWeight: 700, color: category.color }}>
                {category.nameBn} ({category.name})
              </Typography>
              <Chip
                label={`${categoryModules.length}টি মডিউল`}
                size="small"
                sx={{
                  ml: 2,
                  bgcolor: `${category.color}18`,
                  color: category.color,
                  fontWeight: 600,
                  fontSize: '0.75rem'
                }}
              />
            </Box>

            <Grid container spacing={2.5}>
              {categoryModules.map((module) => {
                const isEnabled = isModuleEnabled(module.id);
                const lock = lockFor(module);

                return (
                  <Grid item xs={12} sm={6} md={4} key={module.id}>
                    <Card
                      sx={{
                        height: '100%',
                        display: 'flex',
                        flexDirection: 'column',
                        borderRadius: 2,
                        border: '1.5px solid',
                        borderColor: isEnabled ? `${category.color}40` : 'divider',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                        transition: 'all 0.2s ease-in-out',
                        '&:hover': {
                          boxShadow: '0 6px 16px rgba(0,0,0,0.08)',
                          borderColor: category.color
                        }
                      }}
                    >
                      <CardContent sx={{ flexGrow: 1, pb: 1.5 }}>
                        <Box sx={{ display: 'flex', alignItems: 'flex-start', mb: 1.5 }}>
                          <Box
                            sx={{
                              p: 1.2,
                              borderRadius: 2,
                              bgcolor: `${category.color}14`,
                              color: category.color,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              mr: 1.5
                            }}
                          >
                            <ModuleIcon moduleId={module.id} />
                          </Box>
                          <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                            <Typography variant="subtitle1" sx={{ fontWeight: 700, lineHeight: 1.3 }}>
                              {module.nameBn}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                              {module.name}
                            </Typography>
                          </Box>
                          <Switch
                            checked={isEnabled}
                            disabled={lock.locked || busyId === module.id}
                            onChange={(e) => handleToggle(module, e.target.checked)}
                            inputProps={{ 'aria-label': module.nameBn }}
                            color="success"
                            sx={{ ml: 1, flexShrink: 0 }}
                          />
                        </Box>

                        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5, minHeight: 38, fontSize: '0.84rem' }}>
                          {module.descriptionBn || module.description}
                        </Typography>

                        {module.routes && module.routes.length > 0 && (
                          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                            {module.routes.slice(0, 2).map((route) => (
                              <Chip
                                key={route}
                                label={route.replace('/business/dashboard/', '').replace('/business/', '')}
                                size="small"
                                sx={{
                                  fontSize: '0.68rem',
                                  height: 20,
                                  bgcolor: 'action.hover',
                                  color: 'text.secondary'
                                }}
                              />
                            ))}
                          </Box>
                        )}
                      </CardContent>

                      <Divider sx={{ borderStyle: 'dashed' }} />

                      <CardActions sx={{ justifyContent: 'space-between', px: 2, py: 1.2, bgcolor: 'background.default' }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                          <Box
                            sx={{
                              width: 8,
                              height: 8,
                              borderRadius: '50%',
                              bgcolor: isEnabled ? 'success.main' : 'text.disabled'
                            }}
                          />
                          <Typography variant="caption" sx={{ fontWeight: 600, color: isEnabled ? 'success.dark' : 'text.secondary' }}>
                            {isEnabled ? 'চালু' : 'বন্ধ'}
                          </Typography>
                        </Box>

                        {lock.hint && (
                          <Typography variant="caption" color="text.secondary" sx={{ textAlign: 'right' }}>
                            {lock.hint}
                          </Typography>
                        )}
                      </CardActions>
                    </Card>
                  </Grid>
                );
              })}
            </Grid>
          </Box>
        );
      })}
    </Box>
  );
};

export default ModuleManagementPage;
