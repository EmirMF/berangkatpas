jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('../src/components/Icon', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }) => children }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: ({ children }) => children }));
jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
}));
jest.mock('../src/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', email: 'a@b.co' } }) }));
jest.mock('../src/services/notificationSync', () => ({ syncReminders: jest.fn(async () => ({ granted: true })) }));
jest.mock('../src/services/ApiService', () => ({
  api: { createMeetup: jest.fn(), updateMeetup: jest.fn(), searchPlaces: jest.fn(), reversePlace: jest.fn() },
  friendlyMessage: (e) => e.message,
}));

import renderer, { act } from 'react-test-renderer';
import FormBarengScreen from '../src/screens/FormBarengScreen';
import { api } from '../src/services/ApiService';
import { syncReminders } from '../src/services/notificationSync';
import { saveProfile } from '../src/services/profileStore';
import { accountKey } from '../src/utils/account';

const dest = { lat: -6.9175, lng: 107.6096, label: 'Kopi Toko Djawa' };
const origin = { lat: -6.8915, lng: 107.6107, label: 'Kampus ITB' };

const filled = { title: 'Kumpul di Braga', destination: dest, origin, date: '2026-12-25', arrivalTime: '19:00', mode: 'car' };

function texts(node, out = []) {
  if (node == null) return out;
  if (typeof node === 'string') out.push(node);
  else if (Array.isArray(node)) node.forEach((n) => texts(n, out));
  else texts(node.children, out);
  return out;
}
const out = (t) => texts(t.toJSON()).join('');
function textOf(inst) {
  return (inst.children || []).map((c) => (typeof c === 'string' ? c : textOf(c))).join('');
}
const byLabel = (t, label) => t.root.findAll((n) => n.props && n.props.accessibilityLabel === label && typeof n.props.onChangeText === 'function')[0];
const button = (t, label) =>
  t.root.findAll((n) => n.props && n.props.accessibilityRole === 'button' && typeof n.props.onPress === 'function' && (n.props.accessibilityLabel === label || textOf(n).includes(label)))[0];
const press = async (t, label) => {
  const b = button(t, label);
  if (!b) throw new Error(`Tombol tidak ditemukan: ${label}`);
  await act(async () => b.props.onPress());
};
const type = async (t, label, value) => {
  await act(async () => byLabel(t, label).props.onChangeText(value));
};

async function mount(params = {}, navigation = { navigate: jest.fn(), goBack: jest.fn(), replace: jest.fn() }) {
  let t;
  await act(async () => {
    t = renderer.create(<FormBarengScreen navigation={navigation} route={{ params }} />);
  });
  await act(async () => {});
  return { t, navigation };
}

