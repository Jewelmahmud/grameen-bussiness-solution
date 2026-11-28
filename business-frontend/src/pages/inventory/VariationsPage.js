import React, { useState, useEffect, useCallback } from 'react';
import {
  Box,
  Typography,
  Paper,
  TextField,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  InputAdornment,
  Snackbar,
  Alert,
  Tooltip,
  Chip,
  Button,
  CircularProgress,
  Tabs,
  Tab,
} from '@mui/material';
import {
  Search as SearchIcon,
  Refresh as RefreshIcon,
  Info as InfoIcon,
} from '@mui/icons-material';
import { catalogApi } from '../../services/ErpApiService';
import VariantsPanel from '../../variants/VariantsPanel';

const normalizeTemplate = (t) => ({
  template_uuid: t.template_uuid,
  name: t.variation_name_bn || t.variation_name || '',
  name_en: t.variation_name || '',
  type: t.variation_type || 'other',
  values: Array.isArray(t.default_values) ? t.default_values : [],
  is_required: t.is_required || false,
  display_order: t.display_order || 0,
});

const VariationsPage = () => {
  const [tab, setTab] = useState('variants');
  const [variations, setVariations] = useState([]);
  const [filteredVariations, setFilteredVariations] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedVariation, setSelectedVariation] = useState(null);
  const [openDialog, setOpenDialog] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });

  const showSnackbar = (message, severity = 'success') =>
    setSnackbar({ open: true, message, severity });

  const fetchVariations = useCallback(async () => {
    setLoading(true);
    try {
      const businessTypeUuid = localStorage.getItem('business_type_uuid');
      const data = await catalogApi.listVariationTemplates(businessTypeUuid);
      const normalized = (Array.isArray(data) ? data : []).map(normalizeTemplate);
      setVariations(normalized);
      setFilteredVariations(normalized);
    } catch (err) {
      showSnackbar(err.response?.data?.message || 'Load error', 'error');
      setVariations([]);
      setFilteredVariations([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchVariations(); }, [fetchVariations]);

  useEffect(() => {
    const q = searchTerm.toLowerCase();
    setFilteredVariations(
      q
        ? variations.filter(
            (v) =>
              v.name.toLowerCase().includes(q) ||
              v.name_en.toLowerCase().includes(q) ||
              v.values.some((val) => String(val).toLowerCase().includes(q))
          )
        : variations
    );
  }, [searchTerm, variations]);

  const handleViewDetails = (variation) => {
    setSelectedVariation(variation);
    setOpenDialog(true);
  };

  return (
    <Box>
      <Box sx={{ mb: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 600 }}>
            Variations
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Product variants (size, colour, pack) and the variation templates for this business type
          </Typography>
        </Box>
        {tab === 'templates' && (
          <Button variant="outlined" startIcon={<RefreshIcon />} onClick={fetchVariations} disabled={loading}>
            Refresh
          </Button>
        )}
      </Box>

      <Tabs value={tab} onChange={(e, v) => setTab(v)} sx={{ mb: 2 }}>
        <Tab value="variants" label="Product variants" />
        <Tab value="templates" label="Templates" />
      </Tabs>

      {tab === 'variants' ? <VariantsPanel /> : (
      <>
      <Paper sx={{ p: 2, mb: 3 }}>
        <TextField
          fullWidth
          placeholder="Search by name or value..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          InputProps={{
            startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment>,
          }}
        />
      </Paper>

      <Paper>
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow sx={{ bgcolor: 'grey.100' }}>
                <TableCell sx={{ fontWeight: 600 }}>Name</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>Type</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>Default Values</TableCell>
                <TableCell align="center" sx={{ fontWeight: 600 }}>Required</TableCell>
                <TableCell align="center" sx={{ fontWeight: 600 }}>Details</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 4 }}>
                    <CircularProgress />
                    <Typography sx={{ mt: 2 }} color="text.secondary">Loading...</Typography>
                  </TableCell>
                </TableRow>
              ) : filteredVariations.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 4 }}>
                    <Typography color="text.secondary">
                      {searchTerm ? 'No matches found' : 'No variation templates found'}
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                filteredVariations.map((variation) => (
                  <TableRow key={variation.template_uuid} hover>
                    <TableCell>
                      <Box>
                        <Typography variant="body2" sx={{ fontWeight: 500 }}>{variation.name}</Typography>
                        {variation.name_en && variation.name_en !== variation.name && (
                          <Typography variant="caption" color="text.secondary">{variation.name_en}</Typography>
                        )}
                      </Box>
                    </TableCell>
                    <TableCell>
                      <Chip label={variation.type} size="small" variant="outlined" />
                    </TableCell>
                    <TableCell>
                      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                        {variation.values.slice(0, 5).map((val, idx) => (
                          <Chip key={idx} label={String(val)} size="small" />
                        ))}
                        {variation.values.length > 5 && (
                          <Chip label={`+${variation.values.length - 5}`} size="small" variant="outlined" />
                        )}
                        {variation.values.length === 0 && (
                          <Typography variant="caption" color="text.secondary">—</Typography>
                        )}
                      </Box>
                    </TableCell>
                    <TableCell align="center">
                      {variation.is_required
                        ? <Chip label="Yes" color="warning" size="small" />
                        : <Chip label="No" size="small" variant="outlined" />}
                    </TableCell>
                    <TableCell align="center">
                      <Tooltip title="View details">
                        <IconButton size="small" color="primary" onClick={() => handleViewDetails(variation)}>
                          <InfoIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>
      </>
      )}

      <Dialog open={openDialog} onClose={() => setOpenDialog(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Variation Details</DialogTitle>
        <DialogContent>
          {selectedVariation && (
            <Box sx={{ pt: 1 }}>
              <Typography variant="subtitle2" color="text.secondary">Name (BN)</Typography>
              <Typography variant="body1" sx={{ mb: 2 }}>{selectedVariation.name}</Typography>

              <Typography variant="subtitle2" color="text.secondary">Name (EN)</Typography>
              <Typography variant="body1" sx={{ mb: 2 }}>{selectedVariation.name_en || '—'}</Typography>

              <Typography variant="subtitle2" color="text.secondary">Type</Typography>
              <Typography variant="body1" sx={{ mb: 2 }}>{selectedVariation.type}</Typography>

              <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1 }}>Default Values</Typography>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mb: 2 }}>
                {selectedVariation.values.length > 0
                  ? selectedVariation.values.map((val, idx) => (
                      <Chip key={idx} label={String(val)} size="small" color="primary" variant="outlined" />
                    ))
                  : <Typography variant="body2" color="text.secondary">None</Typography>}
              </Box>

              <Typography variant="subtitle2" color="text.secondary">Required</Typography>
              <Typography variant="body1">{selectedVariation.is_required ? 'Yes' : 'No'}</Typography>
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpenDialog(false)}>Close</Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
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

export default VariationsPage;