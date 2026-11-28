import React, { useEffect, useState } from 'react';
import {
  Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Typography,
} from '@mui/material';
import { Print as PrintIcon, ReceiptLong as ReceiptIcon, Sms as SmsIcon, WhatsApp as WhatsAppIcon } from '@mui/icons-material';
import { attachmentApi, businessSettingsApi, salesApi, settingsApi } from '../services/ErpApiService';
import AttachmentsPanel from '../attachments/AttachmentsPanel';
import { apiMessage } from '../purchasing/purchaseData';
import { buildReceiptData, printHtmlDocument } from '../pos/thermalReceipt';
import ThermalReceiptDialog from '../pos/ThermalReceiptDialog';
import { useOptionalBusiness } from '../business/BusinessContext';
import { buildInvoiceHtml, saleCustomer } from './invoiceHtml';
import { shareLinks, shareText } from './shareInvoice';
import useInvoiceBusiness from './useInvoiceBusiness';

const DEFAULT_API = { sales: salesApi, profile: settingsApi, settings: businessSettingsApi, attachments: attachmentApi };

/** The sale as the counter receipt shows it; the total and payment are the server's. */
function receiptOf(order, business, texts) {
  const cart = (order.items || []).map((i) => ({
    id: i.id || i.product_uuid, name: i.product_name || '', quantity: Number(i.quantity), price: Number(i.unit_price),
  }));
  const lines = cart.reduce((sum, i) => sum + i.quantity * i.price, 0);
  const tax = Number(order.tax_amount || 0);
  const customer = saleCustomer(order);
  return buildReceiptData({
    order,
    cart,
    discountAmount: Math.max(0, lines + tax - Number(order.total_amount || 0)),
    taxAmount: tax,
    paymentMethod: order.payment_method || 'cash',
    customer: customer.name ? customer : null,
    business,
    texts,
  });
}

/** One sale's A4 invoice: preview, print or save as PDF, counter receipt, and a text to the customer. */
const InvoiceDialog = ({ orderUuid, onClose, api = DEFAULT_API, print = printHtmlDocument }) => {
  const businessId = useOptionalBusiness()?.activeBusinessId;
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState(null);
  const { ready, business, texts } = useInvoiceBusiness({ profile: api.profile, settings: api.settings, enabled: Boolean(orderUuid) });

  useEffect(() => {
    setOrder(null); setError(''); setReceipt(null);
    if (!orderUuid) return undefined;
    let active = true;
    api.sales.getSale(orderUuid)
      .then((sale) => { if (active) setOrder(sale); })
      .catch((e) => { if (active) setError(apiMessage(e, 'বিক্রয় লোড করা যায়নি')); });
    return () => { active = false; };
  }, [api, orderUuid]);

  if (!orderUuid) return null;

  const loaded = order && ready;
  const html = loaded ? buildInvoiceHtml(order, business, texts) : '';
  const customer = loaded ? saleCustomer(order) : null;
  const links = loaded ? shareLinks(customer.phone, shareText(order, business)) : null;

  return (
    <>
      <Dialog open onClose={onClose} maxWidth="md" fullWidth disableScrollLock>
        <DialogTitle>ইনভয়েস {order?.order_number || ''}</DialogTitle>
        <DialogContent dividers>
          {error && <Alert severity="error">{error}</Alert>}
          {!error && !loaded && <Box textAlign="center" py={4}><CircularProgress /></Box>}
          {loaded && (
            <>
              <Box component="iframe" title="ইনভয়েস প্রিভিউ" srcDoc={html} sandbox=""
                sx={{ width: '100%', height: '60vh', border: 1, borderColor: 'divider', bgcolor: '#fff' }} />
              {!links.number && (
                <Typography variant="caption" color="text.secondary">
                  ক্রেতার মোবাইল নম্বর নেই: WhatsApp বা SMS খুললে প্রাপক বেছে নিন।
                </Typography>
              )}
              {api.attachments && <AttachmentsPanel entityType="sale" entityUuid={orderUuid} api={api.attachments} />}
            </>
          )}
        </DialogContent>
        <DialogActions sx={{ flexWrap: 'wrap', gap: 1 }}>
          <Button onClick={onClose}>বন্ধ করুন</Button>
          {loaded && (
            <>
              <Button component="a" href={links.whatsapp} target="_blank" rel="noopener noreferrer" startIcon={<WhatsAppIcon />}>
                WhatsApp
              </Button>
              <Button component="a" href={links.sms} startIcon={<SmsIcon />}>SMS</Button>
              <Button variant="outlined" startIcon={<ReceiptIcon />} onClick={() => setReceipt(receiptOf(order, business, texts))}>
                POS রসিদ
              </Button>
              <Button variant="contained" startIcon={<PrintIcon />} onClick={() => print(html)}>A4 প্রিন্ট / PDF</Button>
            </>
          )}
        </DialogActions>
      </Dialog>
      <ThermalReceiptDialog open={Boolean(receipt)} receipt={receipt} businessId={businessId} onClose={() => setReceipt(null)} />
    </>
  );
};

export default InvoiceDialog;
