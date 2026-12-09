import { createHash } from 'node:crypto';
import { HttpError } from '../shared.js';

const USER_AGENT = 'BerangkatPas-Integration/1.0';

function rounded(n) {
  return Number(n).toFixed(4);
}

async function fetchJson(fetchImpl, url, { method = 'GET', headers = {}, body, timeoutMs }) {
  let response;
  try {
    response = await fetchImpl(url, {
      method,
      headers: {
        Accept: 'application/json',
        'User-Agent': USER_AGENT,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new HttpError(504, 'CORE_TIMEOUT', 'BerangkatPas core did not respond in time');
    }
    throw new HttpError(502, 'CORE_UNAVAILABLE', 'Unable to reach BerangkatPas core service');
  }

  let data = null;
  if (response.status !== 204) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const err = data?.error || {};
    throw new HttpError(
      response.status,
      err.code || `CORE_HTTP_${response.status}`,
      err.message || `BerangkatPas core error (${response.status})`
    );
  }
  return data;
}

export function createBerangkatPasClient({ cfg, cache, fetchImpl = fetch }) {
  const { baseUrl, apiKey, timeoutMs, proxyTimeoutMs } = cfg.berangkatpas;

  async function checkHealth() {
    const started = Date.now();
    try {
      const data = await fetchJson(fetchImpl, `${baseUrl}/api/health`, { timeoutMs: Math.min(timeoutMs, 5000) });
      return { status: data?.status === 'ok' ? 'ok' : 'degraded', latencyMs: Date.now() - started, details: data };
    } catch (error) {
      return { status: 'unavailable', latencyMs: Date.now() - started, code: error.code || 'CORE_UNAVAILABLE' };
    }
  }

  async function verifyBearer(token) {
    const hash = createHash('sha256').update(token).digest('hex').slice(0, 24);
    const hit = cache.get(`bp:auth:${hash}`);
    if (hit && hit.ageMs < 60_000) return hit.value;

    const data = await fetchJson(fetchImpl, `${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
      timeoutMs,
    });
    if (!data?.user) {
      throw new HttpError(401, 'UNAUTHORIZED', 'Invalid user token');
    }
    cache.set(`bp:auth:${hash}`, data.user);
    return data.user;
  }

  async function previewDeparture({ origin, destination, date, arrivalTime, mode }) {
    if (!apiKey) {
      throw new HttpError(
        503,
        'CORE_API_KEY_MISSING',
        'BERANGKATPAS_API_KEY is not configured on integration-service'
      );
    }
    const key = [
      'bp:preview',
      mode,
      date,
      arrivalTime,
      `${rounded(origin.lat)},${rounded(origin.lng)}`,
      `${rounded(destination.lat)},${rounded(destination.lng)}`,
    ].join(':');

    return cache.getOrFetch(key, {
      freshMs: cfg.cache.departurePreviewTtlMs,
      staleMaxMs: cfg.cache.staleMaxMs,
      loader: () =>
        fetchJson(fetchImpl, `${baseUrl}/api/v1/recommendations/preview`, {
          method: 'POST',
          headers: { 'X-API-Key': apiKey },
          body: { origin, destination, date, arrivalTime, mode },
          timeoutMs,
        }),
    });
  }

  function getSchedule(id, authHeader) {
    return fetchJson(fetchImpl, `${baseUrl}/api/v1/schedules/${encodeURIComponent(id)}`, {
      headers: { Authorization: authHeader },
      timeoutMs,
    });
  }

  function getRecommendation(id, date, authHeader) {
    const url = `${baseUrl}/api/v1/schedules/${encodeURIComponent(id)}/recommendation?date=${encodeURIComponent(date)}`;
    return fetchJson(fetchImpl, url, {
      headers: { Authorization: authHeader },
      timeoutMs,
    });
  }

  function getModeComparison(id, date, authHeader) {
    const url = `${baseUrl}/api/v1/schedules/${encodeURIComponent(id)}/mode-comparison?date=${encodeURIComponent(date)}`;
    return fetchJson(fetchImpl, url, {
      headers: { Authorization: authHeader },
      timeoutMs,
    });
  }

  async function proxyRequest(req, res) {
    const targetUrl = `${baseUrl}${req.originalUrl}`;
    const headers = {
      Accept: req.headers.accept || 'application/json',
      'User-Agent': USER_AGENT,
    };
    if (req.headers.authorization) headers.Authorization = req.headers.authorization;
    if (req.headers['x-api-key']) headers['X-API-Key'] = req.headers['x-api-key'];

    const isJsonReq = String(req.headers['content-type'] || '').toLowerCase().includes('application/json');
    const hasBody = !['GET', 'HEAD'].includes(req.method.toUpperCase()) && (isJsonReq || (req.body !== undefined && Object.keys(req.body || {}).length > 0));
    if (hasBody) {
      headers['Content-Type'] = 'application/json';
    }

    let response;
    try {
      response = await fetchImpl(targetUrl, {
        method: req.method,
        headers,
        body: hasBody ? JSON.stringify(req.body) : undefined,
        signal: AbortSignal.timeout(proxyTimeoutMs),
      });
    } catch (error) {
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
        return res.status(504).json({
          error: { code: 'CORE_TIMEOUT', message: 'BerangkatPas core service timed out' },
        });
      }
      return res.status(502).json({
        error: { code: 'CORE_UNAVAILABLE', message: 'BerangkatPas core service is currently unreachable' },
      });
    }

    res.status(response.status);
    if (response.status === 204) return res.end();

    const contentType = response.headers.get('content-type') || 'application/json';
    res.setHeader('Content-Type', contentType);
    const text = await response.text();
    return res.send(text);
  }

  return {
    checkHealth,
    verifyBearer,
    previewDeparture,
    getSchedule,
    getRecommendation,
    getModeComparison,
    proxyRequest,
  };
}
