import express from 'express';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yaml';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { createMemoryCache } from './cache.js';
import { createBerangkatPasClient } from './clients/berangkatpas.js';
import { createCuliNearClient } from './clients/culinear.js';
import { createStepSafeClient } from './clients/stepsafe.js';
import {
  buildWalkabilityAdvisory,
  evaluateOpeningHours,
  haversineMeters,
  rankNearbyPlaces,
} from './domain/rules.js';
import {
  ATTRIBUTIONS,
  HttpError,
  TRAVEL_MODES,
  fail,
  nowIso,
  parseNumber,
  validCoord,
  validDate,
  validTime,
  wrap,
} from './shared.js';

function createRateLimiter(maxPerMin) {
  const buckets = new Map();
  return (req, res, next) => {
    const ip = String(req.headers['x-forwarded-for'] || req.ip || 'local').split(',')[0].trim();
    const now = Date.now();
    const bucket = buckets.get(ip);
    if (!bucket || now >= bucket.resetAt) {
      buckets.set(ip, { count: 1, resetAt: now + 60_000 });
      if (buckets.size > 2000) {
        for (const [k, v] of buckets) {
          if (now >= v.resetAt) buckets.delete(k);
        }
      }
      return next();
    }
    bucket.count += 1;
    if (bucket.count > maxPerMin) {
      return res.status(429).json({
        error: { code: 'TOO_MANY_REQUESTS', message: 'Rate limit exceeded; retry shortly' },
      });
    }
    return next();
  };
}

function sourceEntry(settled, fallbackCode = 'UPSTREAM_UNAVAILABLE') {
  if (settled.status === 'fulfilled') {
    return {
      status: settled.value.status || 'available',
      cached: Boolean(settled.value.cached),
      ...(settled.value.mock ? { mock: true } : {}),
      ...(settled.value.fallbackReason ? { fallbackReason: settled.value.fallbackReason } : {}),
    };
  }
  return {
    status: 'unavailable',
    cached: false,
    code: settled.reason?.code || fallbackCode,
    message: settled.reason?.message || 'Service unavailable',
  };
}

function parseRadius(raw, fallback = 500) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 50 || n > 5000) {
    fail(400, 'INVALID_RADIUS', 'radius must be an integer between 50 and 5000 meters');
  }
  return n;
}

