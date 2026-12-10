import test from 'node:test';
import assert from 'node:assert/strict';
import YAML from 'yaml';
import { createIntegrationApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createMemoryCache } from '../src/cache.js';

const BASE_ENV = {
  BERANGKATPAS_BASE_URL: 'https://core.test',
  BERANGKATPAS_API_KEY: 'bp_test_key',
  CULINEAR_BASE_URL: 'https://culinear.test/api',
  CULINEAR_API_KEY: 'cl_test_key',
  STEPSAFE_BASE_URL: 'https://stepsafe.test/api',
  STEPSAFE_API_KEY: 'stepsafe_key_test',
  REQUIRE_USER_AUTH: 'false',
  ENABLE_PARTNER_MOCK_FALLBACK: 'false',
};

const SAMPLE_PLACE = {
  id: 'place_rasti_01',
  nama: 'Warung Nasi Ibu Rasti',
  jenis: 'Tradisional',
  kota: 'Bandung',
  alamat: 'Jl. Ganesha No. 10',
  lat: -6.893,
  lng: 107.6115,
  jam_buka: '07:00',
  jam_tutup: '20:00',
  fasilitas_umum: ['musala', 'parkir', 'toilet'],
  fasilitas_khusus: ['kursi_bayi', 'akses_kursi_roda', 'ramp'],
  cerita: 'Resep nasi timbel lintas generasi.',
  gambar: 'warung',
  status_kurasi: 'disetujui',
};

const SAMPLE_WALKABILITY = {
  lat: -6.893,
  lng: 107.6115,
  radius_m: 500,
  score: 56,
  label: 'Cukup',
  verified_report_count: 2,
  disability_barrier_count: 1,
  environment: {
    temperature_c: 24.5,
    rain_mm: 0,
    european_aqi: 74,
    pm2_5: 42.1,
    source: 'open-meteo',
    is_fallback: false,
  },
};

const SAMPLE_INSIGHTS = {
  lat: -6.893,
  lng: 107.6115,
  radius_m: 500,
  total_verified_reports: 2,
  disability_barrier_ratio: 0.5,
  dominant_issues: [
    { category: 'no_ramp', count: 1 },
    { category: 'broken_surface', count: 1 },
  ],
  walkability_score: 56,
  environment: SAMPLE_WALKABILITY.environment,
};

function jsonRes(body, status = 200) {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: status === 204 ? {} : { 'Content-Type': 'application/json' },
  });
}

