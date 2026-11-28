/**
 * Runtime configuration for the Grameen Bazaar storefront.
 * Values come from REACT_APP_* variables at build time (see .env.example).
 */
const trimSlash = (url) => String(url || '').replace(/\/+$/, '');

/** Grameen Business API, including /api/v1. The only server the storefront calls (sign-in too). */
export const apiBaseUrl = trimSlash(process.env.REACT_APP_API_BASE_URL || 'http://localhost:3040/api/v1');

/** Grameen Business web app, where sellers manage their shop. */
export const businessAppUrl = trimSlash(process.env.REACT_APP_BUSINESS_APP_URL || 'https://business.grameenbazaar.com');

/** Sellers open their shop in Grameen Business (free Grameen Vendor plan or paid plans). */
export const sellerSignupUrl = () => `${businessAppUrl}/register?source=grameenbazaar`;
