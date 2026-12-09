import { clockOf, formatDate, nextOccurrence, weekdaysLabel, formatDelta, toIsoWithOffset, jakartaParts } from '../src/utils/time';

describe('time utils', () => {
  test('clockOf mengambil jam WIB langsung dari string ISO', () => {
    expect(clockOf('2026-11-25T07:12:00+07:00')).toBe('07:12');
    expect(clockOf(null)).toBe('--:--');
  });
  test('formatDate', () => {
    expect(formatDate('2026-11-25')).toBe('Rab, 25 Nov 2026');
    expect(formatDate('bukan tanggal')).toBe('-');
  });
  test('weekdaysLabel', () => {
    expect(weekdaysLabel([1, 2, 3, 4, 5])).toBe('Senin–Jumat');
    expect(weekdaysLabel([0, 1, 2, 3, 4, 5, 6])).toBe('Setiap hari');
    expect(weekdaysLabel([6, 0])).toBe('Min, Sab');
  });
  test('jakartaParts memakai zona WIB walau jam UTC masih hari sebelumnya', () => {
    const p = jakartaParts(new Date('2026-11-24T18:30:00Z'));
    expect(p.date).toBe('2026-11-25');
    expect(p.time).toBe('01:30');
  });
  test('nextOccurrence sekali jalan', () => {
    const now = new Date('2026-11-24T01:00:00Z');
    expect(nextOccurrence({ date: '2026-11-25' }, now)).toBe('2026-11-25');
    expect(nextOccurrence({ date: '2026-11-20' }, now)).toBeNull();
  });
  test('nextOccurrence berulang melewati hari ini jika jam tiba sudah lewat', () => {
    const wedMorning = new Date('2026-11-24T20:00:00Z');
    expect(nextOccurrence({ weekdays: [3], arrivalTime: '08:00' }, wedMorning)).toBe('2026-11-25');
    expect(nextOccurrence({ weekdays: [3], arrivalTime: '03:00' }, wedMorning)).toBe('2026-12-02');
  });
  test('formatDelta', () => {
    expect(formatDelta(0.2)).toBe('Tepat waktu');
    expect(formatDelta(6)).toBe('Terlambat 6 mnt');
    expect(formatDelta(-4)).toBe('Lebih awal 4 mnt');
  });
  test('toIsoWithOffset menulis +07:00', () => {
    expect(toIsoWithOffset(new Date('2026-11-25T01:06:00Z'))).toBe('2026-11-25T08:06:00+07:00');
  });
});

describe('countdown dan tanggal panjang', () => {
  const { longDate, minutesUntil, countdownLabel } = require('../src/utils/time');

  test('longDate memakai zona WIB', () => {
    expect(longDate(new Date('2026-11-22T17:30:00Z'))).toBe('Senin, 23 November');
  });
  test('minutesUntil menghitung selisih menit', () => {
    expect(minutesUntil('2026-11-23T07:32:00+07:00', new Date('2026-11-23T07:05:00+07:00'))).toBe(27);
    expect(minutesUntil('bukan-tanggal')).toBeNull();
  });
  test('countdownLabel', () => {
    expect(countdownLabel(27)).toBe('27 menit lagi');
    expect(countdownLabel(0)).toBe('Saatnya berangkat');
    expect(countdownLabel(90)).toBe('1 jam 30 menit lagi');
    expect(countdownLabel(120)).toBe('2 jam lagi');
    expect(countdownLabel(3000)).toBe('2 hari lagi');
  });
});
