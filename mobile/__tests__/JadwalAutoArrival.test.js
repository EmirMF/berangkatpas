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
jest.mock('expo-location', () => ({
  getForegroundPermissionsAsync: jest.fn(),
  watchPositionAsync: jest.fn(),
  Accuracy: { Balanced: 3 },
}));
jest.mock('../src/services/ApiService', () => ({
  api: {
    listSchedules: jest.fn(),
    getManifest: jest.fn(),
    getHistory: jest.fn(),
    listMeetups: jest.fn(),
    updateMeetupMember: jest.fn(),
    getRecommendation: jest.fn(),
    sendFeedback: jest.fn(),
  },
  friendlyMessage: (e) => e.message,
}));

import renderer, { act } from 'react-test-renderer';
import * as Location from 'expo-location';
import JadwalScreen from '../src/screens/JadwalScreen';
import { api } from '../src/services/ApiService';
import { jakartaParts, toIsoWithOffset } from '../src/utils/time';

const meetup = { id: 'm1', code: 'K7M4XP', title: 'Kumpul di Braga', date: '2026-12-25', arrivalTime: '19:00', isHost: true, myMemberId: 'mem1', myScheduleId: 's2', memberCount: 3, maxMembers: 10 };
const sched = {
  id: 's2',
  active: true,
  title: 'Kumpul di Braga',
  mode: 'motorcycle',
  arrivalTime: '23:59',
  weekdays: [0, 1, 2, 3, 4, 5, 6],
  origin: { label: 'Rumah', lat: -6.95, lng: 107.6 },
  destination: { label: 'Kopi Toko Djawa', lat: -6.9, lng: 107.6 },
};
const near = { coords: { latitude: -6.9, longitude: 107.6, accuracy: 10 } };
const far = { coords: { latitude: -6.88, longitude: 107.6, accuracy: 10 } };

const textOf = (inst) => (inst.children || []).map((c) => (typeof c === 'string' ? c : textOf(c))).join('');
const outOf = (t) => {
  const walk = (n, out = []) => {
    if (n == null) return out;
    if (typeof n === 'string') out.push(n);
    else if (Array.isArray(n)) n.forEach((x) => walk(x, out));
    else walk(n.children, out);
    return out;
  };
  return walk(t.toJSON()).join('');
};
const pressText = async (t, label) => {
  const hit = t.root
    .findAll((n) => n.props && typeof n.props.onPress === 'function' && textOf(n).includes(label))
    .sort((a, b) => textOf(a).length - textOf(b).length)[0];
  if (!hit) throw new Error(`Tidak ditemukan: ${label}`);
  await act(async () => hit.props.onPress());
};

let push;
let removeWatch;

async function startTrip() {
  let t;
  const navigation = { navigate: jest.fn() };
  await act(async () => {
    t = renderer.create(<JadwalScreen navigation={navigation} />);
  });
  await act(async () => {});
  await pressText(t, 'Mulai berangkat');
  await act(async () => {});
  return { t, navigation };
}

beforeEach(() => {
  jest.clearAllMocks();
  require('@react-native-async-storage/async-storage').clear();
  removeWatch = jest.fn();
  push = null;
  Location.getForegroundPermissionsAsync.mockResolvedValue({ granted: true });
  Location.watchPositionAsync.mockImplementation(async (opts, cb) => {
    push = cb;
    return { remove: removeWatch };
  });
  api.listSchedules.mockResolvedValue([sched]);
  api.getManifest.mockResolvedValue({
    items: [{ scheduleId: 's2', occurrenceDate: jakartaParts().date, recommendation: { departAt: toIsoWithOffset(new Date()) } }],
    errors: [],
  });
  api.getHistory.mockResolvedValue([]);
  api.listMeetups.mockResolvedValue([meetup]);
  api.updateMeetupMember.mockResolvedValue({});
  api.getRecommendation.mockResolvedValue({ id: 'r1', totalMinutes: 30 });
  api.sendFeedback.mockResolvedValue({ deltaMinutes: 0, bufferBefore: 5, bufferAfter: 5 });
});

const fake = () => jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate', 'Date'] });
afterEach(() => jest.useRealTimers());

