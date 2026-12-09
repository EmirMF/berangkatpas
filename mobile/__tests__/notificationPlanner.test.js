import { planNotifications, eventBody, MAX_SCHEDULED } from '../src/services/notificationPlanner';

const NOW = new Date('2026-11-24T20:00:00Z');

function item(key, revision, events, extra = {}) {
  const [scheduleId, occurrenceDate] = key.split(':');
  return {
    reminderKey: key,
    scheduleId,
    occurrenceDate,
    title: 'Kuliah',
    revision,
    recommendation: {
      departAt: events[events.length - 1].at,
      navigationUrl: 'https://www.openstreetmap.org/directions',
      reminderEvents: events,
    },
    ...extra,
  };
}

const E = (at, ...kinds) => ({ at, kinds });

describe('planNotifications', () => {
  test('menjadwalkan semua event masa depan dan melewati yang sudah lewat', () => {
    const plan = planNotifications({
      items: [item('s1:2026-11-25', 'r1', [E('2026-11-24T23:00:00+07:00', 'prepare'), E('2026-11-25T07:00:00+07:00', 'departure_soon'), E('2026-11-25T07:20:00+07:00', 'depart')])],
      now: NOW,
    });
    expect(plan.schedule.map((s) => s.at)).toEqual(['2026-11-25T07:00:00+07:00', '2026-11-25T07:20:00+07:00']);
  });

  test('event dengan dua kinds menjadi satu notifikasi gabungan', () => {
    const plan = planNotifications({
      items: [item('s1:2026-11-25', 'r1', [E('2026-11-25T07:00:00+07:00', 'prepare', 'departure_soon'), E('2026-11-25T07:20:00+07:00', 'depart')])],
      now: NOW,
    });
    expect(plan.schedule).toHaveLength(2);
    expect(plan.schedule[0].body).toContain('bersiap');
    expect(plan.schedule[0].body).toContain('20 menit');
  });

  test('revisi sama dan id sudah tersimpan: tidak dijadwalkan ulang', () => {
    const plan = planNotifications({
      items: [item('s1:2026-11-25', 'r1', [E('2026-11-25T07:20:00+07:00', 'depart')])],
      stored: { 's1:2026-11-25': { revision: 'r1', ids: ['a'] } },
      now: NOW,
    });
    expect(plan.schedule).toHaveLength(0);
    expect(plan.cancelKeys).toEqual([]);
    expect(plan.keep).toEqual(['s1:2026-11-25']);
  });

  test('revisi berubah: batalkan yang lama dan buat ulang', () => {
    const plan = planNotifications({
      items: [item('s1:2026-11-25', 'r2', [E('2026-11-25T07:20:00+07:00', 'depart')])],
      stored: { 's1:2026-11-25': { revision: 'r1', ids: ['a'] } },
      now: NOW,
    });
    expect(plan.cancelKeys).toEqual(['s1:2026-11-25']);
    expect(plan.schedule).toHaveLength(1);
    expect(plan.schedule[0].revision).toBe('r2');
  });

  test('kunci yang hilang dari manifest dibatalkan', () => {
    const plan = planNotifications({
      items: [],
      stored: { 's9:2026-11-26': { revision: 'x', ids: ['z'] } },
      now: NOW,
    });
    expect(plan.cancelKeys).toEqual(['s9:2026-11-26']);
  });

  test('kunci dengan error dipertahankan, bukan dihapus', () => {
    const plan = planNotifications({
      items: [],
      errors: [{ scheduleId: 's9', occurrenceDate: '2026-11-26', code: 'ROUTE_UNAVAILABLE' }],
      stored: { 's9:2026-11-26': { revision: 'x', ids: ['z'] } },
      now: NOW,
    });
    expect(plan.cancelKeys).toEqual([]);
    expect(plan.hasErrors).toBe(true);
  });

  test('batas jumlah notifikasi perangkat', () => {
    const events = Array.from({ length: 70 }, (_, i) => E(`2026-12-${String((i % 28) + 1).padStart(2, '0')}T0${i % 10}:00:00+07:00`, 'depart'));
    const items = events.map((e, i) => item(`s${i}:2026-12-01`, `r${i}`, [e]));
    const plan = planNotifications({ items, now: NOW });
    expect(plan.schedule).toHaveLength(MAX_SCHEDULED);
    expect(plan.dropped).toBe(10);
  });

  test('nextDepartAt adalah keberangkatan paling awal', () => {
    const plan = planNotifications({
      items: [
        item('a:2026-11-26', 'r', [E('2026-11-26T08:00:00+07:00', 'depart')]),
        item('b:2026-11-25', 'r', [E('2026-11-25T07:00:00+07:00', 'depart')]),
      ],
      now: NOW,
    });
    expect(plan.nextDepartAt).toBe('2026-11-25T07:00:00+07:00');
  });

  test('eventBody menggabungkan urutan prepare, soon, depart', () => {
    expect(eventBody(['departure_soon', 'prepare'], 'Kuliah')).toBe('Mulai bersiap untuk Kuliah. 20 menit lagi waktunya berangkat');
  });
});
