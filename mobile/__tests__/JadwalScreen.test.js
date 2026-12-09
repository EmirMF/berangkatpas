jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('../src/components/Icon', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }) => children }));
jest.mock('@react-navigation/native', () => {
  const React = require('react');
  return { useFocusEffect: (cb) => React.useEffect(cb, [cb]) };
});
jest.mock('../src/services/notificationSync', () => ({ syncReminders: jest.fn(async () => ({ granted: true, dropped: 0, scheduled: 1 })) }));
jest.mock('../src/services/cache', () => ({ saveCache: jest.fn(), loadCache: jest.fn(async () => null), clearCache: jest.fn() }));
jest.mock('../src/services/ApiService', () => ({
  api: { listSchedules: jest.fn(), getManifest: jest.fn() },
  friendlyMessage: (e) => e.message,
}));

import renderer, { act } from 'react-test-renderer';
import JadwalScreen from '../src/screens/JadwalScreen';
import { api } from '../src/services/ApiService';
import { loadCache } from '../src/services/cache';

const schedule = {
  id: 's1',
  active: true,
  title: 'Kuliah pagi',
  mode: 'motorcycle',
  arrivalTime: '08:00',
  weekdays: [1, 2, 3, 4, 5],
  origin: { label: 'Rumah', lat: -6.9, lng: 107.6 },
  destination: { label: 'Kampus ITB', lat: -6.89, lng: 107.61 },
};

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
    t = renderer.create(<JadwalScreen navigation={{ navigate: jest.fn() }} />);
  });
  const text = collect(t.toJSON()).join(' ');
  act(() => t.unmount());
  return text;
}

describe('JadwalScreen', () => {
  test('kosong: menampilkan ajakan menambah jadwal', async () => {
    api.listSchedules.mockResolvedValue([]);
    const out = await render();
    expect(out).toContain('Belum ada jadwal');
    expect(out).toContain('Tambah jadwal');
  });

  test('ada data: hero memuat jam berangkat berikutnya', async () => {
    api.listSchedules.mockResolvedValue([schedule]);
    api.getManifest.mockResolvedValue({
      items: [{ scheduleId: 's1', occurrenceDate: '2099-01-05', recommendation: { departAt: '2099-01-05T07:32:00+07:00' } }],
      errors: [],
    });
    const out = await render();
    expect(out).toContain('Berikutnya');
    expect(out).toContain('07:32');
    expect(out).toContain('Kuliah pagi');
  });

  test('server mati tanpa cache: tampil state galat dengan Coba lagi', async () => {
    api.listSchedules.mockRejectedValue(new Error('Server tidak dapat dihubungi'));
    const out = await render();
    expect(out).toContain('Tidak terhubung');
    expect(out).toContain('Coba lagi');
  });

  test('server mati dengan cache: data lama tetap tampil beserta banner', async () => {
    api.listSchedules.mockRejectedValue(new Error('Server tidak dapat dihubungi'));
    loadCache.mockResolvedValueOnce({
      schedules: [schedule],
      manifest: { items: [{ scheduleId: 's1', occurrenceDate: '2099-01-05', recommendation: { departAt: '2099-01-05T07:32:00+07:00' } }], errors: [] },
      savedAt: '2026-11-23T02:12:00.000Z',
    });
    const out = await render();
    expect(out).toContain('Tidak terhubung ke server');
    expect(out).toContain('Menampilkan data terakhir, pukul 09:12');
    expect(out).toContain('07:32');
  });
});
