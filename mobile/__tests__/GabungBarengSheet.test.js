jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('../src/components/Icon', () => () => null);
jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
}));
jest.mock('../src/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u2', email: 'b@c.co' } }) }));
jest.mock('../src/services/notificationSync', () => ({ syncReminders: jest.fn(async () => ({ granted: true })) }));
jest.mock('../src/services/ApiService', () => ({
  api: { joinMeetup: jest.fn(), searchPlaces: jest.fn(), reversePlace: jest.fn() },
  friendlyMessage: (e) => e.message,
}));

import renderer, { act } from 'react-test-renderer';
import GabungBarengSheet from '../src/components/GabungBarengSheet';
import { api } from '../src/services/ApiService';
import { syncReminders } from '../src/services/notificationSync';
import { saveProfile } from '../src/services/profileStore';
import { accountKey } from '../src/utils/account';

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
const input = (t, label) => t.root.findAll((n) => n.props && n.props.accessibilityLabel === label && typeof n.props.onChangeText === 'function')[0];
const type = async (t, label, value) => {
  await act(async () => input(t, label).props.onChangeText(value));
};
const pressText = async (t, label) => {
  const hit = t.root
    .findAll((n) => n.props && typeof n.props.onPress === 'function' && textOf(n).includes(label))
    .sort((a, b) => textOf(a).length - textOf(b).length)[0];
  if (!hit) throw new Error(`Tidak ditemukan: ${label}`);
  await act(async () => hit.props.onPress());
};

async function mount(props = {}) {
  const onJoined = jest.fn();
  const onClose = jest.fn();
  let t;
  await act(async () => {
    t = renderer.create(<GabungBarengSheet visible onJoined={onJoined} onClose={onClose} {...props} />);
  });
  await act(async () => {});
  return { t, onJoined, onClose };
}

async function pickOrigin(t) {
  api.searchPlaces.mockResolvedValue({ items: [{ lat: -6.8722, lng: 107.6186, label: 'Dago Atas' }], attribution: '© OSM' });
  await type(t, 'TITIK ASAL', 'Dago');
  await pressText(t, 'Cari');
  await pressText(t, 'Dago Atas');
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('GabungBarengSheet', () => {
  test('kode salah atau kosong ditolak sebelum memanggil API', async () => {
    const { t } = await mount();
    await type(t, 'Kode gabung', 'K7M4X');
    await type(t, 'Nama panggilan', 'Budi');
    await pickOrigin(t);
    await pressText(t, 'Gabung');
    expect(out(t)).toContain('Kode gabung 6 karakter');
    expect(api.joinMeetup).not.toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('kode kepanjangan tidak dipotong diam-diam', async () => {
    const { t } = await mount();
    await type(t, 'Kode gabung', 'K7M4XPQ');
    await type(t, 'Nama panggilan', 'Budi');
    await pickOrigin(t);
    await pressText(t, 'Gabung');
    expect(api.joinMeetup).not.toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('gabung berhasil: kode dinormalkan, privasi default tersembunyi, pengingat disinkronkan', async () => {
    api.joinMeetup.mockResolvedValue({ id: 'm1', title: 'Kumpul' });
    const { t, onJoined } = await mount();
    await type(t, 'Kode gabung', 'k7m-4xp');
    await type(t, 'Nama panggilan', 'Budi');
    await pickOrigin(t);
    await pressText(t, 'Gabung');
    expect(api.joinMeetup).toHaveBeenCalledWith({
      code: 'K7M4XP',
      displayName: 'Budi',
      origin: { lat: -6.8722, lng: 107.6186, label: 'Dago Atas' },
      mode: 'motorcycle',
      hideOrigin: true,
      preparationMinutes: 15,
    });
    expect(syncReminders).toHaveBeenCalled();
    expect(onJoined).toHaveBeenCalledWith({ id: 'm1', title: 'Kumpul' });
    act(() => t.unmount());
  });

  test('profil mengisi nama, moda, dan waktu bersiap', async () => {
    await saveProfile(accountKey({ id: 'u2', email: 'b@c.co' }), { name: 'Budi P', defaultMode: 'car', defaultPrepMinutes: 5 });
    api.joinMeetup.mockResolvedValue({ id: 'm1', title: 'Kumpul' });
    const { t } = await mount();
    expect(input(t, 'Nama panggilan').props.value).toBe('Budi P');
    await type(t, 'Kode gabung', 'K7M4XP');
    await pickOrigin(t);
    await pressText(t, 'Gabung');
    expect(api.joinMeetup).toHaveBeenCalledWith(expect.objectContaining({ displayName: 'Budi P', mode: 'car', preparationMinutes: 5 }));
    act(() => t.unmount());
  });

  test.each([
    ['kode tidak ditemukan', 'Acara Berangkat Bareng tidak ditemukan atau sudah dibatalkan.'],
    ['grup penuh', 'Grup sudah penuh (maksimal 10 peserta).'],
    ['sudah tergabung', 'Kamu sudah tergabung di acara ini.'],
  ])('galat %s tampil sebagai banner dan sheet tetap terbuka', async (_name, message) => {
    api.joinMeetup.mockRejectedValue(new Error(message));
    const { t, onJoined } = await mount();
    await type(t, 'Kode gabung', 'K7M4XP');
    await type(t, 'Nama panggilan', 'Budi');
    await pickOrigin(t);
    await pressText(t, 'Gabung');
    expect(out(t)).toContain(message);
    expect(onJoined).not.toHaveBeenCalled();
    expect(syncReminders).not.toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('batal menutup sheet', async () => {
    const { t, onClose } = await mount();
    await pressText(t, 'Batal');
    expect(onClose).toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('ada zona geser ke bawah dengan penangan gestur untuk menutup sheet', async () => {
    const { t } = await mount();
    const zone = t.root.findAll((n) => n.props && n.props.accessibilityLabel === 'Geser ke bawah untuk menutup')[0];
    expect(zone).toBeTruthy();
    expect(typeof zone.props.onResponderRelease).toBe('function');
    expect(typeof zone.props.onStartShouldSetResponder).toBe('function');
  });
});
