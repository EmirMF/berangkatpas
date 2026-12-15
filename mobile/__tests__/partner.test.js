import { createApi } from '../src/services/ApiService';
import { createMemoryTokenStore } from '../src/services/tokenStore';
import {
  aqiLabel,
  formatRupiah,
  normalizeAdvisories,
  normalizeIssues,
  normalizeWalkability,
  sourceDown,
  validPoint,
  walkabilityTone,
} from '../src/utils/partner';

function res(status, body) {
  return { status, ok: status >= 200 && status < 300, json: async () => body };
}

function makeApi(handler) {
  const calls = [];
  const fetchImpl = jest.fn(async (url, opts) => {
    calls.push({ url, opts });
    return handler(url, opts);
  });
  const api = createApi({
    baseUrl: 'http://core',
    integrationUrl: 'http://integration',
    fetchImpl,
    tokenStore: createMemoryTokenStore({ token: 'tok', refreshToken: 'bpr' }),
    timeoutMs: 200,
    partnerTimeoutMs: 50,
  });
  return { api, calls };
}

describe('ApiService mitra', () => {
  test('endpoint mitra memakai base URL integrasi, endpoint inti tetap ke backend inti', async () => {
    const { api, calls } = makeApi(() => res(200, { items: [] }));
    await api.listSchedules();
    await api.listCulinaryPlaces({ jenis: 'Viral', lat: -6.89, lng: 107.61, q: '' });
    await api.getCulinaryPlace('a/b', 300);
    await api.getAreaContext({ lat: -6.89, lng: 107.61, mode: 'walk' });
    expect(calls.map((c) => c.url)).toEqual([
      'http://core/api/v1/schedules',
      'http://integration/api/v1/integration/culinary/places?jenis=Viral&lat=-6.89&lng=107.61',
      'http://integration/api/v1/integration/culinary/places/a%2Fb?radius=300',
      'http://integration/api/v1/integration/area-context?lat=-6.89&lng=107.61&radius=500&mode=walk',
    ]);
    expect(calls[3].opts.headers.Authorization).toBe('Bearer tok');
  });

  test('planCulinaryTrip mengirim POST dengan body JSON', async () => {
    const { api, calls } = makeApi(() => res(200, { openStatus: { status: 'open' } }));
    await api.planCulinaryTrip({ placeId: 'x', mode: 'walk' });
    expect(calls[0].opts.method).toBe('POST');
    expect(JSON.parse(calls[0].opts.body)).toEqual({ placeId: 'x', mode: 'walk' });
  });

  test('mitra lambat memicu TIMEOUT sesuai batas mitra, bukan batas inti', async () => {
    const { api } = makeApi(
      (url, opts) =>
        new Promise((resolve, reject) => {
          opts.signal.addEventListener('abort', () => reject(Object.assign(new Error('abort'), { name: 'AbortError' })));
        })
    );
    const started = Date.now();
    await expect(api.getAreaContext({ lat: -6.9, lng: 107.6 })).rejects.toMatchObject({ code: 'TIMEOUT' });
    expect(Date.now() - started).toBeLessThan(180);
  });

  test('layanan integrasi mati tidak memengaruhi panggilan inti', async () => {
    const { api } = makeApi((url) => {
      if (url.startsWith('http://integration')) return res(503, { error: { code: 'UPSTREAM', message: 'x' } });
      return res(200, { items: [{ id: 's1' }] });
    });
    await expect(api.getAreaContext({ lat: -6.9, lng: 107.6 })).rejects.toMatchObject({ status: 503 });
    expect(await api.listSchedules()).toEqual([{ id: 's1' }]);
  });
});

