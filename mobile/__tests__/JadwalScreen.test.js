jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('../src/components/Icon', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }) => children }));
jest.mock('@react-navigation/native', () => {
  const React = require('react');
  return { useFocusEffect: (cb) => React.useEffect(cb, [cb]) };
});
jest.mock('../src/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', email: 'a@b.co' } }) }));
jest.mock('../src/services/notificationSync', () => ({
  syncReminders: jest.fn(async () => ({ granted: true, dropped: 0, scheduled: 1 })),
  scheduleArrivalPrompt: jest.fn(async () => 'notif-1'),
  cancelNotification: jest.fn(async () => {}),
}));
jest.mock('../src/services/cache', () => ({ saveCache: jest.fn(), loadCache: jest.fn(async () => null), clearCache: jest.fn() }));
jest.mock('../src/services/ApiService', () => ({
  api: {
    listSchedules: jest.fn(),
    getManifest: jest.fn(),
    listMeetups: jest.fn(),
    updateMeetupMember: jest.fn(),
    getRecommendation: jest.fn(),
    sendFeedback: jest.fn(),
  },
  friendlyMessage: (e) => e.message,
}));

import renderer, { act } from 'react-test-renderer';
import JadwalScreen from '../src/screens/JadwalScreen';
import { api } from '../src/services/ApiService';
import { loadCache } from '../src/services/cache';

const schedule = {
  id: 's1',
  active: true,
  title: 'Kuliah pagi',
  mode: 'motorcycle',
  arrivalTime: '08:00',
  weekdays: [1, 2, 3, 4, 5],
  origin: { label: 'Rumah', lat: -6.9, lng: 107.6 },
  destination: { label: 'Kampus ITB', lat: -6.89, lng: 107.61 },
};

function collect(node, out = []) {
  if (node == null) return out;
  if (typeof node === 'string') out.push(node);
  else if (Array.isArray(node)) node.forEach((n) => collect(n, out));
  else collect(node.children, out);
  return out;
}

async function render() {
  let t;
  await act(async () => {
    t = renderer.create(<JadwalScreen navigation={{ navigate: jest.fn() }} />);
  });
  const text = collect(t.toJSON()).join(' ');
  act(() => t.unmount());
  return text;
}

beforeEach(() => {
  jest.clearAllMocks();
  api.listMeetups.mockResolvedValue([]);
  api.updateMeetupMember.mockResolvedValue({});
  require('@react-native-async-storage/async-storage').clear();
});

describe('JadwalScreen', () => {
  test('kosong: menampilkan ajakan menambah jadwal', async () => {
    api.listSchedules.mockResolvedValue([]);
    const out = await render();
    expect(out).toContain('Belum ada jadwal');
    expect(out).toContain('Tambah jadwal');
  });

  test('ada data: hero memuat jam berangkat berikutnya', async () => {
    api.listSchedules.mockResolvedValue([schedule]);
    api.getManifest.mockResolvedValue({
      items: [{ scheduleId: 's1', occurrenceDate: '2099-01-05', recommendation: { departAt: '2099-01-05T07:32:00+07:00' } }],
      errors: [],
    });
    const out = await render();
    expect(out).toContain('Berikutnya');
    expect(out).toContain('07:32');
    expect(out).toContain('Kuliah pagi');
  });

  test('server mati tanpa cache: tampil state galat dengan Coba lagi', async () => {
    api.listSchedules.mockRejectedValue(new Error('Server tidak dapat dihubungi'));
    const out = await render();
    expect(out).toContain('Tidak terhubung');
    expect(out).toContain('Coba lagi');
  });

  test('server mati dengan cache: data lama tetap tampil beserta banner', async () => {
    api.listSchedules.mockRejectedValue(new Error('Server tidak dapat dihubungi'));
    loadCache.mockResolvedValueOnce({
      schedules: [schedule],
      manifest: { items: [{ scheduleId: 's1', occurrenceDate: '2099-01-05', recommendation: { departAt: '2099-01-05T07:32:00+07:00' } }], errors: [] },
      savedAt: '2026-11-23T02:12:00.000Z',
    });
    const out = await render();
    expect(out).toContain('Tidak terhubung ke server');
    expect(out).toContain('Menampilkan data terakhir, pukul 09:12');
    expect(out).toContain('07:32');
  });
});

const meetup = { id: 'm1', code: 'K7M4XP', title: 'Kumpul di Braga', date: '2026-12-25', arrivalTime: '19:00', isHost: true, myMemberId: 'mem1', myScheduleId: 's2', memberCount: 3, maxMembers: 10 };
const linked = { ...schedule, id: 's2', title: 'Kumpul di Braga', weekdays: undefined, date: '2099-01-06', arrivalTime: '19:00' };

function textOf(inst) {
  return (inst.children || []).map((c) => (typeof c === 'string' ? c : textOf(c))).join('');
}