describe('JadwalScreen deteksi sampai otomatis', () => {
  test('tidak memantau lokasi sebelum perjalanan dimulai', async () => {
    let t;
    await act(async () => {
      t = renderer.create(<JadwalScreen navigation={{ navigate: jest.fn() }} />);
    });
    await act(async () => {});
    expect(Location.watchPositionAsync).not.toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('setelah Mulai berangkat, memantau lokasi menuju tujuan jadwal', async () => {
    const { t } = await startTrip();
    expect(Location.watchPositionAsync).toHaveBeenCalledTimes(1);
    act(() => t.unmount());
  });

  test('30 detik di sekitar tujuan memunculkan toast, lalu otomatis menandai sampai setelah hitung mundur', async () => {
    const { t, navigation } = await startTrip();
    fake();
    await act(async () => push(near));
    act(() => jest.advanceTimersByTime(29000));
    expect(outOf(t)).not.toContain('Terdeteksi sudah sampai');
    act(() => jest.advanceTimersByTime(1000));
    expect(outOf(t)).toContain('Terdeteksi sudah sampai');
    expect(outOf(t)).toContain('Kamu dekat Kopi Toko Djawa');
    expect(outOf(t)).toContain('ditandai dalam 8 dtk');
    expect(api.sendFeedback).not.toHaveBeenCalled();
    for (let i = 0; i < 8; i++) await act(async () => jest.advanceTimersByTime(1000));
    await act(async () => {});
    expect(api.sendFeedback).toHaveBeenCalledTimes(1);
    expect(api.updateMeetupMember).toHaveBeenCalledWith('m1', 'mem1', { status: 'arrived' });
    expect(navigation.navigate).toHaveBeenCalledWith('Tiba', expect.any(Object));
    expect(outOf(t)).not.toContain('Terdeteksi sudah sampai');
    act(() => t.unmount());
  });

  test('waktu sampai yang dikirim adalah saat pertama berada di sekitar tujuan, bukan saat hitung mundur selesai', async () => {
    const { t } = await startTrip();
    jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'], now: new Date() });
    const first = Date.now();
    await act(async () => push(near));
    act(() => jest.advanceTimersByTime(30000));
    for (let i = 0; i < 8; i++) await act(async () => jest.advanceTimersByTime(1000));
    await act(async () => {});
    const sent = new Date(api.sendFeedback.mock.calls[0][1]).getTime();
    expect(sent).toBeGreaterThanOrEqual(first - 1000);
    expect(sent).toBeLessThan(first + 5000);
    expect(Date.now() - first).toBeGreaterThanOrEqual(38000);
    act(() => t.unmount());
  });

  test('Batalkan menutup toast, tidak menandai sampai, dan tidak mendeteksi ulang untuk perjalanan ini', async () => {
    const { t } = await startTrip();
    fake();
    await act(async () => push(near));
    act(() => jest.advanceTimersByTime(30000));
    await pressText(t, 'Batalkan');
    expect(outOf(t)).not.toContain('Terdeteksi sudah sampai');
    for (let i = 0; i < 20; i++) await act(async () => jest.advanceTimersByTime(1000));
    expect(api.sendFeedback).not.toHaveBeenCalled();
    expect(Location.watchPositionAsync).toHaveBeenCalledTimes(1);
    expect(outOf(t)).toContain('Sudah sampai');
    act(() => t.unmount());
  });

  test('menekan Sudah sampai manual saat toast tampil membatalkan hitung mundur dan hanya mengirim sekali', async () => {
    const { t } = await startTrip();
    fake();
    await act(async () => push(near));
    act(() => jest.advanceTimersByTime(30000));
    await pressText(t, 'Sudah sampai');
    await act(async () => {});
    for (let i = 0; i < 12; i++) await act(async () => jest.advanceTimersByTime(1000));
    expect(api.sendFeedback).toHaveBeenCalledTimes(1);
    expect(outOf(t)).not.toContain('Terdeteksi sudah sampai');
    act(() => t.unmount());
  });

  test('menjauh sebelum 30 detik tidak memunculkan toast', async () => {
    const { t } = await startTrip();
    fake();
    await act(async () => push(near));
    act(() => jest.advanceTimersByTime(20000));
    await act(async () => push(far));
    act(() => jest.advanceTimersByTime(60000));
    expect(outOf(t)).not.toContain('Terdeteksi sudah sampai');
    expect(api.sendFeedback).not.toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('tanpa izin lokasi perjalanan tetap berjalan manual, tanpa pemantauan', async () => {
    Location.getForegroundPermissionsAsync.mockResolvedValue({ granted: false });
    const { t } = await startTrip();
    expect(Location.watchPositionAsync).not.toHaveBeenCalled();
    expect(outOf(t)).toContain('Sudah sampai');
    act(() => t.unmount());
  });

  test('gagal mengirim sampai otomatis menampilkan galat dan tombol manual tetap bisa dipakai', async () => {
    api.sendFeedback.mockRejectedValueOnce(new Error('Server sibuk'));
    const { t } = await startTrip();
    fake();
    await act(async () => push(near));
    act(() => jest.advanceTimersByTime(30000));
    for (let i = 0; i < 8; i++) await act(async () => jest.advanceTimersByTime(1000));
    await act(async () => {});
    expect(outOf(t)).toContain('Server sibuk');
    await pressText(t, 'Sudah sampai');
    await act(async () => {});
    expect(api.sendFeedback).toHaveBeenCalledTimes(2);
    act(() => t.unmount());
  });
});
