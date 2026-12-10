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
  api: { listCulinaryPlaces: jest.fn() },
  friendlyMessage: (e) => e.message,
}));

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import renderer, { act } from 'react-test-renderer';
import JelajahScreen from '../src/screens/JelajahScreen';
import { api } from '../src/services/ApiService';

const item = (id, nama, extra = {}) => ({
  id,
  nama,
  jenis: 'Tradisional',
  kota: 'Bandung',
  alamat: 'Jl. A',
  lat: -6.89,
  lng: 107.61,
  jamBuka: '00:00',
  jamTutup: '23:59',
  fasilitasUmum: [],
  fasilitasKhusus: [],
  distanceMeters: 190,
  ...extra,
});

function texts(node, out = []) {
  if (node == null) return out;
  if (typeof node === 'string') out.push(node);
  else if (Array.isArray(node)) node.forEach((n) => texts(n, out));
  else texts(node.children, out);
  return out;
}

async function mount(navigation = { navigate: jest.fn() }) {
  let t;
  await act(async () => {
    t = renderer.create(<JelajahScreen navigation={navigation} />);
  });
  await act(async () => {});
  return t;
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  Location.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' });
  Location.getLastKnownPositionAsync.mockResolvedValue({ coords: { latitude: -6.89, longitude: 107.61 } });
});

describe('JelajahScreen', () => {
  test('menampilkan daftar dari CuliNear dengan jarak, dan mengirim lat/lng ke server', async () => {
    api.listCulinaryPlaces.mockResolvedValue({ degraded: false, items: [item('a', 'Warung Bu Imas')], sources: { culinear: { status: 'available' } } });
    const t = await mount();
    const out = texts(t.toJSON()).join(' ');
    expect(out).toContain('Warung Bu Imas');
    expect(out).toContain('190 m dari kamu');
    expect(api.listCulinaryPlaces).toHaveBeenCalledWith(expect.objectContaining({ lat: -6.89, lng: 107.61 }));
    act(() => t.unmount());
  });

  test('izin lokasi ditolak: daftar tetap tampil tanpa lat/lng dan ada catatan', async () => {
    Location.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'denied' });
    api.listCulinaryPlaces.mockResolvedValue({ items: [item('a', 'Warung Bu Imas', { distanceMeters: null })] });
    const t = await mount();
    const out = texts(t.toJSON()).join(' ');
    expect(out).toContain('Izin lokasi belum diberikan');
    expect(out).toContain('Warung Bu Imas');
    expect(api.listCulinaryPlaces.mock.calls[0][0]).not.toHaveProperty('lat');
    act(() => t.unmount());
  });

  test('CuliNear mati dan ada cache: menampilkan daftar tersimpan dengan banner', async () => {
    api.listCulinaryPlaces.mockResolvedValueOnce({ items: [item('a', 'Warung Cache')] });
    let t = await mount();
    act(() => t.unmount());
    api.listCulinaryPlaces.mockResolvedValue({ degraded: true, items: [], sources: { culinear: { status: 'unavailable' } } });
    t = await mount();
    const out = texts(t.toJSON()).join(' ');
    expect(out).toContain('Data kuliner (CuliNear) sedang tidak tersedia');
    expect(out).toContain('Warung Cache');
    act(() => t.unmount());
  });

  test('CuliNear mati tanpa cache: pesan ramah dan tombol coba lagi, tidak crash', async () => {
    api.listCulinaryPlaces.mockResolvedValue({ degraded: true, items: [], sources: { culinear: { status: 'unavailable' } } });
    const t = await mount();
    const out = texts(t.toJSON()).join(' ');
    expect(out).toContain('Belum ada data tersimpan');
    expect(out).toContain('Coba lagi');
    act(() => t.unmount());
  });

  test('layanan integrasi mati total (request gagal) tidak membuat layar crash', async () => {
    api.listCulinaryPlaces.mockRejectedValue(new Error('NETWORK'));
    const t = await mount();
    expect(texts(t.toJSON()).join(' ')).toContain('Data kuliner (CuliNear) sedang tidak tersedia');
    act(() => t.unmount());
  });

  test('item rusak dari server dibuang, item valid tetap tampil', async () => {
    api.listCulinaryPlaces.mockResolvedValue({ items: [null, { id: 'x' }, item('a', 'Warung Valid')] });
    const t = await mount();
    const out = texts(t.toJSON()).join(' ');
    expect(out).toContain('Warung Valid');
    act(() => t.unmount());
  });

  test('mengetuk kartu membuka KulinerDetail dengan placeId', async () => {
    api.listCulinaryPlaces.mockResolvedValue({ items: [item('a1', 'Warung Bu Imas')] });
    const navigation = { navigate: jest.fn() };
    const t = await mount(navigation);
    act(() => t.root.findByProps({ accessibilityLabel: 'Lihat Warung Bu Imas' }).props.onPress());
    expect(navigation.navigate).toHaveBeenCalledWith('KulinerDetail', { placeId: 'a1', title: 'Warung Bu Imas' });
    act(() => t.unmount());
  });

  test('pencarian hanya dikirim saat disubmit, bukan tiap ketikan', async () => {
    api.listCulinaryPlaces.mockResolvedValue({ items: [] });
    const t = await mount();
    const calls = api.listCulinaryPlaces.mock.calls.length;
    const input = t.root.findByProps({ accessibilityLabel: 'Cari kuliner' });
    act(() => input.props.onChangeText('imas'));
    expect(api.listCulinaryPlaces.mock.calls.length).toBe(calls);
    await act(async () => input.props.onSubmitEditing());
    expect(api.listCulinaryPlaces).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'imas' }));
    act(() => t.unmount());
  });
});
