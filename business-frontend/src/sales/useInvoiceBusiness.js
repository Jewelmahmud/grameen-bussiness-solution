import { useEffect, useState } from 'react';
import { businessSettingsApi, settingsApi } from '../services/ErpApiService';
import { businessTitle, invoiceTexts } from './invoiceHtml';

const value = (result) => (result.status === 'fulfilled' ? result.value : null);

/** A counter receipt with the business's own name, address and texts, where they are set. */
export function withShopDetails(receipt, { business, texts } = {}) {
  if (!receipt) return null;
  return {
    ...receipt,
    ...(business ? {
      businessName: businessTitle(business),
      businessAddress: business.address || receipt.businessAddress,
      businessPhone: business.phone || receipt.businessPhone,
    } : {}),
    ...(texts?.header ? { headerNote: texts.header } : {}),
    ...(texts?.footer ? { footerNote: texts.footer } : {}),
  };
}

/**
 * The active business's profile and invoice texts for printed documents. Whatever cannot be read is left out,
 * so a document can always be printed. `ready` turns true once the answers are in.
 */
export default function useInvoiceBusiness({ profile = settingsApi, settings = businessSettingsApi, enabled = true } = {}) {
  const [state, setState] = useState({ ready: false, business: null, texts: invoiceTexts(null, null) });

  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    const ask = (call) => Promise.resolve().then(call);
    Promise.allSettled([
      ask(() => profile.getBusinessProfile()),
      ask(() => settings.get()),
      ask(() => profile.getTenantSettings()),
    ]).then(([business, own, account]) => {
      if (active) setState({ ready: true, business: value(business), texts: invoiceTexts(value(own), value(account)) });
    });
    return () => { active = false; };
  }, [profile, settings, enabled]);

  return state;
}
