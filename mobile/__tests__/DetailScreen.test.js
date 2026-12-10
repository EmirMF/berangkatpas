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
jest.mock('../src/services/notificationSync', () => ({ syncReminders: jest.fn(async () => {}) }));
jest.mock('../src/services/tripStore', () => ({ getTrip: jest.fn(async () => null) }));
jest.mock('../src/services/ApiService', () => ({
  api: {
    getRecommendation: jest.fn(),
    getModeComparison: jest.fn(),
    getAreaContext: jest.fn(),
    listCulinaryPlaces: jest.fn(),
  },
  friendlyMessage: (e) => e.message,
}));

import renderer, { act } from 'react-test-renderer';
import DetailScreen from '../src/screens/DetailScreen';
import { api } from '../src/services/ApiService';

const rec = {
  mode: 'walk',
  occurrenceDate: '2026-12-10',
  departAt: '2026-12-10T14:42:00.000Z',
  totalMinutes: 18,
  preparationMinutes: 15,
  reasons: { routeMinutes: 9, weatherMinutes: 0, bufferMinutes: 9 },
  rainProbability: null,
  source: {},
};
const schedule = { id: 's1', title: 'Rooftop Es Krim Senja', destination: { label: 'Rooftop Es Krim Senja', lat: -6.8915, lng: 107.6107 }, origin: { lat: -6.9, lng: 107.6 } };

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
    t = renderer.create(<DetailScreen navigation={navigation} route={{ params: { scheduleId: 's1', date: '2026-12-10', title: schedule.title, schedule } }} />);
  });
  await act(async () => {});
  return t;
}

beforeEach(() => {
  jest.clearAllMocks();
  api.getRecommendation.mockResolvedValue(rec);
  api.getModeComparison.mockResolvedValue({ options: [{ mode: 'walk', totalMinutes: 18, departAt: rec.departAt }, { mode: 'car', totalMinutes: 11, departAt: rec.departAt }] });
  api.getAreaContext.mockResolvedValue({ walkability: { score: 64, label: 'Layak' }, sources: {} });
});

describe('DetailScreen: tujuan ada di CuliNear', () => {
  test('lokasi persis tempat CuliNear menampilkan baris dengan tombol lihat detail', async () => {
    api.listCulinaryPlaces.mockResolvedValue({ items: [{ id: 'p9', nama: 'Rooftop Es Krim Senja', lat: -6.89151, lng: 107.61072 }] });
    const navigation = { navigate: jest.fn(), goBack: jest.fn() };
    const t = await mount(navigation);
    expect(texts(t.toJSON()).join(' ')).toContain('ADA DI CULINEAR');
    act(() => t.root.findByProps({ accessibilityLabel: 'Lihat detail di CuliNear' }).props.onPress());
    expect(navigation.navigate).toHaveBeenCalledWith('KulinerDetail', { placeId: 'p9', title: 'Rooftop Es Krim Senja' });
    act(() => t.unmount());
  });

  test('tidak ada tempat CuliNear di dekat tujuan: tidak ada baris', async () => {
    api.listCulinaryPlaces.mockResolvedValue({ items: [{ id: 'p1', nama: 'Warung Jauh', lat: -6.95, lng: 107.7 }] });
    const t = await mount();
    expect(texts(t.toJSON()).join(' ')).not.toContain('ADA DI CULINEAR');
    act(() => t.unmount());
  });

  test('CuliNear mati: baris tidak muncul dan detail jadwal tetap utuh', async () => {
    api.listCulinaryPlaces.mockRejectedValue(new Error('down'));
    const t = await mount();
    const out = texts(t.toJSON()).join(' ');
    expect(out).not.toContain('ADA DI CULINEAR');
    expect(out).toContain('Kelayakan trotoar');
    act(() => t.unmount());
  });

  test('label moda jalan memakai "Jalan" bukan "Jalan kaki"', async () => {
    api.listCulinaryPlaces.mockResolvedValue({ items: [] });
    const t = await mount();
    const out = texts(t.toJSON()).join(' ');
    expect(out).toContain('Jalan');
    expect(out).not.toContain('Jalan kaki');
    act(() => t.unmount());
  });
});
