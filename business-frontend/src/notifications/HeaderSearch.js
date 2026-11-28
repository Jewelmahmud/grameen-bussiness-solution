import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Autocomplete, ListItemText, TextField } from '@mui/material';
import { reportApi } from '../services/ErpApiService';
import { searchOptions } from './searchData';

const MIN_LETTERS = 2;

/** Search box of the header: products, customers, suppliers and sales documents of the active business. */
const HeaderSearch = ({ api = reportApi, delay = 300, onOpened, sx, onDark = false }) => {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState({ state: 'idle', options: [] });
  const query = text.trim();

  useEffect(() => {
    if (query.length < MIN_LETTERS) {
      setResult({ state: 'idle', options: [] });
      return undefined;
    }
    let active = true;
    setResult((r) => ({ ...r, state: 'searching' }));
    const timer = setTimeout(() => {
      api.globalSearch(query)
        .then((found) => { if (active) setResult({ state: 'done', options: searchOptions(found) }); })
        .catch(() => { if (active) setResult({ state: 'failed', options: [] }); });
    }, delay);
    return () => { active = false; clearTimeout(timer); };
  }, [api, query, delay]);

  const nothing = { searching: 'খোঁজা হচ্ছে…', failed: 'খোঁজা যায়নি' }[result.state] || 'কিছু পাওয়া যায়নি';

  return (
    <Autocomplete
      size="small"
      sx={sx}
      options={result.options}
      value={null}
      inputValue={text}
      open={open && query.length >= MIN_LETTERS}
      onOpen={() => setOpen(true)}
      onClose={() => setOpen(false)}
      filterOptions={(options) => options}
      groupBy={(o) => o.group}
      getOptionLabel={(o) => o.label || ''}
      isOptionEqualToValue={(a, b) => a.key === b.key}
      noOptionsText={nothing}
      forcePopupIcon={false}
      clearOnBlur={false}
      onInputChange={(e, value, reason) => { if (reason !== 'reset') setText(value); }}
      onChange={(e, option) => {
        if (!option) return;
        setText('');
        setOpen(false);
        navigate(option.path);
        if (onOpened) onOpened();
      }}
      componentsProps={{ paper: { sx: { minWidth: 320 } } }}
      renderOption={(props, o) => (
        <li {...props} key={o.key}>
          <ListItemText primary={o.label} secondary={o.secondary} />
        </li>
      )}
      renderInput={(params) => (
        <TextField
          {...params}
          placeholder="পণ্য, গ্রাহক বা নম্বর খুঁজুন"
          inputProps={{ ...params.inputProps, 'aria-label': 'খুঁজুন' }}
          sx={onDark ? {
            '& .MuiInputBase-root': { color: 'inherit', bgcolor: 'rgba(255,255,255,0.15)' },
            '& .MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(255,255,255,0.4)' },
          } : undefined}
        />
      )}
    />
  );
};

export default HeaderSearch;
