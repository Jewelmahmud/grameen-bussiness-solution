import React from 'react';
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
  LinearProgress
} from '@mui/material';
import {
  CheckCircle as CheckCircleIcon,
  Verified as VerifiedIcon,
  AutoAwesome as AutoAwesomeIcon,
  Extension as ExtensionIcon
} from '@mui/icons-material';
import { useModules } from '../../contexts/ModuleContext';
import { MODULES, MODULE_CATEGORIES } from '../../config/modules';
import ModuleIcon from '../../components/ModuleIcon';

const ModuleManagementPage = () => {
  const { 
    isModuleEnabled, 
    loading: modulesLoading 
  } = useModules();

  // Group all modules by category
  const allModulesList = Object.values(MODULES);
  const totalModuleCount = allModulesList.length;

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
          অ্যাপ্লিকেশনের সকল মডিউল ডিফল্টভাবে সক্রিয় এবং অন্তর্ভুক্ত রয়েছে। ব্যবহারকারীকে কোনো মডিউল ম্যানুয়ালি অন বা অফ করতে হবে না। পরবর্তীতে সাবস্ক্রিপশন প্ল্যান অনুযায়ী স্বয়ংক্রিয়ভাবে মডিউল অ্যাক্সেস নিয়ন্ত্রিত হবে।
        </Typography>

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
                সকল {totalModuleCount}টি মডিউল বর্তমানে অন্তর্ভুক্ত ও সক্রিয় রয়েছে
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
                ব্যবহারকারীর জন্য ফুল-ফিচার অ্যাক্সেস উন্মুক্ত। ভবিষ্যতে সাবস্ক্রিপশন প্ল্যান অনুযায়ী সিস্টেম স্বয়ংক্রিয়ভাবে ফিচারসমূহ নিয়ন্ত্রণ করবে।
              </Typography>
            </Box>
            <Chip
              icon={<AutoAwesomeIcon sx={{ fontSize: '16px !important' }} />}
              label="ডিফল্ট সক্রিয় (Full Suite)"
              color="success"
              size="small"
              sx={{ fontWeight: 600 }}
            />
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
                          <CheckCircleIcon sx={{ color: 'success.main', fontSize: 22, ml: 1, flexShrink: 0 }} />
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
                              bgcolor: 'success.main',
                              boxShadow: '0 0 0 2px rgba(46, 125, 50, 0.2)'
                            }}
                          />
                          <Typography variant="caption" sx={{ fontWeight: 600, color: 'success.dark' }}>
                            অন্তর্ভুক্ত (Active)
                          </Typography>
                        </Box>

                        <Chip
                          label="সিস্টেম ডিফল্ট"
                          size="small"
                          sx={{
                            fontSize: '0.7rem',
                            height: 22,
                            bgcolor: 'rgba(0,0,0,0.05)',
                            color: 'text.secondary',
                            fontWeight: 500
                          }}
                        />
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
