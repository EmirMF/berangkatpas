const fromEnv = process.env.EXPO_PUBLIC_API_URL;
const integrationEnv = process.env.EXPO_PUBLIC_INTEGRATION_URL;

const clean = (value) => value.replace(/\/+$/, '').replace(/\/api$/, '');

export const API_BASE_URL = clean(fromEnv?.trim() || 'https://tubesenamsks.stei.site');
export const INTEGRATION_BASE_URL = clean(integrationEnv?.trim() || 'https://berangkatpas-integration.vercel.app');
export const REQUEST_TIMEOUT_MS = 20000;
export const PARTNER_TIMEOUT_MS = 10000;
export const SYNC_DAYS = 7;
