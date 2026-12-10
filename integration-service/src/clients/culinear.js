import { HttpError } from '../shared.js';
import { labelPersona } from '../domain/rules.js';
import { mockGetPlaceById, mockListDishes, mockListPlaces, mockListReviews } from '../mocks/partnerData.js';

const USER_AGENT = 'BerangkatPas-Integration/1.0';
const VALID_JENIS = new Set(['Tradisional', 'Legendaris', 'Viral']);
const SAFE_ID = /^[A-Za-z0-9_-]{3,64}$/;

function escapeFilterLiteral(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function normalizePlace(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const lat = Number(raw.lat);
  const lng = Number(raw.lng);
  return {
    id: String(raw.id || ''),
    nama: String(raw.nama || ''),
    jenis: raw.jenis || null,
    kota: raw.kota || null,
    alamat: raw.alamat || '',
    lat: Number.isFinite(lat) ? lat : null,
    lng: Number.isFinite(lng) ? lng : null,
    jamBuka: raw.jam_buka || null,
    jamTutup: raw.jam_tutup || null,
    fasilitasUmum: Array.isArray(raw.fasilitas_umum) ? raw.fasilitas_umum : [],
    fasilitasKhusus: Array.isArray(raw.fasilitas_khusus) ? raw.fasilitas_khusus : [],
    cerita: raw.cerita || '',
    gambar: raw.gambar || null,
    statusKurasi: raw.status_kurasi || 'disetujui',
  };
}

function normalizeDish(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    id: String(raw.id || ''),
    tempatId: String(raw.tempat || ''),
    nama: String(raw.nama || ''),
    harga: Number.isFinite(Number(raw.harga)) ? Number(raw.harga) : null,
    gambar: raw.gambar || null,
  };
}

function normalizeReview(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const persona = String(raw.persona || 'umum').toLowerCase();
  return {
    id: String(raw.id || ''),
    tempatId: String(raw.tempat_id || ''),
    penulis: String(raw.penulis || 'Anonim'),
    persona,
    personaLabel: labelPersona(persona),
    rating: Number.isFinite(Number(raw.rating)) ? Number(raw.rating) : null,
    komentar: String(raw.komentar || ''),
    created: raw.created || null,
  };
}

