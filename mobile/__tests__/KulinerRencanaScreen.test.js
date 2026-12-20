jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('../src/components/Icon', () => () => null);
jest.mock('../src/components/MapPickerModal', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }) => children }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: ({ children }) => children }));
jest.mock('react-native-svg', () => {
  const Stub = ({ children }) => children || null;
  return { __esModule: true, default: Stub, Circle: Stub, Path: Stub };
});
jest.mock('../src/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', email: 'a@b.c' } }) }));
jest.mock('../src/services/profileStore', () => ({ getProfile: jest.fn(async () => ({ defaultMode: 'walk', defaultPrepMinutes: 10 })) }));
jest.mock('../src/services/notificationSync', () => ({ syncReminders: jest.fn(async () => {}) }));
jest.mock('expo-location', () => ({ requestForegroundPermissionsAsync: jest.fn(), getCurrentPositionAsync: jest.fn(), Accuracy: { Balanced: 3 } }));
jest.mock('../src/services/ApiService', () => ({
  api: { planCulinaryTrip: jest.fn(), createSchedule: jest.fn(), searchPlaces: jest.fn() },
  friendlyMessage: (e) => e.message,
}));

import { Alert } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import KulinerRencanaScreen from '../src/screens/KulinerRencanaScreen';
import { api } from '../src/services/ApiService';

const place = { id: 'p1', nama: 'Warung Bu Imas', jenis: 'Tradisional', kota: 'Bandung', lat: -6.89, lng: 107.61, jamBuka: '00:00', jamTutup: '23:59' };
const origin = { lat: -6.9, lng: 107.6, label: 'Lokasi saya' };
const plan = {
  openStatus: { status: 'open', message: 'Buka saat kamu tiba' },
  departure: { departAt: '2026-12-10T04:30:00.000Z', totalMinutes: 40 },
  walkability: { score: 78, label: 'Layak', verifiedReportCount: 3, hasReports: true },
  insights: { dominantIssues: [] },
  advisories: [],
  schedulePrefill: { title: 'Warung Bu Imas', destination: { label: 'Warung Bu Imas', lat: -6.89, lng: 107.61 }, arrivalTime: '12:00', date: '2026-12-10', mode: 'walk', repeat: 'once' },
};

function texts(node, out = []) {
  if (node == null) return out;
  if (typeof node === 'string') out.push(node);
  else if (Array.isArray(node)) node.forEach((n) => texts(n, out));
  else texts(node.children, out);
  return out;
}

const wait = (ms = 400) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

async function mount(params = {}, navigation = { navigate: jest.fn(), goBack: jest.fn() }) {
  let t;
  await act(async () => {
    t = renderer.create(<KulinerRencanaScreen navigation={navigation} route={{ params: { place, origin, date: '2026-12-10', arrival: '12:00', mode: 'walk', ...params } }} />);
  });
  await wait();
  return t;
}

