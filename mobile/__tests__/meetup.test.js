import {
  buildJoinPayload,
  buildMeetupPayload,
  buildMemberPayload,
  buildShareMessage,
  formatCode,
  groupSummary,
  isValidCode,
  normalizeClock,
  normalizeCode,
  originLine,
  roleLabel,
  shortDate,
  statusMeta,
  validateMeetupForm,
  validateMemberForm,
} from '../src/utils/meetup';

const NOW = new Date('2026-12-09T05:00:00Z');
const place = { lat: -6.9175, lng: 107.6096, label: 'Kopi Toko Djawa' };
const origin = { lat: -6.8915, lng: 107.6107, label: 'Kampus ITB' };

const validValues = {
  title: 'Kumpul di Braga',
  destination: place,
  date: '2026-12-25',
  arrivalTime: '19:00',
  displayName: 'Andi',
  origin,
  mode: 'motorcycle',
  preparationMinutes: '15',
  hideOrigin: true,
};

describe('kode gabung', () => {
  test('normalizeCode: huruf besar, tanpa spasi atau strip', () => {
    expect(normalizeCode(' k7m-4xp ')).toBe('K7M4XP');
    expect(normalizeCode('k7m 4xp')).toBe('K7M4XP');
    expect(normalizeCode(null)).toBe('');
  });

  test('normalizeCode tidak memotong kode kepanjangan, supaya salah ketik tidak lolos diam-diam', () => {
    expect(normalizeCode('K7M4XPQ')).toBe('K7M4XPQ');
    expect(isValidCode('K7M4XPQ')).toBe(false);
  });

  test('isValidCode menerima tepat 6 karakter alfanumerik', () => {
    expect(isValidCode('k7m-4xp')).toBe(true);
    expect(isValidCode('K7M4X')).toBe(false);
    expect(isValidCode('K7M4X!')).toBe(false);
    expect(isValidCode('')).toBe(false);
  });

  test('formatCode menampilkan 3+3 untuk kode lengkap', () => {
    expect(formatCode('k7m4xp')).toBe('K7M 4XP');
    expect(formatCode('K7M')).toBe('K7M');
  });
});

describe('normalizeClock', () => {
  test.each([
    ['00:00', '00:00'],
    ['08:05', '08:05'],
    ['19:30', '19:30'],
    ['23:59', '23:59'],
  ])('%s -> %s', (input, expected) => {
    expect(normalizeClock(input)).toBe(expected);
  });

  test.each(['24:00', '12:60', '7', '', 'ab:cd', null])('menolak %p', (input) => {
    expect(normalizeClock(input)).toBeNull();
  });

  test('memakai aturan jam yang sama persis dengan validasi jadwal biasa', () => {
    const { validateSchedule } = require('../src/utils/validators');
    const { validClock } = require('../src/utils/partner');
    const base = { origin: { lat: 1, lng: 1 }, destination: { lat: 1, lng: 1 }, mode: 'walk', repeat: 'once', date: '2026-12-25' };
    for (const v of ['08:00', '8:00', '0:00', '00:00', '24:00', '12:60', '12:5', '23:59', '7', '']) {
      expect(normalizeClock(v)).toBe(validClock(v));
      expect(Boolean(validateSchedule({ ...base, arrivalTime: v }).arrivalTime)).toBe(normalizeClock(v) === null);
    }
  });
});

