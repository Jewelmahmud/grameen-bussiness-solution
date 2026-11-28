import React, { useEffect, useState } from 'react';
import {
  Alert, Box, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField,
} from '@mui/material';
import { catalogApi, purchasingApi } from '../services/ErpApiService';
import { listAllProducts } from '../utils/allProducts';
import { apiMessage } from './purchaseData';
import { formatMoney } from '../utils/format';

const money = (n) => formatMoney(n);

/** What was paid for a product on earlier purchase orders, newest first. */
const PriceHistoryTab = ({ api = purchasingApi, catalog = catalogApi }) => {
  const [products, setProducts] = useState([]);
  const [productUuid, setProductUuid] = useState('');
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    listAllProducts(catalog)
      .then((list) => { if (alive) setProducts(list); })
      .catch(() => { if (alive) setError('পণ্যের তালিকা লোড করা যায়নি'); });
    return () => { alive = false; };
  }, [catalog]);

  const choose = async (uuid) => {
    setProductUuid(uuid); setRows(null); setError('');
    if (!uuid) return;
    try {
      const list = await api.getProductPriceHistory(uuid);
      setRows(Array.isArray(list) ? list : []);
    } catch (e) {
      setError(apiMessage(e, 'দামের ইতিহাস লোড করা যায়নি'));
    }
  };

  return (
    <Box>
      <TextField select label="পণ্য" value={productUuid} SelectProps={{ native: true }} InputLabelProps={{ shrink: true }}
        sx={{ minWidth: 320, mb: 2 }} onChange={(e) => choose(e.target.value)}>
        <option value="">পণ্য বেছে নিন</option>
        {products.map((p) => <option key={p.product_uuid} value={p.product_uuid}>{p.name}</option>)}
      </TextField>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {rows && (
        <TableContainer component={Paper}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>তারিখ</TableCell>
                <TableCell>ক্রয় আদেশ</TableCell>
                <TableCell>সরবরাহকারী</TableCell>
                <TableCell align="right">পরিমাণ</TableCell>
                <TableCell align="right">একক দাম</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.length === 0 && <TableRow><TableCell colSpan={5} align="center" sx={{ py: 3 }}>এই পণ্য এখনো কেনা হয়নি</TableCell></TableRow>}
              {rows.map((r, i) => (
                <TableRow key={`${r.po_uuid}-${i}`}>
                  <TableCell>{r.order_date}</TableCell>
                  <TableCell>{r.po_number}</TableCell>
                  <TableCell>{r.supplier_name}</TableCell>
                  <TableCell align="right">{Number(r.quantity)}</TableCell>
                  <TableCell align="right">{money(r.unit_cost)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Box>
  );
};

export default PriceHistoryTab;