beforeAll(() => {
  jest.useFakeTimers({ now: new Date('2026-12-09T05:00:00Z'), doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask', 'performance'] });
});
afterAll(() => jest.useRealTimers());
beforeEach(() => jest.clearAllMocks());

describe('KulinerRencanaScreen', () => {
  test('menghitung otomatis dari parameter, menampilkan hasil dan StepSafe, lalu menjadwalkan dengan prefill server', async () => {
    api.planCulinaryTrip.mockResolvedValue(plan);
    const navigation = { navigate: jest.fn(), goBack: jest.fn() };
    const t = await mount({}, navigation);
    expect(api.planCulinaryTrip).toHaveBeenCalledWith(expect.objectContaining({ placeId: 'p1', mode: 'walk', arrivalTime: '12:00', date: '2026-12-10', origin }));
    const out = texts(t.toJSON()).join(' ');
    expect(out).toContain('Kelayakan trotoar');
    expect(out).toContain('Buka saat kamu tiba');
    expect(out).toContain('Warung Bu Imas');
    expect(out).toContain('Tradisional');
    api.createSchedule.mockResolvedValue({ id: 's1' });
    await act(async () => t.root.findAllByProps({ title: 'Jadwalkan perjalanan' })[0].props.onPress());
    expect(api.createSchedule).toHaveBeenCalledWith({
      title: 'Warung Bu Imas',
      origin: { lat: -6.9, lng: 107.6, label: 'Lokasi saya' },
      destination: { lat: -6.89, lng: 107.61, label: 'Warung Bu Imas' },
      arrivalTime: '12:00',
      mode: 'walk',
      preparationMinutes: 10,
      date: '2026-12-10',
    });
    expect(navigation.navigate).toHaveBeenCalledWith('Tabs', { screen: 'Jadwal' });
    act(() => t.unmount());
  });

  test('ganti moda menghitung ulang dan kartu StepSafe berubah jadi kondisi tujuan', async () => {
    api.planCulinaryTrip.mockResolvedValue({ ...plan, walkability: { ...plan.walkability, environment: { temperatureC: 28, rainChance: 20, aqi: 40 } } });
    const t = await mount();
    await act(async () => t.root.findByProps({ accessibilityLabel: 'Motor' }).props.onPress());
    await wait();
    expect(api.planCulinaryTrip).toHaveBeenLastCalledWith(expect.objectContaining({ mode: 'motorcycle' }));
    expect(texts(t.toJSON()).join(' ')).not.toContain('Kelayakan trotoar');
    act(() => t.unmount());
  });

  test('StepSafe mati: jam berangkat tetap tampil dan kartu diganti pesan', async () => {
    api.planCulinaryTrip.mockResolvedValue({ ...plan, walkability: null });
    const t = await mount();
    const out = texts(t.toJSON()).join(' ');
    expect(out).toContain('Data kelayakan trotoar (StepSafe) sedang tidak tersedia');
    expect(out).toContain('Perjalanan');
    act(() => t.unmount());
  });

  test('layanan integrasi mati: banner tampil dan jadwal manual memakai prefill lokal', async () => {
    api.planCulinaryTrip.mockRejectedValue(new Error('Server terlalu lama merespons.'));
    const navigation = { navigate: jest.fn(), goBack: jest.fn() };
    const t = await mount({}, navigation);
    expect(texts(t.toJSON()).join(' ')).toContain('Perencana jam belum bisa dipakai');
    api.createSchedule.mockResolvedValue({ id: 's2' });
    await act(async () => t.root.findAllByProps({ title: 'Jadwalkan perjalanan' })[0].props.onPress());
    expect(api.createSchedule).toHaveBeenCalledWith(expect.objectContaining({ destination: { label: 'Warung Bu Imas', lat: -6.89, lng: 107.61 }, date: '2026-12-10' }));
    act(() => t.unmount());
  });

  test('tanggal bisa diganti bebas lewat kalender dan menghitung ulang', async () => {
    api.planCulinaryTrip.mockResolvedValue(plan);
    const t = await mount();
    await act(async () => t.root.findByProps({ accessibilityLabel: 'Tanggal berangkat' }).props.onPress());
    await act(async () => t.root.findByProps({ accessibilityLabel: 'Tanggal 2026-12-24' }).props.onPress());
    await wait();
    expect(api.planCulinaryTrip).toHaveBeenLastCalledWith(expect.objectContaining({ date: '2026-12-24' }));
    act(() => t.unmount());
  });

  test('tanpa parameter hari/jam/moda: default Besok karena 12:00 hari ini sudah lewat, moda jalan', async () => {
    api.planCulinaryTrip.mockResolvedValue(plan);
    const t = await mount({ date: undefined, arrival: undefined, mode: undefined });
    expect(api.planCulinaryTrip).toHaveBeenCalledWith(expect.objectContaining({ date: '2026-12-10', arrivalTime: '12:00', mode: 'walk' }));
    act(() => t.unmount());
  });

  test('gagal menyimpan: pesan error tampil dan tidak pindah layar', async () => {
    api.planCulinaryTrip.mockResolvedValue(plan);
    api.createSchedule.mockRejectedValue(new Error('Jadwal bentrok.'));
    const navigation = { navigate: jest.fn(), goBack: jest.fn() };
    const t = await mount({}, navigation);
    await act(async () => t.root.findAllByProps({ title: 'Jadwalkan perjalanan' })[0].props.onPress());
    expect(texts(t.toJSON()).join(' ')).toContain('Jadwal bentrok.');
    expect(navigation.navigate).not.toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('tanpa lokasi awal: tidak menghitung dan tombol jadwalkan nonaktif', async () => {
    const t = await mount({ origin: null });
    expect(api.planCulinaryTrip).not.toHaveBeenCalled();
    expect(t.root.findAllByProps({ title: 'Jadwalkan perjalanan' })[0].props.disabled).toBe(true);
    expect(texts(t.toJSON()).join(' ')).toContain('Pilih lokasi awal dulu');
    act(() => t.unmount());
  });

  describe('tempat tutup saat tiba', () => {
    const closedPlan = { ...plan, openStatus: { status: 'closed', message: 'Tempat diperkirakan tutup saat tiba pukul 22:00.' } };
    const cafe = { ...place, jamBuka: '06:30', jamTutup: '15:00' };

    test('menawarkan jam buka dan memakainya mengubah tanggal/jam lalu menghitung ulang', async () => {
      api.planCulinaryTrip.mockResolvedValue(closedPlan);
      const t = await mount({ place: cafe, date: '2026-12-10', arrival: '22:00' });
      const btn = t.root.findAllByProps({ title: 'Pakai jam buka (06:30, besok)' })[0];
      expect(btn).toBeTruthy();
      await act(async () => btn.props.onPress());
      await wait();
      expect(api.planCulinaryTrip).toHaveBeenLastCalledWith(expect.objectContaining({ date: '2026-12-11', arrivalTime: '06:30' }));
      act(() => t.unmount());
    });

    test('menjadwalkan saat tutup meminta konfirmasi; batal tidak menyimpan, lanjut menyimpan', async () => {
      api.planCulinaryTrip.mockResolvedValue(closedPlan);
      api.createSchedule.mockResolvedValue({ id: 's3' });
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const navigation = { navigate: jest.fn(), goBack: jest.fn() };
      const t = await mount({ place: cafe, date: '2026-12-10', arrival: '22:00' }, navigation);
      await act(async () => t.root.findAllByProps({ title: 'Jadwalkan perjalanan' })[0].props.onPress());
      expect(alert).toHaveBeenCalledTimes(1);
      expect(alert.mock.calls[0][0]).toBe('Tempat diperkirakan tutup');
      expect(api.createSchedule).not.toHaveBeenCalled();
      const buttons = alert.mock.calls[0][2];
      await act(async () => buttons.find((b) => b.text === 'Tetap jadwalkan').onPress());
      expect(api.createSchedule).toHaveBeenCalledTimes(1);
      expect(navigation.navigate).toHaveBeenCalledWith('Tabs', { screen: 'Jadwal' });
      alert.mockRestore();
      act(() => t.unmount());
    });

    test('tempat buka: menyimpan langsung tanpa konfirmasi', async () => {
      api.planCulinaryTrip.mockResolvedValue(plan);
      api.createSchedule.mockResolvedValue({ id: 's4' });
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const t = await mount();
      await act(async () => t.root.findAllByProps({ title: 'Jadwalkan perjalanan' })[0].props.onPress());
      expect(alert).not.toHaveBeenCalled();
      expect(api.createSchedule).toHaveBeenCalled();
      alert.mockRestore();
      act(() => t.unmount());
    });
  });

  test('jam tiba hari ini yang sudah lewat tidak memanggil server', async () => {
    const t = await mount({ date: '2026-12-09', arrival: '10:00' });
    expect(api.planCulinaryTrip).not.toHaveBeenCalled();
    expect(texts(t.toJSON()).join(' ')).toContain('sudah lewat');
    act(() => t.unmount());
  });

  test('format jam salah menampilkan petunjuk, tidak memanggil server, dan tombol jadwalkan nonaktif', async () => {
    api.planCulinaryTrip.mockResolvedValue(plan);
    const t = await mount({ arrival: '12:00' });
    api.planCulinaryTrip.mockClear();
    await act(async () => t.root.findAllByProps({ accessibilityLabel: 'Jam tiba' })[0].props.onChangeText('25:99'));
    await wait();
    expect(texts(t.toJSON()).join(' ')).toContain('Format jam H:mm atau HH:mm');
    expect(api.planCulinaryTrip).not.toHaveBeenCalled();
    expect(t.root.findAllByProps({ title: 'Jadwalkan perjalanan' })[0].props.disabled).toBe(true);
  });

  test('Ajak berangkat bareng membawa tempat, jam, moda, dan lokasi awal ke FormBareng', async () => {
    api.planCulinaryTrip.mockResolvedValue(plan);
    const navigation = { navigate: jest.fn(), goBack: jest.fn() };
    const t = await mount({}, navigation);
    const btn = t.root.findAllByProps({ title: 'Ajak berangkat bareng' })[0];
    expect(btn.props.disabled).toBe(false);
    act(() => btn.props.onPress());
    expect(navigation.navigate).toHaveBeenCalledWith('FormBareng', {
      prefill: expect.objectContaining({
        title: 'Makan di Warung Bu Imas',
        date: '2026-12-10',
        arrivalTime: '12:00',
        mode: 'walk',
        origin,
        destination: expect.objectContaining({ lat: -6.89, lng: 107.61 }),
      }),
    });
    expect(api.createSchedule).not.toHaveBeenCalled();
  });

  test('Ajak berangkat bareng nonaktif tanpa lokasi awal', async () => {
    api.planCulinaryTrip.mockResolvedValue(plan);
    const navigation = { navigate: jest.fn(), goBack: jest.fn() };
    const t = await mount({ origin: null }, navigation);
    const btn = t.root.findAllByProps({ title: 'Ajak berangkat bareng' })[0];
    expect(btn.props.disabled).toBe(true);
    act(() => btn.props.onPress());
    expect(navigation.navigate).not.toHaveBeenCalled();
  });
});
