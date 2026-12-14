import {
  arrivalIso,
  arrivalPromptTime,
  departureNote,
  diffMinutes,
  readyLabel,
  stepArrival,
  tripPhase,
} from '../src/utils/trip';

const dep = '2026-12-14T07:00:00+07:00';
const arr = '2026-12-14T08:00:00+07:00';
const at = (iso) => new Date(iso);

describe('arrivalIso dan diffMinutes', () => {
  test('menyusun ISO WIB dari tanggal dan jam', () => {
    expect(arrivalIso('2026-12-14', '08:00')).toBe('2026-12-14T08:00:00+07:00');
  });

  test('selisih menit dibulatkan dan bertanda', () => {
    expect(diffMinutes(dep, arr)).toBe(60);
    expect(diffMinutes(arr, dep)).toBe(-60);
  });

  test('masukan tidak valid menghasilkan null', () => {
    expect(diffMinutes('bukan-tanggal', arr)).toBeNull();
    expect(diffMinutes(dep, undefined)).toBeNull();
  });
});

describe('tripPhase', () => {
  test('sebelum 10 menit dari jam berangkat: upcoming', () => {
    expect(tripPhase({ departAt: dep, arrivalAt: arr, now: at('2026-12-14T06:40:00+07:00') })).toBe('upcoming');
  });

  test('10 menit sebelum berangkat sampai batas toleransi: ready', () => {
    expect(tripPhase({ departAt: dep, arrivalAt: arr, now: at('2026-12-14T06:50:00+07:00') })).toBe('ready');
    expect(tripPhase({ departAt: dep, arrivalAt: arr, now: at('2026-12-14T08:30:00+07:00') })).toBe('ready');
  });

  test('lewat 30 menit dari jam tiba tanpa perjalanan: missed', () => {
    expect(tripPhase({ departAt: dep, arrivalAt: arr, now: at('2026-12-14T08:31:00+07:00') })).toBe('missed');
  });

  test('perjalanan berjalan: trip, lalu expired setelah 30 menit dari tiba', () => {
    const trip = { startedAt: dep };
    expect(tripPhase({ departAt: dep, arrivalAt: arr, trip, now: at('2026-12-14T07:30:00+07:00') })).toBe('trip');
    expect(tripPhase({ departAt: dep, arrivalAt: arr, trip, now: at('2026-12-14T08:31:00+07:00') })).toBe('expired');
  });

  test('tanpa jam tiba, batas tiba dianggap satu jam setelah berangkat', () => {
    expect(tripPhase({ departAt: dep, now: at('2026-12-14T08:29:00+07:00') })).toBe('ready');
    expect(tripPhase({ departAt: dep, now: at('2026-12-14T08:31:00+07:00') })).toBe('missed');
  });

  test('jam berangkat rusak tidak membuat layar gagal', () => {
    expect(tripPhase({ departAt: 'rusak', arrivalAt: arr })).toBe('upcoming');
  });
});

describe('label dan catatan', () => {
  test('readyLabel untuk positif, nol, negatif, dan kosong', () => {
    expect(readyLabel(12)).toBe('12 menit lagi');
    expect(readyLabel(0)).toBe('Berangkat sekarang');
    expect(readyLabel(-5)).toBe('Telat 5 menit');
    expect(readyLabel(null)).toBe('');
    expect(readyLabel(undefined)).toBe('');
  });

  test('departureNote membedakan tepat waktu, telat, dan lebih awal', () => {
    expect(departureNote(dep, dep)).toBe('tepat waktu');
    expect(departureNote(dep, '2026-12-14T07:04:00+07:00')).toBe('telat 4 mnt');
    expect(departureNote(dep, '2026-12-14T06:55:00+07:00')).toBe('lebih awal 5 mnt');
    expect(departureNote(dep, 'rusak')).toBe('');
  });
});

describe('arrivalPromptTime', () => {
  test('lima menit setelah jam tiba bila masih jauh di depan', () => {
    const now = at('2026-12-14T06:00:00+07:00');
    expect(arrivalPromptTime(arr, now).toISOString()).toBe(at('2026-12-14T08:05:00+07:00').toISOString());
  });

  test('tidak pernah lebih awal dari sepuluh menit dari sekarang', () => {
    const now = at('2026-12-14T08:30:00+07:00');
    expect(arrivalPromptTime(arr, now).toISOString()).toBe(at('2026-12-14T08:40:00+07:00').toISOString());
  });

  test('jam tiba rusak memakai batas sepuluh menit dari sekarang', () => {
    const now = at('2026-12-14T08:30:00+07:00');
    expect(arrivalPromptTime('rusak', now).toISOString()).toBe(at('2026-12-14T08:40:00+07:00').toISOString());
  });
});

describe('stepArrival', () => {
  const maxDate = at('2026-12-14T09:00:00+07:00');

  test('menggeser menit dan menjaga offset WIB', () => {
    expect(stepArrival(arr, 5, { maxDate })).toBe('2026-12-14T08:05:00+07:00');
    expect(stepArrival(arr, -5, { maxDate })).toBe('2026-12-14T07:55:00+07:00');
  });

  test('tidak melewati waktu sekarang', () => {
    expect(stepArrival('2026-12-14T08:58:00+07:00', 10, { maxDate })).toBe('2026-12-14T09:00:00+07:00');
  });

  test('tidak mundur melewati batas bawah', () => {
    expect(stepArrival(arr, -120, { minIso: dep, maxDate })).toBe(dep);
  });

  test('masukan rusak jatuh ke batas atas', () => {
    expect(stepArrival('rusak', 5, { maxDate })).toBe('2026-12-14T09:00:00+07:00');
  });
});
