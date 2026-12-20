jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('../src/components/Icon', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }) => children }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: ({ children }) => children }));
jest.mock('react-native-svg', () => {
  const Stub = ({ children }) => children || null;
  return { __esModule: true, default: Stub, Circle: Stub, Path: Stub };
});
jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(),
  getLastKnownPositionAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
  Accuracy: { Balanced: 3 },
}));
jest.mock('../src/services/ApiService', () => ({
  api: { getCulinaryPlace: jest.fn(), planCulinaryTrip: jest.fn() },
  friendlyMessage: (e) => e.message,
}));

import * as Location from 'expo-location';
import renderer, { act } from 'react-test-renderer';
import KulinerDetailScreen from '../src/screens/KulinerDetailScreen';
import { api } from '../src/services/ApiService';

const place = { id: 'p1', nama: 'Warung Bu Imas', jenis: 'Tradisional', kota: 'Bandung', alamat: 'Jl. A', lat: -6.89, lng: 107.61, jamBuka: '00:00', jamTutup: '23:59', fasilitasUmum: ['musala'], fasilitasKhusus: ['ramp'], cerita: 'Sejak 1987.' };
const detail = {
  place,
  dishes: [{ id: 'd1', nama: 'Nasi Timbel', harga: 28000 }],
  reviews: [{ id: 'r1', personaLabel: 'Anak', rating: 5, komentar: 'Ada kursi bayi.' }],
};
function texts(node, out = []) {
  if (node == null) return out;
  if (typeof node === 'string') out.push(node);
  else if (Array.isArray(node)) node.forEach((n) => texts(n, out));
  else texts(node.children, out);
  return out;
}

async function mount(navigation = { navigate: jest.fn(), goBack: jest.fn() }) {
  let t;
  await act(async () => {
    t = renderer.create(<KulinerDetailScreen navigation={navigation} route={{ params: { placeId: 'p1', title: 'Warung Bu Imas' } }} />);
  });
  await act(async () => {});
  return t;
}

function textOf(inst) {
  return (inst.children || []).map((c) => (typeof c === 'string' ? c : textOf(c))).join('');
}
const buttonWith = (t, label) =>
  t.root
    .findAll((n) => n.props && n.props.accessibilityRole === 'button' && typeof n.props.onPress === 'function' && textOf(n).includes(label))
    .sort((a, b) => textOf(a).length - textOf(b).length)[0];

const press = async (t, label) => {
  await act(async () => t.root.findByProps({ accessibilityLabel: label }).props.onPress());
};

