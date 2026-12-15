import {
  validateLogin,
  validateRegister,
  validateSchedule,
  buildSchedulePayload,
  normalizeTime,
} from '../src/utils/validators';

const place = { lat: -6.9, lng: 107.6, label: 'Rumah' };
const base = {
  title: 'Kuliah',
  origin: place,
  destination: { lat: -6.89, lng: 107.61, label: 'ITB' },
  arrivalTime: '08:00',
  mode: 'motorcycle',
  repeat: 'weekly',
  date: '',
  weekdays: [1, 3],
  preparationMinutes: '15',
};

describe('validateLogin / validateRegister', () => {
  test('menolak email tidak valid dan sandi kosong', () => {
    const e = validateLogin({ email: 'abc', password: '' });
    expect(e.email).toBeTruthy();
    expect(e.password).toBeTruthy();
  });
  test('menerima kredensial benar', () => {
    expect(validateLogin({ email: 'a@b.co', password: 'x' })).toEqual({});
  });
  test('registrasi menolak sandi pendek dan konfirmasi berbeda', () => {
    const e = validateRegister({ email: 'a@b.co', password: 'short', ulangPassword: 'lain' });
    expect(e.password).toBeTruthy();
    expect(e.ulangPassword).toBeTruthy();
  });
  test('registrasi valid', () => {
    expect(validateRegister({ email: 'a@b.co', password: 'password123', ulangPassword: 'password123' })).toEqual({});
  });
});

describe('validateSchedule', () => {
  test('jadwal berulang valid', () => {
    expect(validateSchedule(base)).toEqual({});
  });
  test('lokasi wajib', () => {
    const e = validateSchedule({ ...base, origin: null, destination: null });
    expect(e.origin).toBeTruthy();
    expect(e.destination).toBeTruthy();
  });
  test('jam menerima H:mm dan HH:mm', () => {
    expect(validateSchedule({ ...base, arrivalTime: '8:00' }).arrivalTime).toBeUndefined();
    expect(validateSchedule({ ...base, arrivalTime: '08:00' }).arrivalTime).toBeUndefined();
    expect(validateSchedule({ ...base, arrivalTime: '13:05' }).arrivalTime).toBeUndefined();
    expect(validateSchedule({ ...base, arrivalTime: '23:59' }).arrivalTime).toBeUndefined();
    expect(validateSchedule({ ...base, arrivalTime: '00:30' }).arrivalTime).toBeUndefined();
  });
  test('jam satu digit boleh 0 sampai 9, menit wajib dua digit, rentang 00:00 sampai 23:59', () => {
    expect(validateSchedule({ ...base, arrivalTime: '0:00' }).arrivalTime).toBeUndefined();
    expect(validateSchedule({ ...base, arrivalTime: '0:30' }).arrivalTime).toBeUndefined();
    expect(validateSchedule({ ...base, arrivalTime: '1:00' }).arrivalTime).toBeUndefined();
    expect(validateSchedule({ ...base, arrivalTime: '24:59' }).arrivalTime).toBeTruthy();
    expect(validateSchedule({ ...base, arrivalTime: '8:5' }).arrivalTime).toBeTruthy();
    expect(validateSchedule({ ...base, arrivalTime: '24:00' }).arrivalTime).toBeTruthy();
    expect(validateSchedule({ ...base, arrivalTime: '7:60' }).arrivalTime).toBeTruthy();
    expect(validateSchedule({ ...base, arrivalTime: '' }).arrivalTime).toBeTruthy();
    expect(validateSchedule({ ...base, arrivalTime: 'abc' }).arrivalTime).toBeTruthy();
  });
  test('berulang tanpa hari ditolak', () => {
    expect(validateSchedule({ ...base, weekdays: [] }).weekdays).toBeTruthy();
  });
  test('sekali jalan butuh tanggal nyata', () => {
    const once = { ...base, repeat: 'once' };
    expect(validateSchedule({ ...once, date: '2026-02-30' }).date).toBeTruthy();
    expect(validateSchedule({ ...once, date: '25-11-2026' }).date).toBeTruthy();
    expect(validateSchedule({ ...once, date: '2026-11-25' })).toEqual({});
  });
  test('waktu bersiap 0-120', () => {
    expect(validateSchedule({ ...base, preparationMinutes: '121' }).preparationMinutes).toBeTruthy();
    expect(validateSchedule({ ...base, preparationMinutes: '-1' }).preparationMinutes).toBeTruthy();
    expect(validateSchedule({ ...base, preparationMinutes: '' })).toEqual({});
  });
  test('judul maksimal 80 karakter', () => {
    expect(validateSchedule({ ...base, title: 'x'.repeat(81) }).title).toBeTruthy();
  });
});

describe('normalizeTime', () => {
  test('menambah nol di depan jam satu digit', () => {
    expect(normalizeTime('8:00')).toBe('08:00');
    expect(normalizeTime(' 7:30 ')).toBe('07:30');
  });
  test('format dua digit dibiarkan', () => {
    expect(normalizeTime('08:00')).toBe('08:00');
    expect(normalizeTime('13:45')).toBe('13:45');
  });
  test('jam 0 satu digit dinormalkan, nilai tidak valid dikembalikan apa adanya', () => {
    expect(normalizeTime('0:30')).toBe('00:30');
    expect(normalizeTime('24:59')).toBe('24:59');
    expect(normalizeTime('')).toBe('');
    expect(normalizeTime(undefined)).toBe('');
  });
});

describe('buildSchedulePayload', () => {
  test('jam satu digit dikirim sebagai HH:mm', () => {
    expect(buildSchedulePayload({ ...base, arrivalTime: '8:05' }).arrivalTime).toBe('08:05');
  });
  test('berulang hanya mengirim weekdays, tanpa date', () => {
    const p = buildSchedulePayload({ ...base, weekdays: [3, 1] });
    expect(p.weekdays).toEqual([1, 3]);
    expect('date' in p).toBe(false);
    expect(p.preparationMinutes).toBe(15);
    expect(p.origin).toEqual({ lat: -6.9, lng: 107.6, label: 'Rumah' });
  });
  test('sekali jalan hanya mengirim date', () => {
    const p = buildSchedulePayload({ ...base, repeat: 'once', date: '2026-11-25' });
    expect(p.date).toBe('2026-11-25');
    expect('weekdays' in p).toBe(false);
  });
  test('judul kosong tidak dikirim, waktu bersiap kosong menjadi 0', () => {
    const p = buildSchedulePayload({ ...base, title: '  ', preparationMinutes: '' });
    expect('title' in p).toBe(false);
    expect(p.preparationMinutes).toBe(0);
  });
});

describe('batas jam 00:00 sampai 23:59 sama di form dan Jelajah', () => {
  const { validateSchedule: vs } = require('../src/utils/validators');
  const { validClock } = require('../src/utils/partner');
  const ok = ['0:00', '00:00', '0:59', '1:00', '01:00', '9:59', '10:00', '12:30', '23:59'];
  const bad = ['24:00', '23:60', '7:5', '', '-1:00', '1:0', '001:00', 'ab:cd', '2400'];
  test.each(ok)('%s diterima oleh form dan Jelajah', (v) => {
    expect(vs({ ...base, arrivalTime: v }).arrivalTime).toBeUndefined();
    expect(validClock(v)).toBe(normalizeTime(v));
  });
  test.each(bad)('%p ditolak oleh form dan Jelajah', (v) => {
    expect(vs({ ...base, arrivalTime: v }).arrivalTime).toBeDefined();
    expect(validClock(v)).toBeNull();
  });
});
