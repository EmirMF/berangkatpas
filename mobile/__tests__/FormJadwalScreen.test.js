jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('../src/components/Icon', () => () => null);
jest.mock('../src/components/Wash', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }) => children }));
jest.mock('../src/components/PlacePicker', () => () => null);
jest.mock('../src/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', email: 'a@b.co' } }) }));
jest.mock('../src/services/notificationSync', () => ({ syncReminders: jest.fn(async () => ({})) }));
jest.mock('../src/services/ApiService', () => ({
  api: { createSchedule: jest.fn(), updateSchedule: jest.fn(), deleteSchedule: jest.fn() },
  friendlyMessage: (e) => e.message,
}));

import { Alert } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import FormJadwalScreen from '../src/screens/FormJadwalScreen';
import PlacePicker from '../src/components/PlacePicker';
import { api } from '../src/services/ApiService';
import { syncReminders } from '../src/services/notificationSync';

const ORIGIN = { lat: -6.9, lng: 107.6, label: 'Rumah' };
const DEST = { lat: -6.89, lng: 107.61, label: 'Kampus ITB' };

function collect(node, out = []) {
  if (node == null) return out;
  if (typeof node === 'string') out.push(node);
  else if (Array.isArray(node)) node.forEach((n) => collect(n, out));
  else collect(node.children, out);
  return out;
}
const text = (t) => collect(t.toJSON()).join(' ');

async function mount(params = {}) {
  const navigation = { goBack: jest.fn(), popToTop: jest.fn() };
  let t;
  await act(async () => {
    t = renderer.create(<FormJadwalScreen navigation={navigation} route={{ params }} />);
  });
  return { t, navigation };
}

