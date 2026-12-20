import { ARRIVAL_DWELL_MS, ARRIVAL_MAX_ACCURACY_M, ARRIVAL_RADIUS_M, ARRIVAL_UNDO_SECONDS, clampArrival, judgeFix, validDestination } from '../src/utils/arrival';

const dest = { lat: -6.9, lng: 107.6 };
const fix = (latitude, longitude, accuracy = 10) => ({ coords: { latitude, longitude, accuracy } });
const metersNorth = (m) => -6.9 + m / 111320;

describe('konstanta', () => {
  test('sesuai kesepakatan: 30 detik dan sekitar 100 m', () => {
    expect(ARRIVAL_DWELL_MS).toBe(30000);
    expect(ARRIVAL_RADIUS_M).toBe(100);
    expect(ARRIVAL_MAX_ACCURACY_M).toBe(100);
    expect(ARRIVAL_UNDO_SECONDS).toBe(8);
  });
});

describe('judgeFix', () => {
  test('tepat di tujuan dan 90 m dari tujuan dianggap dekat', () => {
    expect(judgeFix(fix(-6.9, 107.6), dest)).toBe('near');
    expect(judgeFix(fix(metersNorth(90), 107.6), dest)).toBe('near');
  });

  test('120 m dan 1 km dianggap jauh', () => {
    expect(judgeFix(fix(metersNorth(120), 107.6), dest)).toBe('far');
    expect(judgeFix(fix(metersNorth(1000), 107.6), dest)).toBe('far');
  });

  test('akurasi lebih buruk dari 100 m diabaikan, bukan dianggap jauh', () => {
    expect(judgeFix(fix(-6.9, 107.6, 250), dest)).toBe('ignore');
    expect(judgeFix(fix(-6.9, 107.6, 100), dest)).toBe('near');
    expect(judgeFix(fix(metersNorth(5000), 107.6, 400), dest)).toBe('ignore');
  });

  test('akurasi tidak diketahui tetap dinilai', () => {
    expect(judgeFix({ coords: { latitude: -6.9, longitude: 107.6 } }, dest)).toBe('near');
  });

  test('data rusak diabaikan', () => {
    expect(judgeFix(null, dest)).toBe('ignore');
    expect(judgeFix({}, dest)).toBe('ignore');
    expect(judgeFix(fix(NaN, 107.6), dest)).toBe('ignore');
    expect(judgeFix(fix(-6.9, 107.6), null)).toBe('ignore');
    expect(judgeFix(fix(-6.9, 107.6), { lat: 'x', lng: 1 })).toBe('ignore');
  });

  test('radius bisa diganti', () => {
    expect(judgeFix(fix(metersNorth(120), 107.6), dest, { radius: 150 })).toBe('near');
  });
});

describe('validDestination', () => {
  test('hanya titik dengan lat dan lng angka', () => {
    expect(validDestination(dest)).toBe(true);
    expect(validDestination({ lat: 1 })).toBe(false);
    expect(validDestination(null)).toBe(false);
  });
});

describe('clampArrival', () => {
  test('tidak lebih awal dari waktu mulai berangkat', () => {
    const detected = new Date('2026-12-25T10:00:00Z');
    expect(clampArrival(detected, '2026-12-25T18:00:00+07:00').toISOString()).toBe('2026-12-25T11:00:00.000Z');
    expect(clampArrival(detected, '2026-12-25T16:00:00+07:00').toISOString()).toBe('2026-12-25T10:00:00.000Z');
  });

  test('startedAt rusak memakai waktu deteksi, deteksi rusak menghasilkan null', () => {
    const detected = new Date('2026-12-25T10:00:00Z');
    expect(clampArrival(detected, 'x').toISOString()).toBe('2026-12-25T10:00:00.000Z');
    expect(clampArrival('bukan tanggal', '2026-12-25T16:00:00+07:00')).toBeNull();
  });
});
