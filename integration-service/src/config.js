function stripSlash(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

function parseBool(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
}

function parsePositiveInt(value, fallback, min = 1, max = 120_000) {
  const num = value === undefined || value === null || value === '' ? fallback : Number(value);
  if (!Number.isInteger(num) || num < min || num > max) {
    throw new Error(`Invalid numeric configuration value: ${value}`);
  }
  return num;
}

export function loadConfig(env = process.env) {
  return {
    port: parsePositiveInt(env.PORT, 4000, 1, 65535),
    corsOrigin: (env.CORS_ORIGIN || '*').trim(),
    rateLimitMaxPerMin: parsePositiveInt(env.RATE_LIMIT_MAX_PER_MIN, 120, 1, 10_000),
    requireUserAuth: parseBool(env.REQUIRE_USER_AUTH, false),
    mockFallback: parseBool(env.ENABLE_PARTNER_MOCK_FALLBACK, true),
    berangkatpas: {
      baseUrl: stripSlash(env.BERANGKATPAS_BASE_URL || 'https://tubesenamsks.stei.site').replace(/\/api$/, ''),
      apiKey: (env.BERANGKATPAS_API_KEY || '').trim(),
      timeoutMs: parsePositiveInt(env.BERANGKATPAS_TIMEOUT_MS, 10_000, 500, 60_000),
      proxyTimeoutMs: parsePositiveInt(env.BERANGKATPAS_PROXY_TIMEOUT_MS, 15_000, 500, 60_000),
    },
    culinear: {
      baseUrl: stripSlash(env.CULINEAR_BASE_URL || 'https://thedeadliners.stei.site/api'),
      apiKey: (env.CULINEAR_API_KEY || '').trim(),
      timeoutMs: parsePositiveInt(env.CULINEAR_TIMEOUT_MS, 8_000, 500, 60_000),
      allowPublicFallback: parseBool(env.CULINEAR_ALLOW_PUBLIC_FALLBACK, false),
    },
    stepsafe: {
      baseUrl: stripSlash(env.STEPSAFE_BASE_URL || 'https://stepsafe.stei.fun/api'),
      apiKey: (env.STEPSAFE_API_KEY || '').trim(),
      timeoutMs: parsePositiveInt(env.STEPSAFE_TIMEOUT_MS, 6_000, 500, 60_000),
    },
    cache: {
      culinearPlacesTtlMs: parsePositiveInt(env.CACHE_CULINEAR_PLACES_MS, 12 * 60_000, 1000, 3_600_000),
      culinearDetailTtlMs: parsePositiveInt(env.CACHE_CULINEAR_DETAIL_MS, 10 * 60_000, 1000, 3_600_000),
      stepsafeTtlMs: parsePositiveInt(env.CACHE_STEPSAFE_MS, 12 * 60_000, 1000, 3_600_000),
      departurePreviewTtlMs: parsePositiveInt(env.CACHE_DEPARTURE_PREVIEW_MS, 5 * 60_000, 1000, 3_600_000),
      staleMaxMs: 24 * 3_600_000,
    },
  };
}