function makeMockFetch({ state = {} } = {}) {
  const calls = [];
  const impl = async (url, init = {}) => {
    const u = String(url);
    const headers = Object.fromEntries(
      Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), v])
    );
    calls.push({ url: u, method: init.method || 'GET', headers, body: init.body });

    if (u.startsWith('https://core.test')) {
      if (state.coreDown) throw new Error('ECONNREFUSED');
      if (u.endsWith('/api/health')) return jsonRes({ status: 'ok', service: 'berangkatpas' });
      if (u.endsWith('/api/v1/auth/me')) {
        if (headers.authorization === 'Bearer valid-jwt') {
          return jsonRes({ user: { id: 'u1', email: 'demo@itb.ac.id' } });
        }
        return jsonRes({ error: { code: 'UNAUTHORIZED', message: 'Invalid token' } }, 401);
      }
      if (u.endsWith('/api/v1/auth/login')) {
        return jsonRes({ user: { id: 'u1', email: 'demo@itb.ac.id' }, token: 'valid-jwt', refreshToken: 'bpr_123', expiresInSeconds: 900 });
      }
      if (u.endsWith('/api/v1/schedules/sched-1') && (init.method || 'GET') === 'DELETE') {
        return jsonRes(null, 204);
      }
      if (u.endsWith('/api/v1/schedules/sched-1')) {
        return jsonRes({
          id: 'sched-1',
          title: 'Kuliah Pagi',
          origin: { lat: -6.9024, lng: 107.6188, label: 'Gedung Sate' },
          destination: { lat: -6.8915, lng: 107.6107, label: 'Kampus ITB' },
          arrivalTime: '08:00',
          date: '2026-12-10',
          mode: 'walk',
          active: true,
        });
      }
      if (u.includes('/api/v1/schedules/sched-1/recommendation')) {
        return jsonRes({
          id: 'rec-1',
          scheduleId: 'sched-1',
          occurrenceDate: '2026-12-10',
          arrivalAt: '2026-12-10T08:00:00+07:00',
          departAt: '2026-12-10T07:28:00+07:00',
          routeMinutes: 20,
          weatherMinutes: 2,
          bufferMinutes: 10,
          totalMinutes: 32,
          mode: 'walk',
        });
      }
      if (u.includes('/api/v1/schedules/sched-1/mode-comparison')) {
        return jsonRes({
          scheduleId: 'sched-1',
          occurrenceDate: '2026-12-10',
          options: [{ mode: 'walk', totalMinutes: 32 }, { mode: 'motorcycle', totalMinutes: 22 }, { mode: 'car', totalMinutes: 24 }],
        });
      }
      if (u.endsWith('/api/v1/recommendations/preview')) {
        if (headers['x-api-key'] !== 'bp_test_key') return jsonRes({ error: { code: 'UNAUTHORIZED', message: 'Bad key' } }, 401);
        if (state.corePreviewFail) return jsonRes({ error: { code: 'ROUTE_UNAVAILABLE', message: 'OSRM down' } }, 503);
        return jsonRes({
          arrivalAt: '2026-12-10T12:00:00+07:00',
          departAt: '2026-12-10T11:35:00+07:00',
          totalMinutes: 25,
          routeMinutes: 15,
          weatherMinutes: 0,
          bufferMinutes: 10,
          estimate: null,
          sourceStatus: { route: 'available', weather: 'available' },
        });
      }
      return jsonRes({ error: { code: 'NOT_FOUND', message: 'Unknown core path' } }, 404);
    }

    if (u.startsWith('https://culinear.test/api')) {
      if (state.culinearStatus) return jsonRes({ error: 'Upstream unavailable' }, state.culinearStatus);
      if (u.endsWith('/health')) return jsonRes({ gateway: 'ok' });
      if (headers['x-api-key'] !== 'cl_test_key') return jsonRes({ error: 'Unauthorized' }, 401);
      if (u.includes('/partner/tempat/place_rasti_01')) return jsonRes(SAMPLE_PLACE);
      if (u.includes('/partner/tempat/missing_place')) return jsonRes({ status: 404, message: 'Not found' }, 404);
      if (u.includes('/partner/tempat')) {
        return jsonRes({ page: 1, perPage: 30, totalItems: 1, totalPages: 1, items: [SAMPLE_PLACE] });
      }
      if (u.includes('/partner/hidangan')) {
        return jsonRes({
          items: [{ id: 'dish1', tempat: 'place_rasti_01', nama: 'Nasi Timbel Komplit', harga: 28000, gambar: 'nasi' }],
        });
      }
      if (u.includes('/partner/ulasan')) {
        return jsonRes({
          items: [{ id: 'rev1', tempat_id: 'place_rasti_01', penulis: 'Rani', persona: 'balita', rating: 5, komentar: 'Ada kursi bayi!' }],
        });
      }
    }

    if (u.startsWith('https://stepsafe.test/api')) {
      if (state.stepsafeStatus) return jsonRes({ error: 'TOO_MANY_REQUESTS', message: 'Rate limited' }, state.stepsafeStatus);
      if (u.endsWith('/health')) return jsonRes({ status: 'ok', service: 'stepsafe-core', database: 'connected' });
      if (headers['x-api-key'] !== 'stepsafe_key_test') return jsonRes({ error: 'UNAUTHORIZED', message: 'Bad key' }, 401);
      if (u.includes('/walkability')) {
        return jsonRes(state.stepsafeZeroReports
          ? { ...SAMPLE_WALKABILITY, score: 85, label: 'Sangat Layak', verified_report_count: 0, disability_barrier_count: 0 }
          : SAMPLE_WALKABILITY);
      }
      if (u.includes('/insights')) {
        return jsonRes(state.stepsafeZeroReports
          ? { ...SAMPLE_INSIGHTS, total_verified_reports: 0, disability_barrier_ratio: 0, dominant_issues: [], walkability_score: 85 }
          : SAMPLE_INSIGHTS);
      }
    }

    throw new Error(`Unhandled mock URL: ${u}`);
  };
  return { impl, calls };
}