beforeAll(() => {
  jest.useFakeTimers({ now: new Date('2026-12-09T05:00:00Z'), doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask', 'performance'] });
});
afterAll(() => jest.useRealTimers());
beforeEach(() => {
  jest.clearAllMocks();
});

describe('FormBarengScreen buat acara', () => {
  test('submit kosong menampilkan semua galat dan tidak memanggil API', async () => {
    const { t } = await mount();
    await press(t, 'Buat acara');
    const text = out(t);
    expect(text).toContain('Nama acara wajib diisi');
    expect(text).toContain('Pilih titik temu');
    expect(text).toContain('Nama panggilan wajib diisi');
    expect(text).toContain('Pilih titik asal');
    expect(api.createMeetup).not.toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('data lengkap: createMeetup, sinkron pengingat, lalu pindah ke papan grup', async () => {
    api.createMeetup.mockResolvedValue({ id: 'm9', title: 'Kumpul di Braga' });
    const { t, navigation } = await mount({ prefill: filled });
    await type(t, 'Nama panggilan', 'Andi');
    await press(t, 'Buat acara');
    expect(api.createMeetup).toHaveBeenCalledWith({
      title: 'Kumpul di Braga',
      destination: dest,
      date: '2026-12-25',
      arrivalTime: '19:00',
      displayName: 'Andi',
      origin,
      mode: 'car',
      hideOrigin: true,
      preparationMinutes: 15,
    });
    expect(syncReminders).toHaveBeenCalled();
    expect(navigation.replace).toHaveBeenCalledWith('BarengDetail', { meetupId: 'm9', title: 'Kumpul di Braga' });
    act(() => t.unmount());
  });

  test('profil terisi otomatis: nama, moda bawaan, dan waktu bersiap', async () => {
    await saveProfile(accountKey({ id: 'u1', email: 'a@b.co' }), { name: 'Ghaisan', defaultMode: 'walk', defaultPrepMinutes: 30 });
    api.createMeetup.mockResolvedValue({ id: 'm9', title: 'T' });
    const { t } = await mount({ prefill: { title: 'T', destination: dest, origin, date: '2026-12-25', arrivalTime: '19:00' } });
    await press(t, 'Buat acara');
    expect(api.createMeetup).toHaveBeenCalledWith(expect.objectContaining({ displayName: 'Ghaisan', mode: 'walk', preparationMinutes: 30 }));
    act(() => t.unmount());
  });

  test('prefill dari kuliner tidak ditimpa moda profil', async () => {
    await saveProfile(accountKey({ id: 'u1', email: 'a@b.co' }), { name: 'Ghaisan', defaultMode: 'car', defaultPrepMinutes: 10 });
    api.createMeetup.mockResolvedValue({ id: 'm9', title: 'T' });
    const { t } = await mount({ prefill: { ...filled, mode: 'walk' } });
    await press(t, 'Buat acara');
    expect(api.createMeetup).toHaveBeenCalledWith(expect.objectContaining({ mode: 'walk', preparationMinutes: 10 }));
    act(() => t.unmount());
  });

  test('jam 00:05 diterima dan jam 24:00 ditolak', async () => {
    await saveProfile(accountKey({ id: 'u1', email: 'a@b.co' }), { name: 'Andi', defaultMode: 'car', defaultPrepMinutes: 15 });
    api.createMeetup.mockResolvedValue({ id: 'm9', title: 'T' });
    const { t } = await mount({ prefill: filled });
    await type(t, 'Jam kumpul (WIB)', '24:00');
    await press(t, 'Buat acara');
    expect(out(t)).toContain('Format jam');
    expect(api.createMeetup).not.toHaveBeenCalled();
    await type(t, 'Jam kumpul (WIB)', '00:05');
    await press(t, 'Buat acara');
    expect(api.createMeetup).toHaveBeenCalledWith(expect.objectContaining({ arrivalTime: '00:05' }));
    act(() => t.unmount());
  });

  test('input jam hanya menerima angka dan titik dua', async () => {
    const { t } = await mount({ prefill: filled });
    await type(t, 'Jam kumpul (WIB)', 'ab1c9:3x0');
    expect(byLabel(t, 'Jam kumpul (WIB)').props.value).toBe('19:30');
    act(() => t.unmount());
  });

  test('jam yang sudah lewat hari ini ditolak', async () => {
    const { t } = await mount({ prefill: { ...filled, date: '2026-12-09', arrivalTime: '11:00' } });
    await type(t, 'Nama panggilan', 'Andi');
    await press(t, 'Buat acara');
    expect(out(t)).toContain('Jam kumpul itu sudah lewat');
    expect(api.createMeetup).not.toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('kalender: memilih tanggal mengubah tanggal acara', async () => {
    const { t } = await mount({ prefill: filled });
    await press(t, 'Tanggal acara');
    await press(t, 'Tanggal 2026-12-30');
    expect(out(t)).toContain('30 Des 2026');
    act(() => t.unmount());
  });

  test('tanggal lampau tidak bisa dipilih di kalender', async () => {
    const { t } = await mount({ prefill: filled });
    await press(t, 'Tanggal acara');
    const day = t.root.findAll((n) => n.props && n.props.accessibilityLabel === 'Tanggal 2026-12-08')[0];
    expect(day.props.disabled).toBe(true);
    act(() => t.unmount());
  });

  test('toggle sembunyikan asal default aktif dan bisa dimatikan', async () => {
    api.createMeetup.mockResolvedValue({ id: 'm9', title: 'T' });
    const { t } = await mount({ prefill: filled });
    const sw = t.root.findAll((n) => n.props && n.props.accessibilityLabel === 'Sembunyikan lokasi asalku' && typeof n.props.onValueChange === 'function')[0];
    expect(sw.props.value).toBe(true);
    await act(async () => sw.props.onValueChange(false));
    await type(t, 'Nama panggilan', 'Andi');
    await press(t, 'Buat acara');
    expect(api.createMeetup).toHaveBeenCalledWith(expect.objectContaining({ hideOrigin: false }));
    act(() => t.unmount());
  });

  test('galat server ditampilkan dan layar tidak berpindah', async () => {
    api.createMeetup.mockRejectedValue(new Error('Data acara belum valid.'));
    const { t, navigation } = await mount({ prefill: filled });
    await type(t, 'Nama panggilan', 'Andi');
    await press(t, 'Buat acara');
    expect(out(t)).toContain('Data acara belum valid.');
    expect(navigation.replace).not.toHaveBeenCalled();
    expect(button(t, 'Buat acara').props.disabled).toBeFalsy();
    act(() => t.unmount());
  });

  test('tanggal bawaan: hari ini bila 19:00 belum lewat, besok bila sudah lewat', async () => {
    const { t } = await mount();
    expect(out(t)).toContain('9 Des 2026');
    act(() => t.unmount());
    jest.setSystemTime(new Date('2026-12-09T13:00:00Z'));
    const second = await mount();
    expect(out(second.t)).toContain('10 Des 2026');
    act(() => second.t.unmount());
    jest.setSystemTime(new Date('2026-12-09T05:00:00Z'));
  });
});

describe('FormBarengScreen ubah acara', () => {
  const meetup = { id: 'm1', title: 'Lama', destination: dest, date: '2026-12-25', arrivalTime: '19:00' };

  test('hanya kolom acara yang tampil, tanpa data keberangkatan', async () => {
    const { t } = await mount({ meetup });
    const text = out(t);
    expect(text).toContain('Ubah acara');
    expect(text).toContain('Kopi Toko Djawa');
    expect(text).not.toContain('Keberangkatanmu');
    expect(byLabel(t, 'Nama panggilan')).toBeUndefined();
    expect(byLabel(t, 'Nama acara').props.value).toBe('Lama');
    act(() => t.unmount());
  });

  test('simpan memanggil updateMeetup dengan empat kolom lalu kembali', async () => {
    api.updateMeetup.mockResolvedValue({});
    const { t, navigation } = await mount({ meetup });
    await type(t, 'Nama acara', 'Baru');
    await type(t, 'Jam kumpul (WIB)', '20:30');
    await press(t, 'Simpan perubahan');
    expect(api.updateMeetup).toHaveBeenCalledWith('m1', { title: 'Baru', destination: dest, date: '2026-12-25', arrivalTime: '20:30' });
    expect(syncReminders).toHaveBeenCalled();
    expect(navigation.goBack).toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('galat 403 dari server ditampilkan', async () => {
    api.updateMeetup.mockRejectedValue(new Error('Hanya pembuat acara atau pemilik data yang dapat melakukan aksi ini.'));
    const { t, navigation } = await mount({ meetup });
    await press(t, 'Simpan perubahan');
    expect(out(t)).toContain('Hanya pembuat acara');
    expect(navigation.goBack).not.toHaveBeenCalled();
    act(() => t.unmount());
  });
});
