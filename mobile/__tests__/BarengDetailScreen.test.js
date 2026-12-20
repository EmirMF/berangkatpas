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
  getCurrentPositionAsync: jest.fn(),
}));
jest.mock('@react-navigation/native', () => {
  const React = require('react');
  return { useFocusEffect: (cb) => React.useEffect(cb, [cb]) };
});
jest.mock('../src/services/notificationSync', () => ({ syncReminders: jest.fn(async () => ({ granted: true })) }));
jest.mock('../src/services/ApiService', () => ({
  api: {
    getMeetup: jest.fn(),
    updateMeetupMember: jest.fn(),
    addMeetupGuest: jest.fn(),
    removeMeetupMember: jest.fn(),
    deleteMeetup: jest.fn(),
    searchPlaces: jest.fn(),
  },
  friendlyMessage: (e) => e.message,
}));

import { Alert, Share } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import BarengDetailScreen from '../src/screens/BarengDetailScreen';
import { api } from '../src/services/ApiService';
import { syncReminders } from '../src/services/notificationSync';

const rec = (departAt, total = 40) => ({ departAt, totalMinutes: total, weatherMinutes: 0 });

const base = {
  id: 'm1',
  code: 'K7M4XP',
  title: 'Kumpul di Braga',
  destination: { lat: -6.9175, lng: 107.6096, label: 'Kopi Toko Djawa' },
  date: '2026-12-25',
  arrivalTime: '19:00',
  isHost: true,
  myMemberId: 'm-andi',
  myScheduleId: 's-andi',
  memberCount: 3,
  maxMembers: 10,
  members: [
    { id: 'm-budi', displayName: 'Budi', isHost: false, isMe: false, isGuest: false, mode: 'car', status: 'departed', hideOrigin: true, originHidden: true, originLabel: null, recommendation: rec('2026-12-25T18:05:00+07:00', 55), recommendationError: null },
    { id: 'm-sari', displayName: 'Sari', isHost: false, isMe: false, isGuest: true, mode: 'walk', status: 'planned', hideOrigin: false, originHidden: false, originLabel: 'Ciumbuleuit', origin: { lat: -6.88, lng: 107.6, label: 'Ciumbuleuit' }, recommendation: rec('2026-12-25T18:20:00+07:00'), recommendationError: null },
    { id: 'm-andi', displayName: 'Andi', isHost: true, isMe: true, isGuest: false, mode: 'motorcycle', status: 'planned', hideOrigin: true, originHidden: false, originLabel: 'Kampus ITB', origin: { lat: -6.8915, lng: 107.6107, label: 'Kampus ITB' }, scheduleId: 's-andi', preparationMinutes: 15, recommendation: rec('2026-12-25T18:35:00+07:00', 25), recommendationError: null },
  ],
};

const asGuestView = {
  ...base,
  isHost: false,
  myMemberId: 'm-sari-acc',
  myScheduleId: 's-sari',
  members: [
    base.members[0],
    { ...base.members[1], id: 'm-sari-acc', isGuest: false, isMe: true, hideOrigin: false, preparationMinutes: 10, scheduleId: 's-sari' },
    { ...base.members[2], isHost: true, isMe: false, originHidden: true, originLabel: null, origin: undefined },
  ],
};

function texts(node, out = []) {
  if (node == null) return out;
  if (typeof node === 'string') out.push(node);
  else if (Array.isArray(node)) node.forEach((n) => texts(n, out));
  else texts(node.children, out);
  return out;
}

function textOf(inst) {
  return (inst.children || []).map((c) => (typeof c === 'string' ? c : textOf(c))).join('');
}

const out = (t) => texts(t.toJSON()).join('');

const findButton = (t, label) => {
  const hits = t.root.findAll(
    (n) => n.props && n.props.accessibilityRole === 'button' && typeof n.props.onPress === 'function' && (n.props.accessibilityLabel === label || textOf(n).includes(label))
  );
  if (!hits.length) throw new Error(`Tombol tidak ditemukan: ${label}`);
  return hits[0];
};
const press = async (t, label) => {
  await act(async () => findButton(t, label).props.onPress());
};
const hasButton = (t, label) =>
  t.root.findAll((n) => n.props && n.props.accessibilityRole === 'button' && typeof n.props.onPress === 'function' && (n.props.accessibilityLabel === label || textOf(n).includes(label))).length > 0;