describe('validateMemberForm', () => {
  test('data lengkap lolos', () => {
    expect(validateMemberForm(validValues, { withPrep: true })).toEqual({});
  });

  test('nama kosong, asal kosong, dan moda salah ditolak', () => {
    const errors = validateMemberForm({ displayName: '  ', origin: null, mode: 'jet' });
    expect(Object.keys(errors).sort()).toEqual(['displayName', 'mode', 'origin']);
  });

  test('nama lebih dari 40 karakter ditolak', () => {
    expect(validateMemberForm({ ...validValues, displayName: 'a'.repeat(41) }).displayName).toMatch(/40/);
    expect(validateMemberForm({ ...validValues, displayName: 'a'.repeat(40) }).displayName).toBeUndefined();
  });

  test('waktu bersiap hanya diperiksa bila withPrep, batas 0 sampai 120', () => {
    expect(validateMemberForm({ ...validValues, preparationMinutes: '999' })).toEqual({});
    expect(validateMemberForm({ ...validValues, preparationMinutes: '999' }, { withPrep: true }).preparationMinutes).toBeDefined();
    expect(validateMemberForm({ ...validValues, preparationMinutes: '120' }, { withPrep: true })).toEqual({});
    expect(validateMemberForm({ ...validValues, preparationMinutes: '' }, { withPrep: true })).toEqual({});
    expect(validateMemberForm({ ...validValues, preparationMinutes: '-5' }, { withPrep: true }).preparationMinutes).toBeDefined();
  });
});

describe('validateMeetupForm', () => {
  test('data lengkap lolos', () => {
    expect(validateMeetupForm(validValues, { now: NOW })).toEqual({});
  });

  test('semua kolom wajib terdeteksi', () => {
    const errors = validateMeetupForm({ mode: 'walk' }, { now: NOW });
    expect(errors.title).toBeDefined();
    expect(errors.destination).toBeDefined();
    expect(errors.date).toBeDefined();
    expect(errors.arrivalTime).toBeDefined();
    expect(errors.displayName).toBeDefined();
    expect(errors.origin).toBeDefined();
  });

  test('nama acara maksimal 80 karakter', () => {
    expect(validateMeetupForm({ ...validValues, title: 'x'.repeat(81) }, { now: NOW }).title).toMatch(/80/);
    expect(validateMeetupForm({ ...validValues, title: 'x'.repeat(80) }, { now: NOW }).title).toBeUndefined();
  });

  test('tanggal yang tidak nyata ditolak', () => {
    expect(validateMeetupForm({ ...validValues, date: '2026-02-30' }, { now: NOW }).date).toBeDefined();
    expect(validateMeetupForm({ ...validValues, date: '25-12-2026' }, { now: NOW }).date).toBeDefined();
  });

  test('jam kumpul 00:00 sampai 23:59 diterima, 24:00 ditolak', () => {
    expect(validateMeetupForm({ ...validValues, arrivalTime: '00:00' }, { now: NOW }).arrivalTime).toBeUndefined();
    expect(validateMeetupForm({ ...validValues, arrivalTime: '23:59' }, { now: NOW }).arrivalTime).toBeUndefined();
    expect(validateMeetupForm({ ...validValues, arrivalTime: '24:00' }, { now: NOW }).arrivalTime).toMatch(/Format jam/);
  });

  test('tanggal lampau dan jam yang sudah lewat hari ini ditolak', () => {
    expect(validateMeetupForm({ ...validValues, date: '2026-12-08' }, { now: NOW }).arrivalTime).toMatch(/sudah lewat/);
    expect(validateMeetupForm({ ...validValues, date: '2026-12-09', arrivalTime: '11:59' }, { now: NOW }).arrivalTime).toMatch(/sudah lewat/);
    expect(validateMeetupForm({ ...validValues, date: '2026-12-09', arrivalTime: '12:00' }, { now: NOW }).arrivalTime).toMatch(/sudah lewat/);
    expect(validateMeetupForm({ ...validValues, date: '2026-12-09', arrivalTime: '12:01' }, { now: NOW })).toEqual({});
  });

  test('mode ubah acara tidak meminta data keberangkatan', () => {
    const edit = { title: 'Baru', destination: place, date: '2026-12-25', arrivalTime: '20:00' };
    expect(validateMeetupForm(edit, { editing: true, now: NOW })).toEqual({});
    expect(validateMeetupForm(edit, { now: NOW }).displayName).toBeDefined();
  });
});

