jest.mock('../src/components/Icon', () => () => null);
jest.mock('../src/components/Wash', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }) => children }));

import renderer, { act } from 'react-test-renderer';
import TibaScreen from '../src/screens/TibaScreen';

function collect(node, out = []) {
  if (node == null) return out;
  if (typeof node === 'string') out.push(node);
  else if (Array.isArray(node)) node.forEach((n) => collect(n, out));
  else collect(node.children, out);
  return out;
}

function render(params) {
  const navigation = { navigate: jest.fn() };
  let t;
  act(() => {
    t = renderer.create(<TibaScreen navigation={navigation} route={{ params }} />);
  });
  return { t, navigation, text: collect(t.toJSON()).join(' ').replace(/\s+/g, ' ') };
}

const base = {
  startedAt: '2026-12-14T07:00:00+07:00',
  arrivedAt: '2026-12-14T07:50:00+07:00',
  arrivalAt: '2026-12-14T08:00:00+07:00',
  plannedDepartAt: '2026-12-14T07:00:00+07:00',
  deltaMinutes: -10,
  estimateMinutes: 48.4,
  bufferBefore: 10,
  bufferAfter: 8,
};

describe('TibaScreen', () => {
  test('menampilkan selisih, jam, durasi, estimasi, dan perubahan cadangan', () => {
    const { t, text } = render(base);
    expect(text).toContain('Kamu sampai!');
    expect(text).toContain('Lebih awal 10 mnt');
    expect(text).toContain('08:00');
    expect(text).toContain('07:50');
    expect(text).toContain('50 mnt');
    expect(text).toContain('estimasi 48');
    expect(text).toContain('10 → 8');
    act(() => t.unmount());
  });

  test('terlambat dan berangkat telat dicatat', () => {
    const { t, text } = render({ ...base, deltaMinutes: 7, startedAt: '2026-12-14T07:05:00+07:00' });
    expect(text).toContain('Terlambat 7 mnt');
    expect(text).toContain('telat 5 mnt');
    act(() => t.unmount());
  });

  test('tanpa data cadangan dan estimasi: kartu kebiasaan tidak tampil dan tidak crash', () => {
    const { t, text } = render({ ...base, bufferBefore: undefined, bufferAfter: undefined, estimateMinutes: undefined });
    expect(text).not.toContain('Kebiasaanmu diperbarui');
    expect(text).not.toContain('estimasi');
    act(() => t.unmount());
  });

  test('tombol Selesai dan Lihat di Riwayat menuju tab yang tepat', () => {
    const { t, navigation } = render(base);
    const press = (label) =>
      act(() => t.root.findAll((n) => typeof n.props.onPress === 'function' && collect(n.children).join(' ').includes(label))[0].props.onPress());
    press('Selesai');
    expect(navigation.navigate).toHaveBeenLastCalledWith('Tabs', { screen: 'Jadwal' });
    press('Lihat di Riwayat');
    expect(navigation.navigate).toHaveBeenLastCalledWith('Tabs', { screen: 'Riwayat' });
    act(() => t.unmount());
  });
});