async function mount(navigation = { navigate: jest.fn() }) {
  let t;
  await act(async () => {
    t = renderer.create(<JadwalScreen navigation={navigation} />);
  });
  await act(async () => {});
  return { t, navigation };
}

const outOf = (t) => collect(t.toJSON()).join('');
const pressText = async (t, label) => {
  const hit = t.root
    .findAll((n) => n.props && typeof n.props.onPress === 'function' && textOf(n).includes(label))
    .sort((a, b) => textOf(a).length - textOf(b).length)[0];
  if (!hit) throw new Error(`Tidak ditemukan: ${label}`);
  await act(async () => hit.props.onPress());
};

function manifestFor(list) {
  return {
    items: list.map((sc, i) => ({ scheduleId: sc.id, occurrenceDate: '2099-01-05', recommendation: { departAt: `2099-01-05T0${7 + i}:30:00+07:00` } })),
    errors: [],
  };
}

describe('JadwalScreen berangkat bareng', () => {
  test('strip Berangkat bareng tampil di bawah hero dengan tombol Buat acara dan Gabung', async () => {
    api.listSchedules.mockResolvedValue([schedule]);
    api.getManifest.mockResolvedValue(manifestFor([schedule]));
    const { t } = await mount();
    const out = outOf(t);
    expect(out).toContain('Berangkat bareng');
    expect(out).toContain('Buat acara');
    expect(out).toContain('Gabung');
    expect(out).toContain('Satu titik temu, tiap orang dapat jam berangkat sendiri.');
    act(() => t.unmount());
  });

  test('tanpa jadwal sama sekali, pengguna tetap bisa membuat atau bergabung', async () => {
    api.listSchedules.mockResolvedValue([]);
    const { t } = await mount();
    const out = outOf(t);
    expect(out).toContain('Belum ada jadwal');
    expect(out).toContain('Buat acara');
    expect(out).toContain('Gabung');
    act(() => t.unmount());
  });

  test('acara aktif tampil dengan tanggal, jam, jumlah orang, dan kode', async () => {
    api.listSchedules.mockResolvedValue([schedule]);
    api.getManifest.mockResolvedValue(manifestFor([schedule]));
    api.listMeetups.mockResolvedValue([meetup]);
    const { t } = await mount();
    const out = outOf(t);
    expect(out).toContain('Kumpul di Braga');
    expect(out).toContain('25 Des · tiba 19:00 · 3 orang · host');
    expect(out).toContain('K7M 4XP');
    act(() => t.unmount());
  });

  test('daftar acara gagal dimuat: layar Jadwal tetap normal', async () => {
    api.listSchedules.mockResolvedValue([schedule]);
    api.getManifest.mockResolvedValue(manifestFor([schedule]));
    api.listMeetups.mockRejectedValue(new Error('down'));
    const { t } = await mount();
    const out = outOf(t);
    expect(out).toContain('07:30');
    expect(out).toContain('Buat acara');
    act(() => t.unmount());
  });

  test('ada acara aktif: strip jadi daftar tanpa tombol Buat acara dan Gabung', async () => {
    api.listSchedules.mockResolvedValue([schedule]);
    api.getManifest.mockResolvedValue(manifestFor([schedule]));
    api.listMeetups.mockResolvedValue([meetup]);
    const { t, navigation } = await mount();
    const out = outOf(t);
    expect(out).toContain('Acara bareng');
    expect(out).toContain('Ketuk untuk buka papan grup.');
    expect(out).not.toContain('Satu titik temu, tiap orang dapat jam berangkat sendiri.');
    const buttons = t.root.findAll((n) => n.props && n.props.accessibilityRole === 'button' && typeof n.props.onPress === 'function').map((n) => textOf(n));
    expect(buttons.some((x) => x === 'Buat acara')).toBe(false);
    expect(buttons.some((x) => x === 'Gabung')).toBe(false);
    await pressText(t, 'Kumpul di Braga');
    expect(navigation.navigate).toHaveBeenCalledWith('BarengDetail', { meetupId: 'm1', title: 'Kumpul di Braga' });
    act(() => t.unmount());
  });

  test('belum ada acara: strip lengkap, Buat acara dan Gabung tetap ada', async () => {
    api.listSchedules.mockResolvedValue([schedule]);
    api.getManifest.mockResolvedValue(manifestFor([schedule]));
    api.listMeetups.mockResolvedValue([]);
    const { t, navigation } = await mount();
    expect(outOf(t)).toContain('Satu titik temu, tiap orang dapat jam berangkat sendiri.');
    await pressText(t, 'Buat acara');
    expect(navigation.navigate).toHaveBeenCalledWith('FormBareng', {});
    expect(outOf(t)).not.toContain('Masukkan kode 6 karakter');
    await pressText(t, 'Gabung');
    expect(outOf(t)).toContain('Masukkan kode 6 karakter');
    act(() => t.unmount());
  });

  test('tombol + tidak lagi ada di header Jadwal', async () => {
    api.listSchedules.mockResolvedValue([schedule]);
    api.getManifest.mockResolvedValue(manifestFor([schedule]));
    api.listMeetups.mockResolvedValue([]);
    const { t } = await mount();
    expect(t.root.findAll((n) => n.props && n.props.accessibilityLabel === 'Tambah jadwal').length).toBe(0);
    act(() => t.unmount());
  });

  test('jadwal tertaut diberi lencana Bareng dan membawa meetup ke Detail', async () => {
    api.listSchedules.mockResolvedValue([schedule, linked]);
    api.getManifest.mockResolvedValue(manifestFor([schedule, linked]));
    api.listMeetups.mockResolvedValue([meetup]);
    const { t, navigation } = await mount();
    expect(outOf(t)).toContain('Bareng');
    const row = t.root.findAll((n) => n.props && n.props.accessibilityRole === 'button' && typeof n.props.onPress === 'function' && textOf(n).includes('Bareng') && textOf(n).includes('08:30'))[0];
    await act(async () => row.props.onPress());
    expect(navigation.navigate).toHaveBeenCalledWith('Detail', expect.objectContaining({ scheduleId: 's2', meetup: expect.objectContaining({ id: 'm1', code: 'K7M4XP' }) }));
    act(() => t.unmount());
  });

  test('jadwal biasa tidak membawa meetup', async () => {
    api.listSchedules.mockResolvedValue([schedule, linked]);
    api.getManifest.mockResolvedValue(manifestFor([linked, schedule]));
    api.listMeetups.mockResolvedValue([meetup]);
    const { t, navigation } = await mount();
    const row = t.root.findAll((n) => n.props && n.props.accessibilityRole === 'button' && typeof n.props.onPress === 'function' && textOf(n).includes('Kuliah pagi') && textOf(n).includes('08:30'))[0];
    await act(async () => row.props.onPress());
    expect(navigation.navigate).toHaveBeenCalledWith('Detail', expect.objectContaining({ scheduleId: 's1', meetup: null }));
    act(() => t.unmount());
  });
});