describe('payload', () => {
  test('buildMeetupPayload merapikan nilai', () => {
    const payload = buildMeetupPayload({ ...validValues, title: '  Kumpul  ', arrivalTime: '09:05', preparationMinutes: '' });
    expect(payload).toEqual({
      title: 'Kumpul',
      destination: { lat: -6.9175, lng: 107.6096, label: 'Kopi Toko Djawa' },
      date: '2026-12-25',
      arrivalTime: '09:05',
      displayName: 'Andi',
      origin: { lat: -6.8915, lng: 107.6107, label: 'Kampus ITB' },
      mode: 'motorcycle',
      hideOrigin: true,
      preparationMinutes: 0,
    });
  });

  test('hideOrigin default true, hanya false bila dimatikan eksplisit', () => {
    expect(buildMeetupPayload({ ...validValues, hideOrigin: undefined }).hideOrigin).toBe(true);
    expect(buildMeetupPayload({ ...validValues, hideOrigin: false }).hideOrigin).toBe(false);
  });

  test('mode ubah acara hanya mengirim empat kolom inti', () => {
    expect(Object.keys(buildMeetupPayload(validValues, { editing: true })).sort()).toEqual(['arrivalTime', 'date', 'destination', 'title']);
  });

  test('label kosong dibuang dan label panjang dipotong 120', () => {
    const payload = buildMeetupPayload({ ...validValues, destination: { lat: 1, lng: 2, label: '   ' }, origin: { lat: 1, lng: 2, label: 'x'.repeat(200) } });
    expect(payload.destination).toEqual({ lat: 1, lng: 2 });
    expect(payload.origin.label).toHaveLength(120);
  });

  test('buildJoinPayload menormalkan kode', () => {
    expect(buildJoinPayload({ ...validValues, code: 'k7m-4xp' }).code).toBe('K7M4XP');
  });

  test('buildMemberPayload tamu tidak membawa waktu bersiap maupun hideOrigin', () => {
    const payload = buildMemberPayload({ displayName: ' Sari ', origin, mode: 'walk', preparationMinutes: '30', hideOrigin: true });
    expect(payload).toEqual({ displayName: 'Sari', origin, mode: 'walk' });
  });
});

describe('tampilan peserta', () => {
  test('statusMeta', () => {
    expect(statusMeta('planned')).toEqual({ label: 'Belum berangkat', tone: 'muted' });
    expect(statusMeta('departed')).toEqual({ label: 'Dalam perjalanan', tone: 'primary' });
    expect(statusMeta('arrived')).toEqual({ label: 'Sudah sampai', tone: 'success' });
    expect(statusMeta('aneh')).toEqual({ label: 'Belum berangkat', tone: 'muted' });
  });

  test('roleLabel mengutamakan Kamu, lalu Host, lalu Manual', () => {
    expect(roleLabel({ isMe: true, isHost: true })).toBe('Kamu');
    expect(roleLabel({ isHost: true })).toBe('Host');
    expect(roleLabel({ isGuest: true })).toBe('Manual');
    expect(roleLabel({})).toBe('');
  });

  test('originLine: disembunyikan, ada label, atau kosong', () => {
    expect(originLine({ originHidden: true, originLabel: null })).toBe('Lokasi asal disembunyikan');
    expect(originLine({ originHidden: false, originLabel: 'Dago' })).toBe('Dago');
    expect(originLine({ originHidden: false, originLabel: null })).toBe('');
  });

  test('shortDate', () => {
    expect(shortDate('2026-12-25')).toBe('25 Des');
    expect(shortDate('salah')).toBe('-');
  });
});

