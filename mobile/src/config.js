const fromEnv = process.env.EXPO_PUBLIC_API_URL;

export const API_BASE_URL = (fromEnv?.trim() || 'https://tubesenamsks.stei.site')
  .replace(/\/+$/, '')
  .replace(/\/api$/, '');
export const REQUEST_TIMEOUT_MS = 20000;
export const SYNC_DAYS = 7;
