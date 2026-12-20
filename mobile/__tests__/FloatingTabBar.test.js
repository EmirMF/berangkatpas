jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('../src/components/Icon', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../src/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', email: 'a@b.co' } }) }));
jest.mock('../src/services/notificationSync', () => ({ syncReminders: jest.fn(async () => {}) }));
jest.mock('../src/services/ApiService', () => ({ api: { joinMeetup: jest.fn() }, friendlyMessage: (e) => e.message }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ width: 400, height: 800, scale: 1, fontScale: 1 }) }));

import { BackHandler } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import FloatingTabBar from '../src/navigation/FloatingTabBar';
import { menuGeometry } from '../src/utils/addMenu';

const routes = ['Jadwal', 'Jelajah', 'Riwayat', 'Profil'].map((name) => ({ key: `${name}-k`, name }));
const geo = menuGeometry({ windowWidth: 400, windowHeight: 800, barBottom: 12 + 8 });
const centerY = (i) => (geo.items[i].top + geo.items[i].bottom) / 2;

function textOf(node) {
  if (node == null) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (node.children) return textOf(node.children);
  return '';
}
const touch = (x, y) => ({ nativeEvent: { pageX: x, pageY: y } });

function mount(index = 0) {
  const navigation = { navigate: jest.fn(), emit: jest.fn(() => ({ defaultPrevented: false })) };
  let t;
  act(() => {
    t = renderer.create(<FloatingTabBar state={{ index, routes }} navigation={navigation} />);
  });
  return { t, navigation };
}
const plus = (t) => t.root.find((n) => n.props && n.props.accessibilityLabel === 'Tambah jadwal' && typeof n.props.onPress === 'function');
const touchHost = (t) => t.root.find((n) => typeof n.props.onTouchMove === 'function' && typeof n.props.onTouchEnd === 'function');
const items = (t) => t.root.findAll((n) => n.props && n.props.accessibilityRole === 'menuitem' && typeof n.props.onPress === 'function');
const menuOpen = (t) => items(t).length > 0;

