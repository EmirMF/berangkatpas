jest.mock('expo-location', () => ({
  getForegroundPermissionsAsync: jest.fn(),
  requestForegroundPermissionsAsync: jest.fn(),
  watchPositionAsync: jest.fn(),
  Accuracy: { Balanced: 3 },
}));

import { AppState } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import * as Location from 'expo-location';
import useAutoArrival from '../src/hooks/useAutoArrival';

const dest = { lat: -6.9, lng: 107.6 };
const near = { coords: { latitude: -6.9, longitude: 107.6, accuracy: 10 } };
const far = { coords: { latitude: -6.9 + 0.01, longitude: 107.6, accuracy: 10 } };
const blurry = { coords: { latitude: -6.9 + 0.01, longitude: 107.6, accuracy: 500 } };

let push;
let remove;
function Probe(props) {
  useAutoArrival(props);
  return null;
}

async function mount(props) {
  let t;
  await act(async () => {
    t = renderer.create(<Probe {...props} />);
  });
  return t;
}
const update = (t, props) => act(async () => t.update(<Probe {...props} />));
const fixAt = (f) => act(async () => push(f));

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'] });
  remove = jest.fn();
  push = null;
  Location.getForegroundPermissionsAsync.mockResolvedValue({ granted: true });
  Location.watchPositionAsync.mockImplementation(async (opts, cb) => {
    push = cb;
    return { remove };
  });
});
afterEach(() => jest.useRealTimers());

describe('useAutoArrival', () => {
  test('berada di sekitar tujuan 30 detik memicu onArrive sekali, dengan waktu kedatangan pertama', async () => {
    const onArrive = jest.fn();
    const t = await mount({ enabled: true, destination: dest, onArrive });
    expect(Location.watchPositionAsync).toHaveBeenCalledWith(expect.objectContaining({ timeInterval: 3000 }), expect.any(Function));
    await fixAt(near);
    act(() => jest.advanceTimersByTime(29000));
    expect(onArrive).not.toHaveBeenCalled();
    await fixAt(near);
    act(() => jest.advanceTimersByTime(1000));
    expect(onArrive).toHaveBeenCalledTimes(1);
    expect(onArrive.mock.calls[0][0].detectedAt).toBeInstanceOf(Date);
    expect(remove).toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(60000));
    expect(onArrive).toHaveBeenCalledTimes(1);
    act(() => t.unmount());
  });

  test('keluar dari area sebelum 30 detik membatalkan hitungan dan mulai dari awal', async () => {
    const onArrive = jest.fn();
    const t = await mount({ enabled: true, destination: dest, onArrive });
    await fixAt(near);
    act(() => jest.advanceTimersByTime(20000));
    await fixAt(far);
    act(() => jest.advanceTimersByTime(20000));
    expect(onArrive).not.toHaveBeenCalled();
    await fixAt(near);
    act(() => jest.advanceTimersByTime(29999));
    expect(onArrive).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(1));
    expect(onArrive).toHaveBeenCalledTimes(1);
    act(() => t.unmount());
  });

  test('lokasi kurang akurat tidak mereset hitungan dan tidak memicu', async () => {
    const onArrive = jest.fn();
    const t = await mount({ enabled: true, destination: dest, onArrive });
    await fixAt(near);
    act(() => jest.advanceTimersByTime(15000));
    await fixAt(blurry);
    act(() => jest.advanceTimersByTime(15000));
    expect(onArrive).toHaveBeenCalledTimes(1);
    act(() => t.unmount());
  });

  test('hanya lokasi kabur: tidak pernah memicu', async () => {
    const onArrive = jest.fn();
    const t = await mount({ enabled: true, destination: dest, onArrive });
    await fixAt(blurry);
    act(() => jest.advanceTimersByTime(120000));
    expect(onArrive).not.toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('tanpa izin lokasi tidak memantau dan tidak meminta izin', async () => {
    Location.getForegroundPermissionsAsync.mockResolvedValue({ granted: false });
    const onArrive = jest.fn();
    const t = await mount({ enabled: true, destination: dest, onArrive });
    expect(Location.watchPositionAsync).not.toHaveBeenCalled();
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('tidak aktif atau tujuan tidak valid: tidak memantau', async () => {
    const onArrive = jest.fn();
    const t = await mount({ enabled: false, destination: dest, onArrive });
    expect(Location.watchPositionAsync).not.toHaveBeenCalled();
    await update(t, { enabled: true, destination: null, onArrive });
    expect(Location.watchPositionAsync).not.toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('dimatikan saat hitungan berjalan: pantauan dihentikan dan tidak memicu', async () => {
    const onArrive = jest.fn();
    const t = await mount({ enabled: true, destination: dest, onArrive });
    await fixAt(near);
    act(() => jest.advanceTimersByTime(10000));
    await update(t, { enabled: false, destination: dest, onArrive });
    expect(remove).toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(60000));
    expect(onArrive).not.toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('aplikasi ke latar belakang menghentikan pantauan, kembali aktif memulai lagi', async () => {
    let listener;
    const original = AppState.addEventListener;
    AppState.addEventListener = jest.fn((type, cb) => {
      listener = cb;
      return { remove: jest.fn() };
    });
    const onArrive = jest.fn();
    const t = await mount({ enabled: true, destination: dest, onArrive });
    expect(Location.watchPositionAsync).toHaveBeenCalledTimes(1);
    await act(async () => listener('background'));
    expect(remove).toHaveBeenCalledTimes(1);
    await act(async () => listener('active'));
    expect(Location.watchPositionAsync).toHaveBeenCalledTimes(2);
    act(() => t.unmount());
    AppState.addEventListener = original;
  });

  test('kegagalan membaca lokasi tidak melempar galat', async () => {
    Location.watchPositionAsync.mockRejectedValue(new Error('gps mati'));
    const t = await mount({ enabled: true, destination: dest, onArrive: jest.fn() });
    act(() => t.unmount());
  });
});