export function createIntegrationApp({ cfg = loadConfig(), fetchImpl = fetch, cache = createMemoryCache() } = {}) {
  const app = express();
  app.disable('x-powered-by');

  const core = createBerangkatPasClient({ cfg, cache, fetchImpl });
  const culinear = createCuliNearClient({ cfg, cache, fetchImpl });
  const stepsafe = createStepSafeClient({ cfg, cache, fetchImpl });

  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', cfg.corsOrigin);
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-API-Key');
    if (req.method === 'OPTIONS') return res.status(204).end();
    return next();
  });

  app.use(express.json({ limit: '32kb' }));
  app.use(createRateLimiter(cfg.rateLimitMaxPerMin));

  const specPath = fileURLToPath(new URL('../openapi.yaml', import.meta.url));
  const specText = readFileSync(specPath, 'utf8');
  const spec = YAML.parse(specText);

  app.get('/', (_req, res) =>
    res.json({
      service: 'berangkatpas-integration',
      status: 'ok',
      time: nowIso(),
      endpoints: {
        health: '/api/health',
        deepHealth: '/api/health?deep=true',
        docs: '/api/docs/',
        openapi: '/api/openapi.yaml',
        culinaryPlaces: '/api/v1/integration/culinary/places',
        culinaryPlan: '/api/v1/integration/culinary/plan',
        areaContext: '/api/v1/integration/area-context',
        scheduleDetail: '/api/v1/integration/schedules/:id/detail',
      },
    })
  );

  const healthHandler = wrap(async (req, res) => {
    const deep = ['1', 'true', 'yes'].includes(String(req.query.deep || '').toLowerCase());
    if (!deep) {
      return res.json({
        status: 'ok',
        service: 'berangkatpas-integration',
        time: nowIso(),
        upstreams: {
          berangkatpas: cfg.berangkatpas.baseUrl,
          culinear: cfg.culinear.baseUrl,
          stepsafe: cfg.stepsafe.baseUrl,
        },
      });
    }
    const [bp, cl, ss] = await Promise.all([
      core.checkHealth(),
      culinear.checkHealth(),
      stepsafe.checkHealth(),
    ]);
    const allOk = bp.status === 'ok' && cl.status === 'ok' && ss.status === 'ok';
    return res.json({
      status: allOk ? 'ok' : 'degraded',
      service: 'berangkatpas-integration',
      time: nowIso(),
      upstreams: { berangkatpas: bp, culinear: cl, stepsafe: ss },
    });
  });

  app.get('/api/health', healthHandler);
  app.get('/integration/health', healthHandler);
  app.get('/api/openapi.yaml', (_req, res) => res.type('text/yaml; charset=utf-8').send(specText));
  const swaggerSetupOptions = {
    swaggerOptions: { persistAuthorization: false },
    ...(process.env.VERCEL
      ? {
          customCssUrl: 'https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.17.14/swagger-ui.min.css',
          customJs: [
            'https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.17.14/swagger-ui-bundle.min.js',
            'https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.17.14/swagger-ui-standalone-preset.min.js',
          ],
        }
      : {}),
  };
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(spec, swaggerSetupOptions));

  const checkIntegrationAuth = wrap(async (req, _res, next) => {
    const match = /^Bearer (.+)$/.exec(req.headers.authorization || '');
    if (!match) {
      if (cfg.requireUserAuth) fail(401, 'UNAUTHORIZED', 'Bearer token required');
      return next();
    }
    try {
      req.user = await core.verifyBearer(match[1]);
      return next();
    } catch (error) {
      if (cfg.requireUserAuth || error?.status === 401) {
        fail(401, 'UNAUTHORIZED', 'Invalid or expired Bearer token');
      }
      return next();
    }
  });

  async function fetchAreaContextData({ lat, lng, radius = 500, mode = null, maxDistanceMeters = 3000, limit = 3 }) {
    const [walkRes, insightsRes, placesRes] = await Promise.allSettled([
      stepsafe.getWalkability({ lat, lng, radius }),
      stepsafe.getInsights({ lat, lng, radius }),
      culinear.listPlaces({ perPage: 50 }),
    ]);

    const walkability = walkRes.status === 'fulfilled' ? walkRes.value.value : null;
    const insights = insightsRes.status === 'fulfilled' ? insightsRes.value.value : null;
    const allPlaces = placesRes.status === 'fulfilled' ? placesRes.value.value.items : [];
    const nearbyCulinary = placesRes.status === 'fulfilled'
      ? rankNearbyPlaces(allPlaces, { lat, lng }, { maxDistanceMeters, limit })
      : [];

    const advisories = buildWalkabilityAdvisory({ mode, walkability, insights });

    return {
      location: { lat, lng, radiusM: radius },
      walkability,
      insights,
      advisories,
      nearbyCulinary,
      sources: {
        stepsafeWalkability: sourceEntry(walkRes, 'STEPSAFE_UNAVAILABLE'),
        stepsafeInsights: sourceEntry(insightsRes, 'STEPSAFE_UNAVAILABLE'),
        culinear: sourceEntry(placesRes, 'CULINEAR_UNAVAILABLE'),
      },
      attributions: [ATTRIBUTIONS.stepsafe, ATTRIBUTIONS.weatherAqi, ATTRIBUTIONS.culinear],
    };
  }

  const integrationRouter = express.Router();
  integrationRouter.use(checkIntegrationAuth);

  // 1. Katalog kuliner CuliNear (+ jarak opsional)
  integrationRouter.get('/culinary/places', wrap(async (req, res) => {
    const jenis = typeof req.query.jenis === 'string' ? req.query.jenis.trim() : undefined;
    const fasilitas = typeof req.query.fasilitas === 'string' ? req.query.fasilitas.trim() : undefined;
    const kota = typeof req.query.kota === 'string' ? req.query.kota.trim() : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : undefined;
    const page = req.query.page !== undefined ? Number(req.query.page) : 1;
    const perPage = req.query.perPage !== undefined ? Number(req.query.perPage) : 30;

    if (!Number.isInteger(page) || page < 1) fail(400, 'INVALID_QUERY', 'page must be a positive integer');
    if (!Number.isInteger(perPage) || perPage < 1 || perPage > 100) {
      fail(400, 'INVALID_QUERY', 'perPage must be an integer between 1 and 100');
    }

    const lat = parseNumber(req.query.lat);
    const lng = parseNumber(req.query.lng);
    const hasCoords = req.query.lat !== undefined || req.query.lng !== undefined;
    if (hasCoords && !validCoord(lat, lng)) {
      fail(400, 'INVALID_COORDINATES', 'lat and lng must be valid coordinates');
    }

    const [placesRes] = await Promise.allSettled([
      culinear.listPlaces({ jenis, fasilitas, kota, q, page, perPage }),
    ]);

    if (placesRes.status === 'rejected') {
      return res.status(200).json({
        page,
        perPage,
        totalItems: 0,
        totalPages: 0,
        items: [],
        degraded: true,
        sources: { culinear: sourceEntry(placesRes, 'CULINEAR_UNAVAILABLE') },
        attributions: [ATTRIBUTIONS.culinear],
      });
    }

    let items = placesRes.value.value.items;
    if (hasCoords) {
      items = items
        .map((place) => ({ ...place, distanceMeters: haversineMeters({ lat, lng }, place) }))
        .sort((a, b) => (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity));
    }

    res.setHeader('Cache-Control', 'public, max-age=120');
    return res.json({
      page: placesRes.value.value.page,
      perPage: placesRes.value.value.perPage,
      totalItems: placesRes.value.value.totalItems,
      totalPages: placesRes.value.value.totalPages,
      items,
      degraded: placesRes.value.status === 'stale',
      sources: { culinear: sourceEntry(placesRes) },
      attributions: [ATTRIBUTIONS.culinear],
    });
  }));

  // 2. Detail kuliner (CuliNear tempat + hidangan + ulasan + StepSafe walkability & insights)
  integrationRouter.get('/culinary/places/:id', wrap(async (req, res) => {
    const placeId = req.params.id;
    const radius = parseRadius(req.query.radius, 500);

    let placeRes;
    try {
      placeRes = await culinear.getPlaceById(placeId);
    } catch (error) {
      if (error instanceof HttpError && (error.status === 400 || error.status === 404)) throw error;
      fail(503, error?.code || 'CULINEAR_UNAVAILABLE', error?.message || 'CuliNear service unavailable');
    }

    const place = placeRes.value;
    const hasCoords = validCoord(place.lat, place.lng);

    const [dishesRes, reviewsRes, walkRes, insightsRes] = await Promise.allSettled([
      culinear.listDishes(place.id),
      culinear.listReviews(place.id),
      hasCoords ? stepsafe.getWalkability({ lat: place.lat, lng: place.lng, radius }) : Promise.reject(new HttpError(400, 'NO_COORDINATES', 'Place has no coordinates')),
      hasCoords ? stepsafe.getInsights({ lat: place.lat, lng: place.lng, radius }) : Promise.reject(new HttpError(400, 'NO_COORDINATES', 'Place has no coordinates')),
    ]);

    const walkability = walkRes.status === 'fulfilled' ? walkRes.value.value : null;
    const insights = insightsRes.status === 'fulfilled' ? insightsRes.value.value : null;
    const advisories = buildWalkabilityAdvisory({ mode: 'walk', walkability, insights });

    res.setHeader('Cache-Control', 'public, max-age=120');
    return res.json({
      place,
      dishes: dishesRes.status === 'fulfilled' ? dishesRes.value.value : [],
      reviews: reviewsRes.status === 'fulfilled' ? reviewsRes.value.value : [],
      walkability,
      insights,
      advisories,
      sources: {
        culinearPlace: sourceEntry({ status: 'fulfilled', value: placeRes }),
        culinearDishes: sourceEntry(dishesRes, 'CULINEAR_UNAVAILABLE'),
        culinearReviews: sourceEntry(reviewsRes, 'CULINEAR_UNAVAILABLE'),
        stepsafeWalkability: sourceEntry(walkRes, 'STEPSAFE_UNAVAILABLE'),
        stepsafeInsights: sourceEntry(insightsRes, 'STEPSAFE_UNAVAILABLE'),
      },
      attributions: [ATTRIBUTIONS.culinear, ATTRIBUTIONS.stepsafe, ATTRIBUTIONS.weatherAqi],
    });
  }));

  // 3. Orkestrasi 3 layanan: Rencana Kunjungan Kuliner (CuliNear + BerangkatPas + StepSafe)
  integrationRouter.post('/culinary/plan', wrap(async (req, res) => {
    const body = req.body || {};
    const { placeId, origin, date, arrivalTime, mode = 'motorcycle' } = body;
    const radius = parseRadius(body.radius, 500);

    if (!placeId || typeof placeId !== 'string') {
      fail(400, 'INVALID_PLAN_INPUT', 'placeId is required');
    }
    if (!origin || !validCoord(Number(origin.lat), Number(origin.lng))) {
      fail(400, 'INVALID_PLAN_INPUT', 'origin with valid lat and lng is required');
    }
    if (!validDate(date)) {
      fail(400, 'INVALID_PLAN_INPUT', 'date must be a valid YYYY-MM-DD');
    }
    if (!validTime(arrivalTime)) {
      fail(400, 'INVALID_PLAN_INPUT', 'arrivalTime must be HH:mm');
    }
    if (!TRAVEL_MODES.includes(mode)) {
      fail(400, 'INVALID_PLAN_INPUT', 'mode must be walk, motorcycle, or car');
    }

    let placeRes;
    try {
      placeRes = await culinear.getPlaceById(placeId);
    } catch (error) {
      if (error instanceof HttpError && (error.status === 400 || error.status === 404)) throw error;
      fail(503, error?.code || 'CULINEAR_UNAVAILABLE', error?.message || 'CuliNear service unavailable');
    }

    const place = placeRes.value;
    if (!validCoord(place.lat, place.lng)) {
      fail(422, 'PLACE_WITHOUT_COORDINATES', 'Selected culinary place does not have valid coordinates');
    }

    const normalizedOrigin = {
      lat: Number(origin.lat),
      lng: Number(origin.lng),
      ...(origin.label ? { label: String(origin.label).slice(0, 120) } : {}),
    };
    const destination = { lat: place.lat, lng: place.lng, label: place.nama.slice(0, 120) };

    const [departureRes, walkRes, insightsRes] = await Promise.allSettled([
      core.previewDeparture({ origin: normalizedOrigin, destination, date, arrivalTime, mode }),
      stepsafe.getWalkability({ lat: place.lat, lng: place.lng, radius }),
      stepsafe.getInsights({ lat: place.lat, lng: place.lng, radius }),
    ]);

    const departure = departureRes.status === 'fulfilled' ? departureRes.value.value : null;
    const walkability = walkRes.status === 'fulfilled' ? walkRes.value.value : null;
    const insights = insightsRes.status === 'fulfilled' ? insightsRes.value.value : null;
    const openStatus = evaluateOpeningHours(arrivalTime, place.jamBuka, place.jamTutup);
    const advisories = buildWalkabilityAdvisory({ mode, walkability, insights });
    if (openStatus.status === 'closed' || openStatus.status === 'closing_soon') {
      advisories.unshift({
        level: openStatus.status === 'closed' ? 'danger' : 'warn',
        code: openStatus.status === 'closed' ? 'PLACE_CLOSED_AT_ARRIVAL' : 'PLACE_CLOSING_SOON',
        message: openStatus.message,
      });
    }

    return res.json({
      place,
      openStatus,
      departure,
      walkability,
      insights,
      advisories,
      schedulePrefill: {
        title: `Makan di ${place.nama}`.slice(0, 80),
        origin: normalizedOrigin,
        destination,
        arrivalTime,
        date,
        mode,
        repeat: 'once',
      },
      sources: {
        culinear: sourceEntry({ status: 'fulfilled', value: placeRes }),
        berangkatpas: sourceEntry(departureRes, 'CORE_UNAVAILABLE'),
        stepsafeWalkability: sourceEntry(walkRes, 'STEPSAFE_UNAVAILABLE'),
        stepsafeInsights: sourceEntry(insightsRes, 'STEPSAFE_UNAVAILABLE'),
      },
      attributions: [ATTRIBUTIONS.berangkatpas, ATTRIBUTIONS.culinear, ATTRIBUTIONS.stepsafe, ATTRIBUTIONS.weatherAqi],
    });
  }));

  // 4. Konteks area (StepSafe walkability/insights + CuliNear 3 tempat terdekat)
  integrationRouter.get('/area-context', wrap(async (req, res) => {
    const lat = parseNumber(req.query.lat);
    const lng = parseNumber(req.query.lng);
    if (!validCoord(lat, lng)) {
      fail(400, 'INVALID_COORDINATES', 'Valid lat and lng query parameters are required');
    }
    const radius = parseRadius(req.query.radius, 500);
    const mode = typeof req.query.mode === 'string' && TRAVEL_MODES.includes(req.query.mode) ? req.query.mode : null;
    const maxDistanceMeters = req.query.maxDistance !== undefined ? parseRadius(req.query.maxDistance, 3000) : 3000;

    const payload = await fetchAreaContextData({ lat, lng, radius, mode, maxDistanceMeters, limit: 3 });
    res.setHeader('Cache-Control', 'public, max-age=120');
    return res.json(payload);
  }));

  // 5. Detail jadwal terpadu 1-panggilan (BerangkatPas STB + StepSafe + CuliNear)
  integrationRouter.get('/schedules/:id/detail', wrap(async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !/^Bearer .+$/.test(authHeader)) {
      fail(401, 'UNAUTHORIZED', 'Bearer token required for schedule detail');
    }
    const date = req.query.date;
    if (!validDate(date)) {
      fail(400, 'INVALID_DATE', 'Valid date query parameter (YYYY-MM-DD) is required');
    }
    const radius = parseRadius(req.query.radius, 500);
    const scheduleId = req.params.id;

    // Wajib berhasil dari BerangkatPas Core
    const [schedule, recommendation, comparisonRes] = await Promise.all([
      core.getSchedule(scheduleId, authHeader),
      core.getRecommendation(scheduleId, date, authHeader),
      core.getModeComparison(scheduleId, date, authHeader).then(
        (value) => ({ status: 'fulfilled', value }),
        (reason) => ({ status: 'rejected', reason })
      ),
    ]);

    const dest = schedule?.destination;
    const areaContext = validCoord(Number(dest?.lat), Number(dest?.lng))
      ? await fetchAreaContextData({
          lat: Number(dest.lat),
          lng: Number(dest.lng),
          radius,
          mode: recommendation?.mode || schedule?.mode || null,
          maxDistanceMeters: 3000,
          limit: 3,
        })
      : null;

    return res.json({
      schedule,
      recommendation,
      modeComparison: comparisonRes.status === 'fulfilled' ? comparisonRes.value : null,
      areaContext,
      sources: {
        berangkatpas: { status: 'available', cached: false },
        berangkatpasComparison: comparisonRes.status === 'fulfilled'
          ? { status: 'available', cached: false }
          : { status: 'unavailable', code: comparisonRes.reason?.code || 'CORE_UNAVAILABLE' },
        ...(areaContext ? areaContext.sources : {}),
      },
      attributions: [ATTRIBUTIONS.berangkatpas, ATTRIBUTIONS.stepsafe, ATTRIBUTIONS.weatherAqi, ATTRIBUTIONS.culinear],
    });
  }));

  integrationRouter.use((_req, _res, next) => next(new HttpError(404, 'NOT_FOUND', 'Integration endpoint not found')));
  app.use('/api/v1/integration', integrationRouter);

  // Transparent proxy ke STB BerangkatPas untuk semua rute core /api/v1/* (sesuai Slide 11)
  app.use('/api/v1', wrap((req, res) => core.proxyRequest(req, res)));

  app.use((_req, _res, next) => next(new HttpError(404, 'NOT_FOUND', 'Endpoint not found')));

  app.use((error, _req, res, _next) => {
    if (error instanceof SyntaxError && 'body' in error) {
      return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Invalid JSON body' } });
    }
    const status = error?.status && error.status >= 400 && error.status < 600 ? error.status : 500;
    if (status === 500) console.error(error);
    return res.status(status).json({
      error: {
        code: status === 500 ? 'INTERNAL_ERROR' : error.code || `HTTP_${status}`,
        message: status === 500 ? 'Internal server error' : error.message,
      },
    });
  });

  return app;
}

const defaultApp = createIntegrationApp();
export default defaultApp;