describe('utilitas mitra', () => {
  test('warna lencana mengikuti label StepSafe, dan jatuh ke skor bila label asing', () => {
    expect(walkabilityTone('Sangat Layak')).toBe('success');
    expect(walkabilityTone('Layak')).toBe('primary');
    expect(walkabilityTone('Cukup')).toBe('warn');
    expect(walkabilityTone('Kurang Layak')).toBe('danger');
    expect(walkabilityTone('Tidak Layak')).toBe('danger');
    expect(walkabilityTone('???', 85)).toBe('success');
    expect(walkabilityTone('', 30)).toBe('danger');
  });

  test('normalizeWalkability menolak data rusak dan membatasi skor 0-100', () => {
    expect(normalizeWalkability(null)).toBeNull();
    expect(normalizeWalkability({ score: 'abc' })).toBeNull();
    expect(normalizeWalkability({ score: 140, label: 'Layak', verifiedReportCount: 3 }).score).toBe(100);
    expect(normalizeWalkability({ score: 50, verifiedReportCount: 0 }).hasReports).toBe(false);
    expect(normalizeWalkability({ score: 50, verifiedReportCount: 2, hasReports: true }).hasReports).toBe(true);
  });

  test('isu dominan dan advisory disaring dari data yang tidak lengkap', () => {
    expect(normalizeIssues({ dominantIssues: [{ label: 'A', count: 2 }, null, { count: 1 }, { label: 'B' }, { label: 'C' }, { label: 'D' }] }).map((i) => i.label)).toEqual(['A', 'B', 'C']);
    expect(normalizeIssues(undefined)).toEqual([]);
    expect(normalizeAdvisories([{ level: 'warn', code: 'X', message: 'm' }, { level: 'aneh', message: 'n' }, { level: 'info' }])).toEqual([
      { level: 'warn', code: 'X', message: 'm' },
      { level: 'info', code: 'n', message: 'n' },
    ]);
    expect(normalizeAdvisories(null)).toEqual([]);
  });

  test('sourceDown hanya benar bila status unavailable', () => {
    expect(sourceDown({ culinear: { status: 'unavailable' } }, 'culinear')).toBe(true);
    expect(sourceDown({ culinear: { status: 'available' } }, 'culinear')).toBe(false);
    expect(sourceDown(undefined, 'culinear')).toBe(false);
  });

  test('validPoint menolak koordinat tidak valid atau di luar Indonesia', () => {
    expect(validPoint('-6.89', '107.61')).toEqual({ lat: -6.89, lng: 107.61 });
    expect(validPoint(null, 107)).toBeNull();
    expect(validPoint(0, 0)).toBeNull();
    expect(validPoint(48.8, 2.3)).toBeNull();
    expect(validPoint('abc', 'def')).toBeNull();
  });

  test('format rupiah dan label AQI', () => {
    expect(formatRupiah(28000)).toMatch(/^Rp 28[., ]?000$/);
    expect(formatRupiah('x')).toBe('');
    expect(aqiLabel(15)).toBe('Baik');
    expect(aqiLabel(74)).toBe('Buruk');
    expect(aqiLabel(null)).toBe('');
  });
});

describe('status buka dan prefill', () => {
  const { openStatusNow, buildLocalPrefill, validClock, normalizePlace, distanceLabel } = require('../src/utils/partner');
  const { prefillToForm } = require('../src/utils/validators');
  const at = (h, m) => new Date(Date.UTC(2026, 11, 10, (h - 7 + 24) % 24, m));

  test('openStatusNow memakai jam Jakarta dan mengenali segera tutup', () => {
    expect(openStatusNow('07:00', '20:00', at(12, 0)).status).toBe('open');
    expect(openStatusNow('07:00', '20:00', at(19, 45)).status).toBe('closing_soon');
    expect(openStatusNow('07:00', '20:00', at(20, 0)).status).toBe('closed');
    expect(openStatusNow('07:00', '20:00', at(6, 59)).status).toBe('closed');
    expect(openStatusNow('', '20:00', at(12, 0)).status).toBe('unknown');
  });

  test('jam buka melewati tengah malam', () => {
    expect(openStatusNow('18:00', '02:00', at(23, 0)).status).toBe('open');
    expect(openStatusNow('18:00', '02:00', at(1, 0)).status).toBe('open');
    expect(openStatusNow('18:00', '02:00', at(10, 0)).status).toBe('closed');
  });

  test('buildLocalPrefill menolak tempat dengan koordinat rusak', () => {
    const base = { origin: null, mode: 'walk', arrivalTime: '12:00', date: '2026-12-10' };
    expect(buildLocalPrefill({ ...base, place: { nama: 'A', lat: 'x', lng: null } })).toBeNull();
    expect(buildLocalPrefill({ ...base, place: { nama: 'A', lat: -6.89, lng: 107.61 } }).destination).toEqual({ label: 'A', lat: -6.89, lng: 107.61 });
  });

  test('prefillToForm hanya mengambil field valid', () => {
    const out = prefillToForm({ title: 'T', mode: 'terbang', arrivalTime: '9', date: '2026-12-10', destination: { label: 'D', lat: -6.9, lng: 107.6 }, origin: { lat: 'x', lng: 1 } });
    expect(out).toEqual({ repeat: 'once', title: 'T', destination: { label: 'D', lat: -6.9, lng: 107.6 }, date: '2026-12-10' });
  });

  test('validClock, normalizePlace, distanceLabel', () => {
    expect(validClock('09:30')).toBe('09:30');
    expect(validClock('9:30')).toBe('09:30');
    expect(validClock('0:30')).toBe('00:30');
    expect(validClock('09:5')).toBeNull();
    expect(validClock('24:00')).toBeNull();
    expect(normalizePlace({ id: 1 })).toBeNull();
    expect(normalizePlace({ id: 1, nama: 'A', fasilitasKhusus: 'bukan array' }).fasilitasKhusus).toEqual([]);
    expect(distanceLabel(190)).toBe('190 m');
    expect(distanceLabel(1500)).toBe('1,5 km');
    expect(distanceLabel(null)).toBe('');
  });
});