describe('groupSummary', () => {
  const rec = (departAt) => ({ departAt, totalMinutes: 30 });
  const meetup = {
    members: [
      { displayName: 'Budi', status: 'arrived', recommendation: rec('2026-12-25T18:05:00+07:00') },
      { displayName: 'Sari', status: 'departed', recommendation: rec('2026-12-25T18:35:00+07:00') },
      { displayName: 'Andi', status: 'planned', recommendation: null },
    ],
  };

  test('menghitung paling awal, paling akhir, selisih, progres, dan yang belum terhitung', () => {
    const sum = groupSummary(meetup);
    expect(sum.total).toBe(3);
    expect(sum.first.name).toBe('Budi');
    expect(sum.last.name).toBe('Sari');
    expect(sum.spreadMinutes).toBe(30);
    expect(sum.counts).toEqual({ planned: 1, departed: 1, arrived: 1 });
    expect(sum.unresolved).toBe(1);
    expect(sum.allArrived).toBe(false);
  });

  test('allArrived hanya benar bila semua peserta sampai', () => {
    const all = { members: [{ displayName: 'A', status: 'arrived' }, { displayName: 'B', status: 'arrived' }] };
    expect(groupSummary(all).allArrived).toBe(true);
    expect(groupSummary({ members: [] }).allArrived).toBe(false);
  });

  test('aman untuk data kosong', () => {
    expect(groupSummary(null)).toMatchObject({ total: 0, first: null, last: null, spreadMinutes: 0 });
  });

  test('zona waktu berbeda dibandingkan sebagai waktu nyata, bukan string', () => {
    const sum = groupSummary({
      members: [
        { displayName: 'X', status: 'planned', recommendation: rec('2026-12-25T18:00:00+07:00') },
        { displayName: 'Y', status: 'planned', recommendation: rec('2026-12-25T10:30:00Z') },
      ],
    });
    expect(sum.first.name).toBe('Y');
    expect(sum.spreadMinutes).toBe(30);
  });
});

describe('buildShareMessage', () => {
  const meetup = {
    title: 'Kumpul di Braga',
    code: 'K7M4XP',
    date: '2026-12-25',
    arrivalTime: '19:00',
    destination: { label: 'Kopi Toko Djawa' },
    members: [
      { displayName: 'Budi', mode: 'car', hideOrigin: true, originHidden: true, originLabel: null, recommendation: { departAt: '2026-12-25T18:05:00+07:00', totalMinutes: 55 } },
      { displayName: 'Sari', mode: 'walk', hideOrigin: false, originHidden: false, originLabel: 'Ciumbuleuit', recommendation: { departAt: '2026-12-25T18:20:00+07:00', totalMinutes: 40 } },
      { displayName: 'Andi', mode: 'motorcycle', hideOrigin: true, originHidden: false, originLabel: 'Kampus ITB', recommendation: null },
    ],
  };

  test('pesan hanya berisi judul, tujuan, tanggal, jam kumpul, dan kode', () => {
    expect(buildShareMessage(meetup)).toBe(
      [
        'Berangkat Bareng: Kumpul di Braga',
        'Tujuan: Kopi Toko Djawa · 25 Des · Tiba 19:00',
        'Kode gabung di BerangkatPas: K7M4XP',
      ].join('\n')
    );
  });

  test('alamat panjang dipendekkan menjadi nama tempat dan jalan', () => {
    const text = buildShareMessage({
      ...meetup,
      destination: { label: 'Jabarano Coffee, Jalan Braga, Braga, Sumur Bandung, Kota Bandung, Jawa Barat, 40111, Indonesia' },
    });
    expect(text).toContain('Tujuan: Jabarano Coffee, Jalan Braga · 25 Des');
    expect(text).not.toContain('Sumur Bandung');
  });

  test('jadwal berangkat, durasi, dan label asal anggota tidak pernah ikut terkirim', () => {
    const text = buildShareMessage(meetup);
    expect(text).not.toContain('Jadwal berangkat');
    expect(text).not.toContain('mnt');
    expect(text).not.toContain('Ciumbuleuit');
    expect(text).not.toContain('Kampus ITB');
    expect(text).not.toContain('Budi');
  });

  test('tanpa label tujuan memakai teks cadangan', () => {
    expect(buildShareMessage({ ...meetup, destination: {} })).toContain('Tujuan: Titik temu');
  });
});
