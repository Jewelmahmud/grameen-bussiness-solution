import React, { useEffect, useState } from 'react';
import { TextField } from '@mui/material';
import { salesApi } from '../services/ErpApiService';

/** Chosen from the business's staff and employees; hidden when there is nobody to choose. Optional. */
const SalespersonSelect = ({ value, onChange, api = salesApi, ...props }) => {
  const [people, setPeople] = useState([]);

  useEffect(() => {
    let alive = true;
    Promise.resolve()
      .then(() => api.listSalespeople())
      .then((rows) => { if (alive) setPeople(Array.isArray(rows) ? rows : []); })
      .catch(() => { if (alive) setPeople([]); }); // the sale does not depend on it
    return () => { alive = false; };
  }, [api]);

  if (!people.length) return null;
  return (
    <TextField select fullWidth label="বিক্রয়কর্মী" value={value} SelectProps={{ native: true }} InputLabelProps={{ shrink: true }}
      onChange={(e) => onChange(e.target.value)} {...props}>
      <option value="">নির্বাচন করুন (ঐচ্ছিক)</option>
      {people.map((p) => <option key={p.uuid} value={p.uuid}>{p.name}</option>)}
    </TextField>
  );
};

export default SalespersonSelect;