describe('foto dan alamat tempat', () => {
  const { safeImageUrl, addressLine, normalizePlace } = require('../src/utils/partner');
  test('hanya URL https yang dipakai sebagai foto', () => {
    expect(safeImageUrl('https://x.test/a.jpg')).toBe('https://x.test/a.jpg');
    expect(safeImageUrl('http://x.test/a.jpg')).toBe('');
    expect(safeImageUrl('javascript:alert(1)')).toBe('');
    expect(safeImageUrl(null)).toBe('');
    expect(normalizePlace({ id: 1, nama: 'A', gambar: 'ftp://x' }).gambar).toBe('');
  });
  test('alamat tidak menggandakan nama kota', () => {
    expect(addressLine('Jl. Gelap Nyawang No. 12, Coblong, Bandung', 'Bandung')).toBe('Jl. Gelap Nyawang No. 12, Coblong, Bandung');
    expect(addressLine('Jl. A', 'Bandung')).toBe('Jl. A, Bandung');
    expect(addressLine('', 'Bandung')).toBe('Bandung');
    expect(addressLine('Jl. A', '')).toBe('Jl. A');
  });
});

describe('arrivalPassed', () => {
  const { arrivalPassed } = require('../src/utils/partner');
  const now = new Date('2026-12-09T05:00:00Z');
  test('hari ini: lewat bila jam tiba sudah lewat di Jakarta', () => {
    expect(arrivalPassed('2026-12-09', '10:00', now)).toBe(true);
    expect(arrivalPassed('2026-12-09', '13:00', now)).toBe(false);
  });
  test('besok tidak pernah lewat', () => {
    expect(arrivalPassed('2026-12-10', '00:01', now)).toBe(false);
  });
});

describe('findCulinearMatch & suggestOpeningSlot', () => {
  const { findCulinearMatch, suggestOpeningSlot } = require('../src/utils/partner');
  const items = [
    { id: 'a', nama: 'Warung A', lat: -6.8915, lng: 107.6107 },
    { id: 'b', nama: 'Rooftop Senja', lat: -6.8925, lng: 107.6107 },
  ];
  test('cocok bila persis di titik yang sama', () => {
    expect(findCulinearMatch({ lat: -6.89151, lng: 107.61071, label: 'apa saja' }, items).id).toBe('a');
  });
  test('tempat berbeda ±110 m tanpa nama mirip tidak cocok, tapi nama mirip dalam 300 m cocok', () => {
    expect(findCulinearMatch({ lat: -6.8925, lng: 107.6117, label: 'Kampus' }, [items[0]])).toBeNull();
    expect(findCulinearMatch({ lat: -6.8935, lng: 107.6107, label: 'Rooftop Senja Bandung' }, items).id).toBe('b');
  });
  test('titik tidak valid atau daftar kosong menghasilkan null', () => {
    expect(findCulinearMatch({ lat: null, lng: 107 }, items)).toBeNull();
    expect(findCulinearMatch({ lat: -6.89, lng: 107.61 }, [])).toBeNull();
  });
  test('saran jam buka: sebelum buka tetap hari itu, setelah tutup pindah besok', () => {
    const now = new Date('2026-12-09T05:00:00Z');
    expect(suggestOpeningSlot({ openTime: '06:30', arrival: '05:00', date: '2026-12-10', now })).toEqual({ date: '2026-12-10', arrival: '06:30' });
    expect(suggestOpeningSlot({ openTime: '06:30', arrival: '22:00', date: '2026-12-09', now })).toEqual({ date: '2026-12-10', arrival: '06:30' });
    expect(suggestOpeningSlot({ openTime: '', arrival: '22:00', date: '2026-12-09', now })).toBeNull();
  });
});
