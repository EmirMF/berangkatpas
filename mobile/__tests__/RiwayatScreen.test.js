jest.mock('../src/components/Icon', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }) => children }));
jest.mock('@react-navigation/native', () => {
  const React = require('react');
  return { useFocusEffect: (cb) => React.useEffect(cb, [cb]) };
});
jest.mock('../src/services/tripStore', () => ({
  getTrip: jest.fn(async () => null),
  getPending: jest.fn(async () => []),
  removePending: jest.fn(async () => {}),
}));
jest.mock('../src/services/ApiService', () => ({
  api: { getHistory: jest.fn(), listSchedules: jest.fn(async () => [{ id: 's1', title: 'Kuliah pagi', mode: 'walk' }]), sendFeedback: jest.fn() },
  friendlyMessage: (e) => e.message,
}));

import renderer, { act } from 'react-test-renderer';
import RiwayatScreen from '../src/screens/RiwayatScreen';
import { api } from '../src/services/ApiService';
import { getPending, getTrip } from '../src/services/tripStore';
import { toIsoWithOffset } from '../src/utils/time';

function collect(node, out = []) {
  if (node == null) return out;
  if (typeof node === 'string') out.push(node);
  else if (Array.isArray(node)) node.forEach((n) => collect(n, out));
  else collect(node.children, out);
  return out;
}

async function render() {
  let t;
  await act(async () => {
    t = renderer.create(<RiwayatScreen />);
  });
  const text = collect(t.toJSON()).join(' ');
  act(() => t.unmount());
  return text;
}

const at = (min) => toIsoWithOffset(new Date(Date.now() + min * 60000));
const item = (id, depart, arrive, extra = {}) => ({
  id,
  scheduleId: 's1',
  occurrenceDate: depart.slice(0, 10),
  departAt: depart,
  arrivalAt: arrive,
  ...extra,
});

describe('RiwayatScreen', () => {
  test('hanya perjalanan selesai dan belum dikonfirmasi; yang akan datang dan yang masih bisa dimulai tidak ditampilkan', async () => {
    api.getHistory.mockResolvedValue([
      item('future', at(60 * 24), at(60 * 24 + 25)),
      item('ready', at(-3), at(22)),
      item('done', at(-300), at(-275), { feedback: { deltaMinutes: -4, bufferAfter: 8 } }),
      item('missed', at(-200), at(-175)),
    ]);
    const out = await render();
    expect(out).toMatch(/cadangan\s+8\s+menit/);
    expect(out).toContain('Belum dikonfirmasi');
    expect(out).not.toContain('Akan datang');
    expect(out.indexOf('Belum dikonfirmasi')).toBeLessThan(out.indexOf('Selesai'));
    expect(out).not.toContain('Belum waktunya berangkat');
    expect((out.match(/Kuliah pagi/g) || []).length).toBe(2);
  });

  test('belum dikonfirmasi diambil dari riwayat server walau antrean lokal kosong (akun di HP baru)', async () => {
    api.getHistory.mockResolvedValue([item('x', at(-200), at(-175))]);
    getPending.mockResolvedValueOnce([]);
    const out = await render();
    expect(out).toContain('Belum dikonfirmasi');
    expect(out).toContain('Isi jam tiba');
  });

  test('perjalanan yang masih berjalan tidak tampil di riwayat', async () => {
    api.getHistory.mockResolvedValue([item('run', at(-30), at(20))]);
    getTrip.mockResolvedValueOnce({ scheduleId: 's1', date: at(-30).slice(0, 10) });
    const out = await render();
    expect(out).not.toContain('Isi jam tiba');
  });

  test('kosong bila semua perjalanan masih akan datang', async () => {
    api.getHistory.mockResolvedValue([item('future', at(60 * 24), at(60 * 24 + 25))]);
    const out = await render();
    expect(out).toContain('Belum ada riwayat');
  });

  test('belum dikonfirmasi yang lewat 24 jam disembunyikan dan antrean lokal lamanya dibersihkan', async () => {
    const { removePending } = require('../src/services/tripStore');
    removePending.mockClear();
    const oldDepart = at(-60 * 24 * 13);
    const oldArrive = at(-60 * 24 * 13 + 25);
    api.getHistory.mockResolvedValue([
      item('old', oldDepart, oldArrive),
      item('recent', at(-200), at(-175)),
      item('old-done', oldDepart, oldArrive, { feedback: { deltaMinutes: -2, bufferAfter: 9 } }),
    ]);
    getPending.mockResolvedValueOnce([
      { scheduleId: 's1', date: oldDepart.slice(0, 10), suggestedArrivedAt: oldArrive },
    ]);
    const out = await render();
    expect((out.match(/Kuliah pagi/g) || []).length).toBe(2);
    expect(out).toContain('Belum dikonfirmasi');
    expect(removePending).toHaveBeenCalledWith('s1', oldDepart.slice(0, 10));
  });
});
