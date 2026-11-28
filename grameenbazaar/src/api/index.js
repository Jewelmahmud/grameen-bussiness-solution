import axios from 'axios';
import { apiBaseUrl, authServerUrl, authApplicationId } from '../config/appConfig';
import { createGilabApi } from './gilab';
import { createMarketplaceApi } from './marketplace';
import { createAuthedClient, createSessionStore } from './session';

const browserStorage = typeof window !== 'undefined' ? window.localStorage : {
  getItem: () => null, setItem: () => {}, removeItem: () => {},
};

export const sessionStore = createSessionStore(browserStorage);

export const gilab = createGilabApi(axios.create({ baseURL: authServerUrl, timeout: 20000 }), authApplicationId);

/** Fired when the session could not be refreshed, so the UI can show the user as signed out. */
export const SIGNED_OUT_EVENT = 'gb:signed-out';

export const apiClient = createAuthedClient({
  baseURL: apiBaseUrl,
  store: sessionStore,
  refresh: (refreshToken) => gilab.refresh(refreshToken),
  onSignedOut: () => {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(SIGNED_OUT_EVENT));
  },
});

export const marketplace = createMarketplaceApi(apiClient);