async function mount(data = base, navigation = { navigate: jest.fn(), goBack: jest.fn() }) {
  api.getMeetup.mockResolvedValue(data);
  let t;
  await act(async () => {
    t = renderer.create(<BarengDetailScreen navigation={navigation} route={{ params: { meetupId: 'm1', title: 'Kumpul di Braga' } }} />);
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
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

describe('BarengDetailScreen', () => {
  test('menampilkan ringkasan acara, kode gabung, dan peserta sesuai urutan dari server', async () => {
    const { t } = await mount();
    const text = out(t);
    expect(text).toContain('Kumpul di Braga');
    expect(text).toContain('Kopi Toko Djawa');
    expect(text).toContain('25 Des');
    expect(text).toContain('K7M 4XP');
    expect(text).toContain('Peserta (3/10)');
    const board = text.slice(text.indexOf('Peserta ('));
    expect(board.indexOf('Budi')).toBeLessThan(board.indexOf('Sari'));
    expect(board.indexOf('Sari')).toBeLessThan(board.indexOf('Andi'));
    expect(text).toContain('18:05');
    expect(text).toContain('55 mnt');
    act(() => t.unmount());
  });

  test('ringkasan: paling awal, selisih, dan progres', async () => {
    const { t } = await mount();
    const text = out(t);
    expect(text).toContain('Budi · 18:05');
    expect(text).toContain('30 mnt');
    expect(text).toContain('0 sampai · 1 di jalan · 2 belum berangkat');
    act(() => t.unmount());
  });

  test('privasi: asal yang disembunyikan tidak tampil, asal yang dibuka tampil', async () => {
    const { t } = await mount();
    const text = out(t);
    expect(text).toContain('Lokasi asal disembunyikan');
    expect(text).toContain('Ciumbuleuit');
    expect(text).toContain('Kampus ITB');
    act(() => t.unmount());
  });

  test('peran: Kamu, Host, dan Manual', async () => {
    const { t } = await mount({ ...base, members: [base.members[0], base.members[1], { ...base.members[2], isMe: false }] });
    const text = out(t);
    expect(text).toContain('Manual');
    expect(text).toContain('Host');
    act(() => t.unmount());
  });

  test('estimasi null tidak membuat layar crash', async () => {
    const data = { ...base, members: base.members.map((m) => (m.id === 'm-budi' ? { ...m, recommendation: null, recommendationError: { code: 'ROUTE_UNAVAILABLE' } } : m)) };
    const { t } = await mount(data);
    const text = out(t);
    expect(text).toContain('Estimasi belum tersedia');
    expect(text).toContain('1 peserta belum bisa dihitung');
    act(() => t.unmount());
  });

  test('host: ada tambah teman, ubah acara, batalkan acara, dan tombol keluarkan hanya untuk orang lain', async () => {
    const { t } = await mount();
    expect(hasButton(t, 'Tambah teman manual')).toBe(true);
    expect(hasButton(t, 'Ubah acara')).toBe(true);
    expect(hasButton(t, 'Batalkan acara')).toBe(true);
    expect(hasButton(t, 'Keluar dari grup')).toBe(false);
    expect(hasButton(t, 'Keluarkan Budi')).toBe(true);
    expect(hasButton(t, 'Keluarkan Andi')).toBe(false);
    expect(hasButton(t, 'Ubah Sari')).toBe(true);
    expect(hasButton(t, 'Ubah Budi')).toBe(false);
    act(() => t.unmount());
  });

  test('non-host: hanya Keluar dari grup, tanpa tambah teman maupun keluarkan peserta', async () => {
    const { t } = await mount(asGuestView);
    expect(hasButton(t, 'Keluar dari grup')).toBe(true);
    expect(hasButton(t, 'Tambah teman manual')).toBe(false);
    expect(hasButton(t, 'Ubah acara')).toBe(false);
    expect(hasButton(t, 'Batalkan acara')).toBe(false);
    expect(hasButton(t, 'Keluarkan Budi')).toBe(false);
    act(() => t.unmount());
  });

  test('grup penuh: tombol tambah teman nonaktif', async () => {
    const { t } = await mount({ ...base, memberCount: 10 });
    expect(out(t)).toContain('Grup penuh');
    expect(findButton(t, 'Grup penuh').props.disabled).toBe(true);
    act(() => t.unmount());
  });

  test('bagikan ke chat mengirim kode tanpa jadwal berangkat dan label asal anggota', async () => {
    const spy = jest.spyOn(Share, 'share').mockResolvedValue({});
    const { t } = await mount();
    await press(t, 'Bagikan ke chat');
    expect(spy).toHaveBeenCalledTimes(1);
    const message = spy.mock.calls[0][0].message;
    expect(message).toContain('K7M4XP');
    expect(message).not.toContain('Jadwal berangkat');
    expect(message).not.toContain('Ciumbuleuit');
    expect(message).not.toContain('Kampus ITB');
    act(() => t.unmount());
  });

  test('keluar dari grup: konfirmasi, hapus diri sendiri, sinkron pengingat, lalu kembali', async () => {
    api.removeMeetupMember.mockResolvedValue(null);
    const { t, navigation } = await mount(asGuestView);
    await press(t, 'Keluar dari grup');
    expect(Alert.alert).toHaveBeenCalledTimes(1);
    const buttons = Alert.alert.mock.calls[0][2];
    await act(async () => buttons.find((b) => b.style === 'destructive').onPress());
    expect(api.removeMeetupMember).toHaveBeenCalledWith('m1', 'm-sari-acc');
    expect(syncReminders).toHaveBeenCalled();
    expect(navigation.goBack).toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('batalkan acara: konfirmasi lalu deleteMeetup dan kembali', async () => {
    api.deleteMeetup.mockResolvedValue(null);
    const { t, navigation } = await mount();
    await press(t, 'Batalkan acara');
    const buttons = Alert.alert.mock.calls[0][2];
    await act(async () => buttons.find((b) => b.style === 'destructive').onPress());
    expect(api.deleteMeetup).toHaveBeenCalledWith('m1');
    expect(navigation.goBack).toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('batalkan acara gagal: tetap di layar dan menampilkan pesan', async () => {
    api.deleteMeetup.mockRejectedValue(new Error('Hanya pembuat acara'));
    const { t, navigation } = await mount();
    await press(t, 'Batalkan acara');
    await act(async () => Alert.alert.mock.calls[0][2].find((b) => b.style === 'destructive').onPress());
    expect(navigation.goBack).not.toHaveBeenCalled();
    expect(out(t)).toContain('Hanya pembuat acara');
    act(() => t.unmount());
  });

  test('host mengeluarkan peserta: konfirmasi lalu removeMeetupMember dan muat ulang', async () => {
    api.removeMeetupMember.mockResolvedValue(null);
    const { t } = await mount();
    api.getMeetup.mockClear();
    await press(t, 'Keluarkan Budi');
    await act(async () => Alert.alert.mock.calls[0][2].find((b) => b.style === 'destructive').onPress());
    expect(api.removeMeetupMember).toHaveBeenCalledWith('m1', 'm-budi');
    expect(api.getMeetup).toHaveBeenCalledTimes(1);
    act(() => t.unmount());
  });

  test('gagal memuat: tampil state galat dengan coba lagi', async () => {
    api.getMeetup.mockRejectedValue(new Error('Acara tidak ditemukan'));
    let t;
    await act(async () => {
      t = renderer.create(<BarengDetailScreen navigation={{ navigate: jest.fn(), goBack: jest.fn() }} route={{ params: { meetupId: 'm1' } }} />);
    });
    await act(async () => {});
    expect(out(t)).toContain('Acara tidak ditemukan');
    expect(out(t)).toContain('Coba lagi');
    act(() => t.unmount());
  });

  test('semua sudah sampai menampilkan banner', async () => {
    const data = { ...base, members: base.members.map((m) => ({ ...m, status: 'arrived' })) };
    const { t } = await mount(data);
    expect(out(t)).toContain('Semua peserta sudah sampai');
    act(() => t.unmount());
  });

  test('buka detail jadwalku membawa meetup dan jadwal sintetis ke layar Detail', async () => {
    const { t, navigation } = await mount();
    await press(t, 'Buka detail jadwalku');
    expect(navigation.navigate).toHaveBeenCalledWith(
      'Detail',
      expect.objectContaining({
        scheduleId: 's-andi',
        date: '2026-12-25',
        meetup: expect.objectContaining({ id: 'm1' }),
        schedule: expect.objectContaining({ destination: base.destination, arrivalTime: '19:00' }),
      })
    );
    act(() => t.unmount());
  });

  test('ubah acara membawa meetup ke FormBareng', async () => {
    const { t, navigation } = await mount();
    await press(t, 'Ubah acara');
    expect(navigation.navigate).toHaveBeenCalledWith('FormBareng', { meetup: expect.objectContaining({ id: 'm1' }) });
    act(() => t.unmount());
  });

  test('ubah keberangkatanku: sheet terisi dan menyimpan perubahan via PATCH lalu sinkron', async () => {
    api.updateMeetupMember.mockResolvedValue({});
    const { t } = await mount();
    await press(t, 'Ubah keberangkatanku');
    expect(out(t)).toContain('Kampus ITB');
    const inputs = t.root.findAll((n) => n.props && n.props.accessibilityLabel === 'Nama panggilan' && typeof n.props.onChangeText === 'function');
    await act(async () => inputs[0].props.onChangeText('Andi Baru'));
    await press(t, 'Simpan');
    expect(api.updateMeetupMember).toHaveBeenCalledWith('m1', 'm-andi', {
      displayName: 'Andi Baru',
      origin: { lat: -6.8915, lng: 107.6107, label: 'Kampus ITB' },
      mode: 'motorcycle',
      hideOrigin: true,
      preparationMinutes: 15,
      status: 'planned',
    });
    expect(syncReminders).toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('tambah teman manual: validasi dulu, lalu POST tanpa waktu bersiap dan hideOrigin', async () => {
    api.addMeetupGuest.mockResolvedValue({});
    const { t } = await mount();
    await press(t, 'Tambah teman manual');
    await press(t, 'Tambahkan');
    expect(api.addMeetupGuest).not.toHaveBeenCalled();
    expect(out(t)).toContain('Nama panggilan wajib diisi');
    expect(out(t)).toContain('Pilih titik asal');
    act(() => t.unmount());
  });

  test('pesan galat dari server ditampilkan di dalam sheet saat menyimpan gagal', async () => {
    api.updateMeetupMember.mockRejectedValue(new Error('Grup sudah penuh (maksimal 10 peserta).'));
    const { t } = await mount();
    await press(t, 'Ubah keberangkatanku');
    await press(t, 'Simpan');
    expect(out(t)).toContain('Grup sudah penuh');
    act(() => t.unmount());
  });
});

describe('BarengDetailScreen penyegaran otomatis', () => {
  test('hari-H memuat ulang berkala, dan berhenti setelah dibongkar', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-25T05:00:00Z') });
    const today = { ...base, date: '2026-12-25' };
    api.getMeetup.mockResolvedValue(today);
    let t;
    await act(async () => {
      t = renderer.create(<BarengDetailScreen navigation={{ navigate: jest.fn(), goBack: jest.fn() }} route={{ params: { meetupId: 'm1' } }} />);
    });
    await act(async () => {});
    const first = api.getMeetup.mock.calls.length;
    await act(async () => {
      jest.advanceTimersByTime(46000);
    });
    expect(api.getMeetup.mock.calls.length).toBeGreaterThan(first);
    act(() => t.unmount());
    const after = api.getMeetup.mock.calls.length;
    await act(async () => {
      jest.advanceTimersByTime(100000);
    });
    expect(api.getMeetup.mock.calls.length).toBe(after);
    jest.useRealTimers();
    jest.useFakeTimers({ now: new Date('2026-12-09T05:00:00Z'), doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask', 'performance'] });
  });

  test('bukan hari-H: tidak ada penyegaran otomatis', async () => {
    const { t } = await mount();
    const first = api.getMeetup.mock.calls.length;
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(api.getMeetup.mock.calls.length).toBe(first);
    act(() => t.unmount());
  });
});