async function startFixture({ envOverrides = {}, state = {}, nowFn } = {}) {
  const cfg = loadConfig({ ...BASE_ENV, ...envOverrides });
  const cache = createMemoryCache(nowFn ? { now: nowFn } : {});
  const mock = makeMockFetch({ state });
  const app = createIntegrationApp({ cfg, fetchImpl: mock.impl, cache });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  async function req(path, { method = 'GET', body, headers = {} } = {}) {
    const res = await fetch(base + path, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = res.status === 204 ? '' : await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = null; }
    return { status: res.status, body: json, text };
  }
  return {
    req,
    calls: mock.calls,
    state,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test('health check (shallow & deep) and openapi.yaml contract', async () => {
  const state = {};
  const f = await startFixture({ state });
  try {
    const shallow = await f.req('/api/health');
    assert.equal(shallow.status, 200);
    assert.equal(shallow.body.status, 'ok');

    const deepOk = await f.req('/api/health?deep=true');
    assert.equal(deepOk.status, 200);
    assert.equal(deepOk.body.status, 'ok');
    assert.equal(deepOk.body.upstreams.berangkatpas.status, 'ok');
    assert.equal(deepOk.body.upstreams.culinear.status, 'ok');
    assert.equal(deepOk.body.upstreams.stepsafe.status, 'ok');

    state.culinearStatus = 530;
    const deepDeg = await f.req('/api/health?deep=true');
    assert.equal(deepDeg.status, 200);
    assert.equal(deepDeg.body.status, 'degraded');
    assert.equal(deepDeg.body.upstreams.culinear.status, 'unavailable');

    const specRes = await f.req('/api/openapi.yaml');
    assert.equal(specRes.status, 200);
    const parsed = YAML.parse(specRes.text);
    assert.equal(parsed.openapi, '3.0.3');
    assert.ok(parsed.paths['/api/v1/integration/culinary/plan']);
  } finally {
    await f.close();
  }
});

test('transparent proxy forwards /api/v1/* to STB core and handles STB outage', async () => {
  const state = {};
  const f = await startFixture({ state });
  try {
    const login = await f.req('/api/v1/auth/login', {
      method: 'POST',
      body: { email: 'demo@itb.ac.id', password: 'password123' },
    });
    assert.equal(login.status, 200);
    assert.equal(login.body.token, 'valid-jwt');

    const del = await f.req('/api/v1/schedules/sched-1', {
      method: 'DELETE',
      headers: { Authorization: 'Bearer valid-jwt' },
    });
    assert.equal(del.status, 204);

    state.coreDown = true;
    const down = await f.req('/api/v1/auth/me', { headers: { Authorization: 'Bearer valid-jwt' } });
    assert.equal(down.status, 502);
    assert.equal(down.body.error.code, 'CORE_UNAVAILABLE');
  } finally {
    await f.close();
  }
});

test('culinary places uses X-API-Key, caches, and falls back to stale cache on CuliNear 530', async () => {
  let clock = 1_000_000;
  const state = {};
  const f = await startFixture({ state, nowFn: () => clock });
  try {
    const first = await f.req('/api/v1/integration/culinary/places?jenis=Tradisional&fasilitas=ramp&lat=-6.8915&lng=107.6107');
    assert.equal(first.status, 200);
    assert.equal(first.body.items.length, 1);
    assert.equal(first.body.sources.culinear.status, 'available');
    assert.equal(first.body.sources.culinear.cached, false);
    assert.ok(Number.isInteger(first.body.items[0].distanceMeters));
    assert.equal(f.calls.length, 1);
    assert.equal(f.calls[0].headers['x-api-key'], 'cl_test_key');
    assert.match(f.calls[0].url, /filter=/);

    // Within TTL -> cache hit, no upstream call
    const cachedRes = await f.req('/api/v1/integration/culinary/places?jenis=Tradisional&fasilitas=ramp&lat=-6.8915&lng=107.6107');
    assert.equal(cachedRes.body.sources.culinear.cached, true);
    assert.equal(f.calls.length, 1);

    // Expire fresh TTL & simulate CuliNear 530 -> stale cache fallback
    clock += 15 * 60_000;
    state.culinearStatus = 530;
    const stale = await f.req('/api/v1/integration/culinary/places?jenis=Tradisional&fasilitas=ramp&lat=-6.8915&lng=107.6107');
    assert.equal(stale.status, 200);
    assert.equal(stale.body.degraded, true);
    assert.equal(stale.body.sources.culinear.status, 'stale');
    assert.equal(stale.body.items.length, 1);
  } finally {
    await f.close();
  }
});

test('culinary detail aggregates CuliNear + StepSafe and degrades gracefully when StepSafe fails', async () => {
  const state = {};
  const f = await startFixture({ state });
  try {
    const ok = await f.req('/api/v1/integration/culinary/places/place_rasti_01');
    assert.equal(ok.status, 200);
    assert.equal(ok.body.place.nama, 'Warung Nasi Ibu Rasti');
    assert.equal(ok.body.dishes.length, 1);
    assert.equal(ok.body.reviews[0].personaLabel, 'Anak');
    assert.equal(ok.body.walkability.score, 56);
    assert.equal(ok.body.insights.dominantIssues[0].category, 'no_ramp');

    const f2 = await startFixture({ state: { stepsafeStatus: 429 } });
    try {
      const partial = await f2.req('/api/v1/integration/culinary/places/place_rasti_01');
      assert.equal(partial.status, 200);
      assert.equal(partial.body.place.id, 'place_rasti_01');
      assert.equal(partial.body.walkability, null);
      assert.equal(partial.body.sources.stepsafeWalkability.status, 'unavailable');
    } finally {
      await f2.close();
    }
  } finally {
    await f.close();
  }
});

test('POST /culinary/plan orchestrates 3 services and degrades partially on upstream failure', async () => {
  const state = {};
  const f = await startFixture({ state });
  try {
    const bad = await f.req('/api/v1/integration/culinary/plan', { method: 'POST', body: { placeId: 'place_rasti_01' } });
    assert.equal(bad.status, 400);

    const plan = await f.req('/api/v1/integration/culinary/plan', {
      method: 'POST',
      body: {
        placeId: 'place_rasti_01',
        origin: { lat: -6.8915, lng: 107.6107, label: 'Kampus ITB' },
        date: '2026-12-10',
        arrivalTime: '12:00',
        mode: 'walk',
      },
    });
    assert.equal(plan.status, 200);
    assert.equal(plan.body.openStatus.status, 'open');
    assert.equal(plan.body.departure.departAt, '2026-12-10T11:35:00+07:00');
    assert.equal(plan.body.walkability.score, 56);
    assert.equal(plan.body.schedulePrefill.destination.label, 'Warung Nasi Ibu Rasti');
    assert.equal(plan.body.sources.berangkatpas.status, 'available');
    assert.equal(plan.body.sources.culinear.status, 'available');
    assert.equal(plan.body.sources.stepsafeWalkability.status, 'available');

    // Simulate BerangkatPas preview 503 & StepSafe 503 on a fresh fixture
    const fDeg = await startFixture({ state: { corePreviewFail: true, stepsafeStatus: 503 } });
    try {
      const deg = await fDeg.req('/api/v1/integration/culinary/plan', {
        method: 'POST',
        body: {
          placeId: 'place_rasti_01',
          origin: { lat: -6.8915, lng: 107.6107 },
          date: '2026-12-10',
          arrivalTime: '21:00',
          mode: 'car',
        },
      });
      assert.equal(deg.status, 200);
      assert.equal(deg.body.openStatus.status, 'closed');
      assert.equal(deg.body.departure, null);
      assert.equal(deg.body.walkability, null);
      assert.equal(deg.body.sources.berangkatpas.status, 'unavailable');
      assert.ok(deg.body.advisories.some((a) => a.code === 'PLACE_CLOSED_AT_ARRIVAL'));
    } finally {
      await fDeg.close();
    }
  } finally {
    await f.close();
  }
});

test('area-context & schedule detail enrich STB data and survive partner outages', async () => {
  const f = await startFixture({ state: { stepsafeZeroReports: true } });
  try {
    const area = await f.req('/api/v1/integration/area-context?lat=-6.8915&lng=107.6107&radius=500&mode=walk');
    assert.equal(area.status, 200);
    assert.equal(area.body.walkability.hasReports, false);
    assert.equal(area.body.walkability.noReportsMessage, 'Belum ada laporan trotoar di area ini');
    assert.equal(area.body.nearbyCulinary.length, 1);

    const noAuth = await f.req('/api/v1/integration/schedules/sched-1/detail?date=2026-12-10');
    assert.equal(noAuth.status, 401);

    const detail = await f.req('/api/v1/integration/schedules/sched-1/detail?date=2026-12-10', {
      headers: { Authorization: 'Bearer valid-jwt' },
    });
    assert.equal(detail.status, 200);
    assert.equal(detail.body.schedule.id, 'sched-1');
    assert.equal(detail.body.recommendation.totalMinutes, 32);
    assert.equal(detail.body.modeComparison.options.length, 3);
    assert.equal(detail.body.areaContext.nearbyCulinary.length, 1);
  } finally {
    await f.close();
  }

  // Both partners down -> schedule detail STILL succeeds with core BerangkatPas data
  const fBothDown = await startFixture({ state: { culinearStatus: 530, stepsafeStatus: 503 } });
  try {
    const detail = await fBothDown.req('/api/v1/integration/schedules/sched-1/detail?date=2026-12-10', {
      headers: { Authorization: 'Bearer valid-jwt' },
    });
    assert.equal(detail.status, 200);
    assert.equal(detail.body.recommendation.id, 'rec-1');
    assert.equal(detail.body.areaContext.walkability, null);
    assert.deepEqual(detail.body.areaContext.nearbyCulinary, []);
    assert.equal(detail.body.sources.culinear.status, 'unavailable');
    assert.equal(detail.body.sources.stepsafeWalkability.status, 'unavailable');
  } finally {
    await fBothDown.close();
  }
});

test('REQUIRE_USER_AUTH=true enforces Bearer JWT verified against STB core', async () => {
  const f = await startFixture({ envOverrides: { REQUIRE_USER_AUTH: 'true' } });
  try {
    const denied = await f.req('/api/v1/integration/culinary/places');
    assert.equal(denied.status, 401);

    const badToken = await f.req('/api/v1/integration/culinary/places', {
      headers: { Authorization: 'Bearer wrong-token' },
    });
    assert.equal(badToken.status, 401);

    const allowed = await f.req('/api/v1/integration/culinary/places', {
      headers: { Authorization: 'Bearer valid-jwt' },
    });
    assert.equal(allowed.status, 200);
  } finally {
    await f.close();
  }
});

test('partner mock fallback serves identical-shape data when CuliNear & StepSafe return 530', async () => {
  const f = await startFixture({
    envOverrides: { ENABLE_PARTNER_MOCK_FALLBACK: 'true' },
    state: { culinearStatus: 530, stepsafeStatus: 530 },
  });
  try {
    const places = await f.req('/api/v1/integration/culinary/places?jenis=Tradisional&fasilitas=kursi_bayi&lat=-6.8915&lng=107.6107');
    assert.equal(places.status, 200);
    assert.equal(places.body.degraded, false);
    assert.equal(places.body.sources.culinear.status, 'mock');
    assert.equal(places.body.sources.culinear.mock, true);
    assert.ok(places.body.items.length >= 1);
    assert.ok(places.body.items.every((p) => p.jenis === 'Tradisional' && p.fasilitasKhusus.includes('kursi_bayi')));

    const detail = await f.req('/api/v1/integration/culinary/places/aakbke0d27xoyqr');
    assert.equal(detail.status, 200);
    assert.equal(detail.body.place.nama, 'Rooftop Es Krim Senja');
    assert.ok(detail.body.dishes.length > 0);
    assert.ok(detail.body.reviews.length > 0);
    assert.equal(detail.body.walkability.score, 64);
    assert.equal(detail.body.sources.culinearPlace.status, 'mock');
    assert.equal(detail.body.sources.stepsafeWalkability.status, 'mock');

    const area = await f.req('/api/v1/integration/area-context?lat=-6.8915&lng=107.6107&radius=500&mode=walk');
    assert.equal(area.status, 200);
    assert.equal(area.body.walkability.label, 'Layak');
    assert.ok(area.body.nearbyCulinary.length > 0);
    assert.equal(area.body.sources.stepsafeWalkability.status, 'mock');
    assert.equal(area.body.sources.culinear.status, 'mock');

    const plan = await f.req('/api/v1/integration/culinary/plan', {
      method: 'POST',
      body: {
        placeId: 'aakbke0d27xoyqr',
        origin: { lat: -6.8915, lng: 107.6107 },
        date: '2026-12-10',
        arrivalTime: '12:00',
        mode: 'walk',
      },
    });
    assert.equal(plan.status, 200);
    assert.equal(plan.body.openStatus.status, 'open');
    assert.equal(plan.body.departure.departAt, '2026-12-10T11:35:00+07:00');
    assert.equal(plan.body.sources.berangkatpas.status, 'available');
    assert.equal(plan.body.sources.culinear.status, 'mock');
    assert.equal(plan.body.sources.stepsafeWalkability.status, 'mock');
  } finally {
    await f.close();
  }

  // Real 404 from live CuliNear is preserved (not masked by mock)
  const fLive404 = await startFixture({ envOverrides: { ENABLE_PARTNER_MOCK_FALLBACK: 'true' } });
  try {
    const missing = await fLive404.req('/api/v1/integration/culinary/places/missing_place');
    assert.equal(missing.status, 404);
  } finally {
    await fLive404.close();
  }
});
