/**
 * Runtime configuration for the Grameen Bazaar storefront.
 * Values come from REACT_APP_* variables at build time (see .env.example).
 */
const trimSlash = (url) => String(url || '').replace(/\/+$/, '');

/** Grameen Business API (the marketplace backend), including /api/v1. */
export const apiBaseUrl = trimSlash(process.env.REACT_APP_API_BASE_URL || 'http://localhost:3040/api/v1');

/** GiLab Auth server (single sign-on for the Grameen ecosystem). */
export const authServerUrl = trimSlash(process.env.REACT_APP_AUTH_SERVER_URL || 'https://auth.grameenbazaar.com');

/** GiLab application id for Grameen Bazaar web (sent as X-Application-ID). */
export const authApplicationId = process.env.REACT_APP_AUTH_APPLICATION_ID || '';

/** GiLab company id that shopper and vendor accounts register under. */
export const authCompanyId = process.env.REACT_APP_AUTH_COMPANY_ID || '';

/** Grameen Business web app, where sellers manage their shop. */
export const businessAppUrl = trimSlash(process.env.REACT_APP_BUSINESS_APP_URL || 'https://business.grameenbazaar.com');

/** Sellers open their shop in Grameen Business (free Grameen Vendor plan or paid plans). */
export const sellerSignupUrl = () => `${businessAppUrl}/register?source=grameenbazaar`;