beforeAll(() => {
  jest.useFakeTimers({ now: new Date('2026-12-09T05:00:00Z'), doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask', 'performance'] });
});
afterAll(() => jest.useRealTimers());

beforeEach(() => {
  jest.clearAllMocks();
  Location.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' });
  Location.getLastKnownPositionAsync.mockResolvedValue({ coords: { latitude: -6.9, longitude: 107.6 } });
  api.getCulinaryPlace.mockResolvedValue(detail);
});

describe('KulinerDetailScreen', () => {
  test('StepSafe tidak tampil sebelum jam berangkat dicek', async () => {
    const t = await mount();
    const out = texts(t.toJSON()).join(' ');
    expect(out).toContain('Warung Bu Imas');
    expect(out).toContain('Mau ke sini? Cek jam berangkatnya');
    expect(out).not.toContain('Kelayakan trotoar');
    expect(api.planCulinaryTrip).not.toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('foto dari CuliNear dipakai di header bila https, dan jatuh ke dekorasi bila gagal dimuat', async () => {
    api.getCulinaryPlace.mockResolvedValue({ ...detail, place: { ...place, gambar: 'https://img.test/a.jpg' } });
    const t = await mount();
    const img = t.root.findAllByType(require('react-native').Image);
    expect(img.length).toBe(1);
    expect(img[0].props.source).toEqual({ uri: 'https://img.test/a.jpg' });
    await act(async () => img[0].props.onError());
    expect(t.root.findAllByType(require('react-native').Image).length).toBe(0);
    act(() => t.unmount());
  });

  test('alamat yang sudah memuat kota tidak ditulis dua kali', async () => {
    api.getCulinaryPlace.mockResolvedValue({ ...detail, place: { ...place, alamat: 'Jl. A, Coblong, Bandung', kota: 'Bandung' } });
    const t = await mount();
    expect(texts(t.toJSON()).join(' ')).not.toContain('Bandung, Bandung');
    act(() => t.unmount());
  });

  test('hidangan dan ulasan dilipat, terbuka saat diketuk', async () => {
    const t = await mount();
    expect(texts(t.toJSON()).join(' ')).not.toContain('Nasi Timbel');
    await press(t, 'Hidangan andalan');
    expect(texts(t.toJSON()).join(' ')).toContain('Nasi Timbel');
    await press(t, 'Ulasan');
    expect(texts(t.toJSON()).join(' ')).toContain('Ada kursi bayi.');
    act(() => t.unmount());
  });

  test('cek jam berangkat membuka layar Rencana membawa tanggal bebas, jam, dan moda', async () => {
    const navigation = { navigate: jest.fn(), goBack: jest.fn() };
    const t = await mount(navigation);
    await press(t, 'Tanggal berangkat');
    await press(t, 'Tanggal 2026-12-25');
    await press(t, 'Motor');
    await act(async () => {
      t.root.findAllByProps({ title: 'Cek jam berangkat' })[0].props.onPress();
    });
    expect(api.planCulinaryTrip).not.toHaveBeenCalled();
    expect(navigation.navigate).toHaveBeenCalledWith('KulinerRencana', expect.objectContaining({ date: '2026-12-25', arrival: '12:00', mode: 'motorcycle', origin: expect.objectContaining({ lat: -6.9, lng: 107.6 }), place: expect.objectContaining({ id: 'p1' }) }));
    act(() => t.unmount());
  });

  test('kalender menonaktifkan tanggal yang sudah lewat', async () => {
    const t = await mount();
    await press(t, 'Tanggal berangkat');
    expect(t.root.findByProps({ accessibilityLabel: 'Tanggal 2026-12-08' }).props.disabled).toBe(true);
    expect(t.root.findByProps({ accessibilityLabel: 'Tanggal 2026-12-09' }).props.disabled).toBe(false);
    expect(t.root.findByProps({ accessibilityLabel: 'Bulan sebelumnya' }).props.disabled).toBe(true);
    act(() => t.unmount());
  });

  test('jam tiba hari ini yang sudah lewat menonaktifkan tombol cek', async () => {
    const t = await mount();
    await press(t, 'Tanggal berangkat');
    await press(t, 'Tanggal 2026-12-09');
    await act(async () => t.root.findByProps({ accessibilityLabel: 'Jam tiba' }).props.onChangeText('00:01'));
    expect(t.root.findAllByProps({ title: 'Cek jam berangkat' })[0].props.disabled).toBe(true);
    expect(texts(t.toJSON()).join(' ')).toContain('sudah lewat');
    act(() => t.unmount());
  });

  test('tanpa izin lokasi: tombol cek tetap aktif dan origin kosong dibawa ke layar Rencana', async () => {
    Location.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'denied' });
    const navigation = { navigate: jest.fn(), goBack: jest.fn() };
    const t = await mount(navigation);
    expect(t.root.findAllByProps({ title: 'Cek jam berangkat' })[0].props.disabled).toBe(false);
    act(() => t.root.findAllByProps({ title: 'Cek jam berangkat' })[0].props.onPress());
    expect(navigation.navigate.mock.calls[0][1].origin).toBeNull();
    act(() => t.unmount());
  });

  test('gagal memuat tempat: menampilkan pesan error dengan coba lagi', async () => {
    api.getCulinaryPlace.mockRejectedValue(new Error('x'));
    const t = await mount();
    expect(texts(t.toJSON()).join(' ')).toContain('Coba lagi');
    act(() => t.unmount());
  });
  test('default Sendiri: hanya tombol Cek jam berangkat yang tampil', async () => {
    const t = await mount();
    expect(t.root.findByProps({ accessibilityLabel: 'Sendiri' }).props.accessibilityState.selected).toBe(true);
    expect(buttonWith(t, 'Cek jam berangkat')).toBeTruthy();
    expect(buttonWith(t, 'Buat acara bareng')).toBeUndefined();
    act(() => t.unmount());
  });

  test('memilih Bareng teman mengganti tombol menjadi Buat acara bareng, dan bisa kembali', async () => {
    const t = await mount();
    await press(t, 'Bareng teman');
    expect(buttonWith(t, 'Buat acara bareng')).toBeTruthy();
    expect(buttonWith(t, 'Cek jam berangkat')).toBeUndefined();
    expect(texts(t.toJSON()).join(' ')).toContain('Tempat, tanggal, jam, dan moda ikut terisi di form acara.');
    await press(t, 'Sendiri');
    expect(buttonWith(t, 'Cek jam berangkat')).toBeTruthy();
    act(() => t.unmount());
  });

  test('Buat acara bareng membawa tempat, tanggal, jam, moda, dan posisi ke FormBareng', async () => {
    const navigation = { navigate: jest.fn(), goBack: jest.fn() };
    const t = await mount(navigation);
    await press(t, 'Bareng teman');
    await act(async () => {
      buttonWith(t, 'Buat acara bareng').props.onPress();
    });
    expect(navigation.navigate).toHaveBeenCalledTimes(1);
    const [name, params] = navigation.navigate.mock.calls[0];
    expect(name).toBe('FormBareng');
    expect(params.prefill).toMatchObject({
      title: 'Makan di Warung Bu Imas',
      destination: { lat: -6.89, lng: 107.61, label: 'Warung Bu Imas' },
      arrivalTime: '12:00',
      mode: 'walk',
    });
    expect(params.prefill.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    act(() => t.unmount());
  });

  test('judul prefill dipotong 80 karakter untuk tempat bernama panjang', async () => {
    api.getCulinaryPlace.mockResolvedValue({ ...detail, place: { ...place, nama: 'N'.repeat(120) } });
    const navigation = { navigate: jest.fn(), goBack: jest.fn() };
    const t = await mount(navigation);
    await press(t, 'Bareng teman');
    await act(async () => {
      buttonWith(t, 'Buat acara bareng').props.onPress();
    });
    expect(navigation.navigate.mock.calls[0][1].prefill.title).toHaveLength(80);
    act(() => t.unmount());
  });

  test('jam tiba tidak valid menonaktifkan kedua tombol, Sendiri maupun Bareng', async () => {
    const t = await mount();
    await act(async () => t.root.findByProps({ accessibilityLabel: 'Jam tiba' }).props.onChangeText('2'));
    expect(buttonWith(t, 'Cek jam berangkat').props.accessibilityState.disabled).toBe(true);
    await press(t, 'Bareng teman');
    expect(buttonWith(t, 'Buat acara bareng').props.accessibilityState.disabled).toBe(true);
    act(() => t.unmount());
  });
});
