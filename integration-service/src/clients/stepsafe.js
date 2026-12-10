import { HttpError } from '../shared.js';
import { labelIssue } from '../domain/rules.js';
import { mockGetInsights, mockGetVerifiedReports, mockGetWalkability } from '../mocks/partnerData.js';

const USER_AGENT = 'BerangkatPas-Integration/1.0';

function grid(n) {
  return Number(n).toFixed(3);
}

function normalizeEnvironment(env) {
  if (!env || typeof env !== 'object') return null;
  return {
    temperatureC: Number.isFinite(Number(env.temperature_c)) ? Number(env.temperature_c) : null,
    rainMm: Number.isFinite(Number(env.rain_mm)) ? Number(env.rain_mm) : null,
    europeanAqi: Number.isFinite(Number(env.european_aqi)) ? Number(env.european_aqi) : null,
    pm25: Number.isFinite(Number(env.pm2_5)) ? Number(env.pm2_5) : null,
    source: env.source || 'open-meteo',
    isFallback: Boolean(env.is_fallback),
  };
}

function normalizeWalkability(raw) {
  const verifiedReportCount = Number.isFinite(Number(raw?.verified_report_count))
    ? Number(raw.verified_report_count)
    : 0;
  return {
    lat: Number(raw?.lat),
    lng: Number(raw?.lng),
    radiusM: Number(raw?.radius_m ?? 500),
    score: Number.isFinite(Number(raw?.score)) ? Number(raw.score) : null,
    label: raw?.label || null,
    verifiedReportCount,
    disabilityBarrierCount: Number.isFinite(Number(raw?.disability_barrier_count))
      ? Number(raw.disability_barrier_count)
      : 0,
    hasReports: verifiedReportCount > 0,
    noReportsMessage: verifiedReportCount === 0 ? 'Belum ada laporan trotoar di area ini' : null,
    environment: normalizeEnvironment(raw?.environment),
  };
}

function normalizeInsights(raw) {
  const dominantIssues = Array.isArray(raw?.dominant_issues)
    ? raw.dominant_issues.map((item) => ({
        category: String(item.category || ''),
        label: labelIssue(item.category),
        count: Number(item.count || 0),
      }))
    : [];
  return {
    lat: Number(raw?.lat),
    lng: Number(raw?.lng),
    radiusM: Number(raw?.radius_m ?? 500),
    totalVerifiedReports: Number.isFinite(Number(raw?.total_verified_reports))
      ? Number(raw.total_verified_reports)
      : 0,
    disabilityBarrierRatio: Number.isFinite(Number(raw?.disability_barrier_ratio))
      ? Number(raw.disability_barrier_ratio)
      : 0,
    dominantIssues,
    walkabilityScore: Number.isFinite(Number(raw?.walkability_score))
      ? Number(raw.walkability_score)
      : null,
    environment: normalizeEnvironment(raw?.environment),
  };
}

export function createStepSafeClient({ cfg, cache, fetchImpl = fetch }) {
  const { baseUrl, apiKey, timeoutMs } = cfg.stepsafe;

  async function withMockFallback(run, getMock) {
    try {
      return await run();
    } catch (error) {
      if (!cfg.mockFallback || error?.status === 400 || error?.status === 404) throw error;
      return { value: getMock(), status: 'mock', cached: false, mock: true, fallbackReason: error?.code || 'STEPSAFE_UNAVAILABLE' };
    }
  }

  async function requestJson(path, query = {}, { requireAuth = true } = {}) {
    const headers = { Accept: 'application/json', 'User-Agent': USER_AGENT };
    if (requireAuth) {
      if (!apiKey) {
        throw new HttpError(
          503,
          'STEPSAFE_API_KEY_MISSING',
          'STEPSAFE_API_KEY is not configured on integration-service'
        );
      }
      headers['X-API-Key'] = apiKey;
    }

    const url = new URL(`${baseUrl}${path}`);
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') {
        url.searchParams.set(k, String(v));
      }
    }

    let response;
    try {
      response = await fetchImpl(url.toString(), {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
        throw new HttpError(504, 'STEPSAFE_TIMEOUT', 'StepSafe API did not respond in time');
      }
      throw new HttpError(502, 'STEPSAFE_UNAVAILABLE', 'Unable to reach StepSafe API');
    }

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (!response.ok) {
      const msg = data?.message || data?.error || `StepSafe API error (${response.status})`;
      if (response.status === 401) throw new HttpError(502, 'STEPSAFE_UNAUTHORIZED', 'StepSafe API key rejected');
      if (response.status === 429) throw new HttpError(503, 'STEPSAFE_RATE_LIMITED', 'StepSafe rate limit exceeded');
      throw new HttpError(502, 'STEPSAFE_UNAVAILABLE', msg);
    }
    return data;
  }

  async function checkHealth() {
    const started = Date.now();
    try {
      const data = await requestJson('/health', {}, { requireAuth: false });
      return { status: data?.status === 'ok' ? 'ok' : 'degraded', latencyMs: Date.now() - started, details: data };
    } catch (error) {
      return { status: 'unavailable', latencyMs: Date.now() - started, code: error.code || 'STEPSAFE_UNAVAILABLE' };
    }
  }

  async function getWalkability({ lat, lng, radius = 500 }) {
    const key = `stepsafe:walkability:${grid(lat)},${grid(lng)}:${radius}`;
    return withMockFallback(
      () => cache.getOrFetch(key, {
        freshMs: cfg.cache.stepsafeTtlMs,
        staleMaxMs: cfg.cache.staleMaxMs,
        loader: async () => normalizeWalkability(await requestJson('/walkability', { lat, lng, radius })),
      }),
      () => mockGetWalkability({ lat, lng, radius })
    );
  }

  async function getInsights({ lat, lng, radius = 500 }) {
    const key = `stepsafe:insights:${grid(lat)},${grid(lng)}:${radius}`;
    return withMockFallback(
      () => cache.getOrFetch(key, {
        freshMs: cfg.cache.stepsafeTtlMs,
        staleMaxMs: cfg.cache.staleMaxMs,
        loader: async () => normalizeInsights(await requestJson('/insights', { lat, lng, radius })),
      }),
      () => mockGetInsights({ lat, lng, radius })
    );
  }

  async function getVerifiedReports({ lat, lng, radius = 500 }) {
    const key = `stepsafe:reports:${grid(lat)},${grid(lng)}:${radius}`;
    return withMockFallback(
      () => cache.getOrFetch(key, {
        freshMs: cfg.cache.stepsafeTtlMs,
        staleMaxMs: cfg.cache.staleMaxMs,
        loader: async () => {
          const data = await requestJson('/reports', { lat, lng, radius, status: 'verified' });
          const list = Array.isArray(data)
            ? data
            : Array.isArray(data?.items)
              ? data.items
              : Array.isArray(data?.reports)
                ? data.reports
                : Array.isArray(data?.data)
                  ? data.data
                  : [];
          return list.map((item) => ({
            id: item.id,
            lat: Number(item.lat),
            lng: Number(item.lng),
            category: item.category,
            categoryLabel: labelIssue(item.category),
            severity: Number(item.severity ?? 1),
            isDisabilityBarrier: Boolean(item.is_disability_barrier),
            description: item.description || '',
            status: item.status || 'verified',
          }));
        },
      }),
      () => mockGetVerifiedReports({ lat, lng, radius })
    );
  }

  return {
    checkHealth,
    getWalkability,
    getInsights,
    getVerifiedReports,
  };
}