export function createCuliNearClient({ cfg, cache, fetchImpl = fetch }) {
  const { baseUrl, apiKey, timeoutMs, allowPublicFallback } = cfg.culinear;

  async function withMockFallback(run, getMock) {
    try {
      return await run();
    } catch (error) {
      if (!cfg.mockFallback || error?.status === 400 || error?.status === 404) throw error;
      const value = getMock();
      if (value === null) throw error;
      return { value, status: 'mock', cached: false, mock: true, fallbackReason: error?.code || 'CULINEAR_UNAVAILABLE' };
    }
  }

  function endpointPrefix() {
    if (apiKey) return { prefix: '/partner', headers: { 'X-API-Key': apiKey } };
    if (allowPublicFallback) return { prefix: '', headers: {} };
    throw new HttpError(
      503,
      'CULINEAR_API_KEY_MISSING',
      'CULINEAR_API_KEY is not configured on integration-service'
    );
  }

  async function requestJson(path, query = {}, { requireAuth = true } = {}) {
    const { prefix, headers } = requireAuth ? endpointPrefix() : { prefix: '', headers: {} };
    const url = new URL(`${baseUrl}${prefix}${path}`);
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') {
        url.searchParams.set(k, String(v));
      }
    }

    let response;
    try {
      response = await fetchImpl(url.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json', 'User-Agent': USER_AGENT, ...headers },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
        throw new HttpError(504, 'CULINEAR_TIMEOUT', 'CuliNear API did not respond in time');
      }
      throw new HttpError(502, 'CULINEAR_UNAVAILABLE', 'Unable to reach CuliNear API');
    }

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (!response.ok) {
      const msg = data?.message || data?.error || `CuliNear API error (${response.status})`;
      if (response.status === 404) throw new HttpError(404, 'CULINEAR_NOT_FOUND', msg);
      if (response.status === 401) throw new HttpError(502, 'CULINEAR_UNAUTHORIZED', 'CuliNear partner key rejected');
      if (response.status === 429) throw new HttpError(503, 'CULINEAR_RATE_LIMITED', 'CuliNear rate limit exceeded');
      throw new HttpError(502, 'CULINEAR_UNAVAILABLE', msg);
    }
    return data;
  }

  async function checkHealth() {
    const started = Date.now();
    try {
      const data = await requestJson('/health', {}, { requireAuth: false });
      return { status: data?.gateway === 'ok' ? 'ok' : 'degraded', latencyMs: Date.now() - started, details: data };
    } catch (error) {
      return { status: 'unavailable', latencyMs: Date.now() - started, code: error.code || 'CULINEAR_UNAVAILABLE' };
    }
  }

  async function listPlaces({ jenis, fasilitas, kota, q, page = 1, perPage = 30, sort = 'nama' } = {}) {
    const filters = [];
    if (jenis && VALID_JENIS.has(jenis)) {
      filters.push(`jenis='${escapeFilterLiteral(jenis)}'`);
    }
    if (kota) {
      filters.push(`kota='${escapeFilterLiteral(kota)}'`);
    }
    if (fasilitas) {
      const cleanFac = String(fasilitas).trim().toLowerCase();
      if (/^[a-z0-9_]{2,40}$/.test(cleanFac)) {
        const umum = new Set(['musala', 'parkir', 'toilet', 'wifi', 'ac', 'outdoor']);
        const col = umum.has(cleanFac) ? 'fasilitas_umum' : 'fasilitas_khusus';
        filters.push(`${col}?~'${escapeFilterLiteral(cleanFac)}'`);
      }
    }
    if (q) {
      filters.push(`nama~'${escapeFilterLiteral(String(q).trim())}'`);
    }

    const filterExpr = filters.join(' && ');
    const query = { page, perPage, sort, ...(filterExpr ? { filter: filterExpr } : {}) };
    const cacheKey = `culinear:places:${JSON.stringify(query)}`;

    return withMockFallback(
      () => cache.getOrFetch(cacheKey, {
        freshMs: cfg.cache.culinearPlacesTtlMs,
        staleMaxMs: cfg.cache.staleMaxMs,
        loader: async () => {
          const data = await requestJson('/tempat', query);
          const items = Array.isArray(data?.items) ? data.items.map(normalizePlace).filter(Boolean) : [];
          return {
            page: data?.page ?? page,
            perPage: data?.perPage ?? perPage,
            totalItems: data?.totalItems ?? items.length,
            totalPages: data?.totalPages ?? 1,
            items,
          };
        },
      }),
      () => mockListPlaces({ jenis, fasilitas, kota, q, page, perPage })
    );
  }

  async function getPlaceById(id) {
    if (!SAFE_ID.test(String(id || ''))) {
      throw new HttpError(400, 'INVALID_PLACE_ID', 'Invalid CuliNear place id');
    }
    const cacheKey = `culinear:place:${id}`;
    return withMockFallback(
      () => cache.getOrFetch(cacheKey, {
        freshMs: cfg.cache.culinearDetailTtlMs,
        staleMaxMs: cfg.cache.staleMaxMs,
        loader: async () => {
          const data = await requestJson(`/tempat/${encodeURIComponent(id)}`);
          const place = normalizePlace(data);
          if (!place || !place.id) throw new HttpError(404, 'CULINEAR_NOT_FOUND', 'Culinary place not found');
          return place;
        },
      }),
      () => mockGetPlaceById(id)
    );
  }

  async function listDishes(placeId) {
    if (!SAFE_ID.test(String(placeId || ''))) {
      throw new HttpError(400, 'INVALID_PLACE_ID', 'Invalid CuliNear place id');
    }
    const cacheKey = `culinear:dishes:${placeId}`;
    return withMockFallback(
      () => cache.getOrFetch(cacheKey, {
        freshMs: cfg.cache.culinearDetailTtlMs,
        staleMaxMs: cfg.cache.staleMaxMs,
        loader: async () => {
          const data = await requestJson('/hidangan', {
            filter: `tempat='${escapeFilterLiteral(placeId)}'`,
            perPage: 50,
          });
          return Array.isArray(data?.items) ? data.items.map(normalizeDish).filter(Boolean) : [];
        },
      }),
      () => mockListDishes(placeId)
    );
  }

  async function listReviews(placeId) {
    if (!SAFE_ID.test(String(placeId || ''))) {
      throw new HttpError(400, 'INVALID_PLACE_ID', 'Invalid CuliNear place id');
    }
    const cacheKey = `culinear:reviews:${placeId}`;
    return withMockFallback(
      () => cache.getOrFetch(cacheKey, {
        freshMs: cfg.cache.culinearDetailTtlMs,
        staleMaxMs: cfg.cache.staleMaxMs,
        loader: async () => {
          const data = await requestJson('/ulasan', {
            filter: `tempat_id='${escapeFilterLiteral(placeId)}'`,
            sort: '-created',
            perPage: 30,
          });
          return Array.isArray(data?.items) ? data.items.map(normalizeReview).filter(Boolean) : [];
        },
      }),
      () => mockListReviews(placeId)
    );
  }

  return {
    checkHealth,
    listPlaces,
    getPlaceById,
    listDishes,
    listReviews,
  };
}