const picker = (t, label) => t.root.findAllByType(PlacePicker).find((p) => p.props.label === label);
const choose = (t, label, place) => act(() => picker(t, label).props.onChange(place));
const pressButton = (t, label) => {
  const node = t.root.findAll((n) => typeof n.props.onPress === 'function' && collect(n.children).join(' ').includes(label))[0];
  return act(async () => {
    await node.props.onPress();
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

describe('FormJadwalScreen: jadwal baru', () => {
  test('tanpa lokasi: galat validasi tampil dan API tidak dipanggil', async () => {
    const { t } = await mount();
    await pressButton(t, 'Simpan');
    expect(picker(t, 'DARI').props.error).toBe('Pilih lokasi asal');
    expect(picker(t, 'KE').props.error).toBe('Pilih lokasi tujuan');
    expect(api.createSchedule).not.toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('data lengkap: payload benar dikirim, pengingat disinkronkan, kembali ke layar sebelumnya', async () => {
    api.createSchedule.mockResolvedValue({ id: 's1' });
    const { t, navigation } = await mount();
    await choose(t, 'DARI', ORIGIN);
    await choose(t, 'KE', DEST);
    await pressButton(t, 'Simpan');
    expect(api.createSchedule).toHaveBeenCalledTimes(1);
    const payload = api.createSchedule.mock.calls[0][0];
    expect(payload).toMatchObject({
      origin: { lat: -6.9, lng: 107.6, label: 'Rumah' },
      destination: { lat: -6.89, lng: 107.61, label: 'Kampus ITB' },
      arrivalTime: '08:00',
      mode: 'motorcycle',
      weekdays: [1, 2, 3, 4, 5],
      preparationMinutes: 15,
    });
    expect(syncReminders).toHaveBeenCalled();
    expect(navigation.goBack).toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('server menolak: pesan ditampilkan, tidak kembali, tombol bisa dipakai lagi', async () => {
    api.createSchedule.mockRejectedValue(new Error('Lokasi berada di luar area layanan (Bandung).'));
    const { t, navigation } = await mount();
    await choose(t, 'DARI', ORIGIN);
    await choose(t, 'KE', DEST);
    await pressButton(t, 'Simpan');
    expect(text(t)).toContain('Lokasi berada di luar area layanan (Bandung).');
    expect(navigation.goBack).not.toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('prefill dari layar lain mengisi tujuan dan moda', async () => {
    const { t } = await mount({
      prefill: { title: 'Warung', destination: DEST, origin: ORIGIN, arrivalTime: '12:00', date: '2026-12-20', mode: 'walk', repeat: 'once' },
    });
    expect(picker(t, 'KE').props.value).toMatchObject({ lat: -6.89 });
    act(() => t.unmount());
  });
});

describe('FormJadwalScreen: tanggal sekali jalan', () => {
  test('tanggal dipilih lewat kalender, bukan diketik', async () => {
    const { t } = await mount({ prefill: { destination: DEST, repeat: 'once', date: '2099-01-10' } });
    const field = t.root.findAll((n) => n.props.accessibilityLabel === 'Tanggal perjalanan' && typeof n.props.onPress === 'function');
    expect(field.length).toBeGreaterThan(0);
    expect(text(t)).toContain('10 Jan 2099');
    act(() => t.unmount());
  });

  test('tanggal yang sudah lewat ditolak dan tidak dikirim ke server', async () => {
    const { t } = await mount({ prefill: { destination: DEST, origin: ORIGIN, repeat: 'once', date: '2020-01-10' } });
    await pressButton(t, 'Simpan');
    expect(text(t)).toContain('Tanggal sudah lewat');
    expect(api.createSchedule).not.toHaveBeenCalled();
    act(() => t.unmount());
  });
});

describe('FormJadwalScreen: jam sekali jalan', () => {
  test('hari ini dengan jam yang sudah lewat ditolak', async () => {
    const { todayJakarta } = require('../src/utils/time');
    const { t } = await mount({ prefill: { destination: DEST, origin: ORIGIN, repeat: 'once', date: todayJakarta(), arrivalTime: '00:00' } });
    expect(text(t)).toContain('Jam tiba itu sudah lewat');
    await pressButton(t, 'Simpan');
    expect(api.createSchedule).not.toHaveBeenCalled();
    act(() => t.unmount());
  });
});

describe('FormJadwalScreen: ubah jadwal', () => {
  const schedule = {
    id: 's9',
    title: 'Kuliah',
    origin: ORIGIN,
    destination: DEST,
    arrivalTime: '07:30',
    mode: 'car',
    weekdays: [1, 3],
    preparationMinutes: 10,
  };

  test('menyimpan perubahan memakai updateSchedule dengan id jadwal', async () => {
    api.updateSchedule.mockResolvedValue({});
    const { t, navigation } = await mount({ schedule });
    expect(text(t)).toContain('Ubah jadwal');
    await pressButton(t, 'Simpan');
    expect(api.updateSchedule).toHaveBeenCalledWith('s9', expect.objectContaining({ arrivalTime: '07:30', mode: 'car', weekdays: [1, 3] }));
    expect(api.createSchedule).not.toHaveBeenCalled();
    expect(navigation.goBack).toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('nonaktifkan meminta konfirmasi, lalu memanggil deleteSchedule', async () => {
    api.deleteSchedule.mockResolvedValue(null);
    const { t, navigation } = await mount({ schedule });
    await pressButton(t, 'Nonaktifkan');
    const [, , buttons] = Alert.alert.mock.calls[0];
    expect(api.deleteSchedule).not.toHaveBeenCalled();
    await act(async () => {
      await buttons.find((b) => b.text === 'Nonaktifkan').onPress();
    });
    expect(api.deleteSchedule).toHaveBeenCalledWith('s9');
    expect(navigation.popToTop).toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('batal pada konfirmasi tidak menghapus', async () => {
    const { t } = await mount({ schedule });
    await pressButton(t, 'Nonaktifkan');
    const [, , buttons] = Alert.alert.mock.calls[0];
    expect(buttons.find((b) => b.text === 'Batal').onPress).toBeUndefined();
    expect(api.deleteSchedule).not.toHaveBeenCalled();
    act(() => t.unmount());
  });
});

describe('FormJadwalScreen: batas jam', () => {
  const typeTime = (t, v) => act(() => t.root.findAllByProps({ accessibilityLabel: 'Harus tiba pukul (WIB)' })[0].props.onChangeText(v));

  test('0:05 hari ini langsung ditandai lewat dan 24:00 ditolak', async () => {
    const { todayJakarta } = require('../src/utils/time');
    const { t } = await mount({ prefill: { destination: DEST, origin: ORIGIN, repeat: 'once', date: todayJakarta() } });
    await typeTime(t, '23:59');
    expect(text(t)).not.toContain('Jam tiba itu sudah lewat');
    await typeTime(t, '0:05');
    expect(text(t)).toContain('Jam tiba itu sudah lewat');
    await typeTime(t, '24:00');
    await pressButton(t, 'Simpan');
    expect(text(t)).toContain('Format jam H:mm atau HH:mm');
    expect(api.createSchedule).not.toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('0:05 pada tanggal depan disimpan sebagai 00:05', async () => {
    api.createSchedule.mockResolvedValue({ id: 's1' });
    const { t } = await mount({ prefill: { destination: DEST, origin: ORIGIN, repeat: 'once', date: '2099-01-10' } });
    await typeTime(t, '0:05');
    await pressButton(t, 'Simpan');
    expect(api.createSchedule).toHaveBeenCalledWith(expect.objectContaining({ arrivalTime: '00:05', date: '2099-01-10' }));
    act(() => t.unmount());
  });
});