describe('FloatingTabBar', () => {
  test('empat tab tetap ada dan tombol tambah bukan tab', () => {
    const { t } = mount(0);
    const tabs = t.root.findAll((n) => n.props && n.props.accessibilityRole === 'tab' && typeof n.props.onPress === 'function');
    expect(tabs.map((x) => x.props.accessibilityLabel)).toEqual(['Jadwal', 'Jelajah', 'Riwayat', 'Profil']);
    expect(tabs[0].props.accessibilityState.selected).toBe(true);
    expect(plus(t).props.accessibilityRole).toBe('button');
    expect(menuOpen(t)).toBe(false);
    act(() => t.unmount());
  });

  test('ketuk tab berpindah seperti sebelumnya', () => {
    const { t, navigation } = mount(0);
    const tab = t.root.find((n) => n.props && n.props.accessibilityLabel === 'Riwayat' && typeof n.props.onPress === 'function');
    act(() => tab.props.onPress());
    expect(navigation.navigate).toHaveBeenCalledWith('Riwayat');
    act(() => t.unmount());
  });

  test('ketuk + membuka popup tiga pilihan, ketuk lagi menutup', () => {
    const { t } = mount();
    act(() => plus(t).props.onPress());
    expect(items(t).map((x) => x.props.accessibilityLabel).sort()).toEqual(['Berangkat bareng', 'Berangkat sendiri', 'Gabung pakai kode']);
    expect(plus(t).props.accessibilityState.expanded).toBe(true);
    act(() => plus(t).props.onPress());
    expect(menuOpen(t)).toBe(false);
    act(() => t.unmount());
  });

  test('pilihan sendiri dan bareng membuka form yang sudah ada', () => {
    const { t, navigation } = mount();
    act(() => plus(t).props.onPress());
    act(() => items(t).find((x) => x.props.accessibilityLabel === 'Berangkat sendiri').props.onPress());
    expect(navigation.navigate).toHaveBeenLastCalledWith('FormJadwal', {});
    expect(menuOpen(t)).toBe(false);
    act(() => plus(t).props.onPress());
    act(() => items(t).find((x) => x.props.accessibilityLabel === 'Berangkat bareng').props.onPress());
    expect(navigation.navigate).toHaveBeenLastCalledWith('FormBareng', {});
    act(() => t.unmount());
  });

  test('Gabung pakai kode membuka sheet gabung tanpa berpindah layar', () => {
    const { t, navigation } = mount();
    act(() => plus(t).props.onPress());
    act(() => items(t).find((x) => x.props.accessibilityLabel === 'Gabung pakai kode').props.onPress());
    expect(textOf(t.toJSON())).toContain('Masukkan kode 6 karakter');
    expect(navigation.navigate).not.toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('ketuk latar menutup popup', () => {
    const { t, navigation } = mount();
    act(() => plus(t).props.onPress());
    act(() => t.root.find((n) => n.props && n.props.accessibilityLabel === 'Tutup menu tambah' && typeof n.props.onPress === 'function').props.onPress());
    expect(menuOpen(t)).toBe(false);
    expect(navigation.navigate).not.toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('tombol kembali Android menutup popup', () => {
    const spy = jest.spyOn(BackHandler, 'addEventListener');
    const { t } = mount();
    act(() => plus(t).props.onPress());
    const handler = spy.mock.calls[spy.mock.calls.length - 1][1];
    act(() => {
      expect(handler()).toBe(true);
    });
    expect(menuOpen(t)).toBe(false);
    spy.mockRestore();
    act(() => t.unmount());
  });

  test('tahan lalu geser ke Berangkat bareng dan lepas memilihnya', () => {
    const { t, navigation } = mount();
    act(() => touchHost(t).props.onTouchStart(touch(200, 760)));
    act(() => plus(t).props.onLongPress());
    expect(menuOpen(t)).toBe(true);
    act(() => touchHost(t).props.onTouchMove(touch(200, centerY(1))));
    const hotItem = () => items(t).filter((x) => Array.isArray(x.props.style) && x.props.style.some((st) => st && st.borderWidth === 2));
    expect(hotItem().map((x) => x.props.accessibilityLabel)).toEqual(['Berangkat bareng']);
    act(() => touchHost(t).props.onTouchEnd(touch(200, centerY(1))));
    expect(navigation.navigate).toHaveBeenCalledWith('FormBareng', {});
    expect(menuOpen(t)).toBe(false);
    act(() => t.unmount());
  });

  test('tahan, geser jauh ke luar menu, lalu lepas membatalkan', () => {
    const { t, navigation } = mount();
    act(() => touchHost(t).props.onTouchStart(touch(200, 760)));
    act(() => plus(t).props.onLongPress());
    act(() => touchHost(t).props.onTouchMove(touch(30, 100)));
    act(() => touchHost(t).props.onTouchEnd(touch(30, 100)));
    expect(menuOpen(t)).toBe(false);
    expect(navigation.navigate).not.toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('tahan lalu lepas tanpa bergeser membiarkan popup terbuka untuk dipilih dengan ketuk', () => {
    const { t, navigation } = mount();
    act(() => touchHost(t).props.onTouchStart(touch(200, 760)));
    act(() => plus(t).props.onLongPress());
    act(() => touchHost(t).props.onTouchEnd(touch(200, 760)));
    expect(menuOpen(t)).toBe(true);
    expect(navigation.navigate).not.toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('sentuhan dibatalkan sistem saat menahan menutup popup', () => {
    const { t } = mount();
    act(() => touchHost(t).props.onTouchStart(touch(200, 760)));
    act(() => plus(t).props.onLongPress());
    act(() => touchHost(t).props.onTouchCancel());
    expect(menuOpen(t)).toBe(false);
    act(() => t.unmount());
  });

  test('menggeser tanpa menahan tidak melakukan apa pun', () => {
    const { t, navigation } = mount();
    act(() => touchHost(t).props.onTouchStart(touch(200, 760)));
    act(() => touchHost(t).props.onTouchMove(touch(200, centerY(0))));
    act(() => touchHost(t).props.onTouchEnd(touch(200, centerY(0))));
    expect(menuOpen(t)).toBe(false);
    expect(navigation.navigate).not.toHaveBeenCalled();
    act(() => t.unmount());
  });
});