describe('JadwalScreen sinkron status berangkat bareng', () => {
  const { jakartaParts, toIsoWithOffset } = require('../src/utils/time');
  const todayItem = (sc) => ({
    items: [{ scheduleId: sc.id, occurrenceDate: jakartaParts().date, recommendation: { departAt: toIsoWithOffset(new Date()) } }],
    errors: [],
  });
  const everyDay = { ...schedule, id: 's2', title: 'Kumpul di Braga', weekdays: [0, 1, 2, 3, 4, 5, 6], arrivalTime: '23:59' };

  test('Mulai berangkat lalu Sudah sampai pada jadwal tertaut memperbarui status peserta', async () => {
    api.listSchedules.mockResolvedValue([everyDay]);
    api.getManifest.mockResolvedValue(todayItem(everyDay));
    api.listMeetups.mockResolvedValue([meetup]);
    api.getRecommendation.mockResolvedValue({ id: 'r1', totalMinutes: 30 });
    api.sendFeedback.mockResolvedValue({ deltaMinutes: 0, bufferBefore: 5, bufferAfter: 5 });
    const { t, navigation } = await mount();
    await pressText(t, 'Mulai berangkat');
    expect(api.updateMeetupMember).toHaveBeenCalledWith('m1', 'mem1', { status: 'departed' });
    await pressText(t, 'Sudah sampai');
    expect(api.sendFeedback).toHaveBeenCalled();
    expect(api.updateMeetupMember).toHaveBeenCalledWith('m1', 'mem1', { status: 'arrived' });
    expect(navigation.navigate).toHaveBeenCalledWith('Tiba', expect.any(Object));
    act(() => t.unmount());
  });

  test('gagal memperbarui status peserta tidak mengganggu perjalanan', async () => {
    api.listSchedules.mockResolvedValue([everyDay]);
    api.getManifest.mockResolvedValue(todayItem(everyDay));
    api.listMeetups.mockResolvedValue([meetup]);
    api.updateMeetupMember.mockRejectedValue(new Error('down'));
    const { t } = await mount();
    await pressText(t, 'Mulai berangkat');
    expect(outOf(t)).toContain('Sudah sampai');
    act(() => t.unmount());
  });

  test('jadwal biasa tidak memanggil updateMeetupMember', async () => {
    const plain = { ...everyDay, id: 's9' };
    api.listSchedules.mockResolvedValue([plain]);
    api.getManifest.mockResolvedValue(todayItem(plain));
    api.listMeetups.mockResolvedValue([meetup]);
    api.getRecommendation.mockResolvedValue({ id: 'r1', totalMinutes: 30 });
    api.sendFeedback.mockResolvedValue({ deltaMinutes: 0, bufferBefore: 5, bufferAfter: 5 });
    const { t } = await mount();
    await pressText(t, 'Mulai berangkat');
    await pressText(t, 'Sudah sampai');
    expect(api.updateMeetupMember).not.toHaveBeenCalled();
    act(() => t.unmount());
  });
});
