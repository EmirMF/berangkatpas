jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearCache, loadCache, saveCache } from '../src/services/cache';
import {
  DEFAULT_PROFILE,
  NAME_MAX,
  cleanName,
  getProfile,
  initialOf,
  normalizeProfile,
  saveProfile,
} from '../src/services/profileStore';

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.restoreAllMocks();
});

describe('cache jadwal', () => {
  test('menyimpan dengan cap waktu lalu memuat kembali', async () => {
    await saveCache({ items: [{ id: 'a' }] });
    const data = await loadCache();
    expect(data.items).toEqual([{ id: 'a' }]);
    expect(typeof data.savedAt).toBe('string');
  });

  test('kosong mengembalikan null, dan clear menghapus', async () => {
    expect(await loadCache()).toBeNull();
    await saveCache({ items: [] });
    await clearCache();
    expect(await loadCache()).toBeNull();
  });

  test('penyimpanan yang gagal tidak melempar galat', async () => {
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('penuh'));
    await expect(saveCache({ items: [] })).resolves.toBeUndefined();
    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('rusak'));
    await expect(loadCache()).resolves.toBeNull();
  });

  test('isi rusak (bukan JSON) dibaca sebagai tidak ada cache', async () => {
    await AsyncStorage.setItem('bp.jadwal.cache.v1', '{rusak');
    expect(await loadCache()).toBeNull();
  });
});

describe('profil per akun', () => {
  test('tanpa kunci akun mengembalikan profil bawaan dan tidak menyimpan', async () => {
    expect(await getProfile('')).toEqual(DEFAULT_PROFILE);
    await saveProfile('', { name: 'Budi' });
    expect(await AsyncStorage.getAllKeys()).toEqual([]);
  });

  test('menyimpan dan membaca per akun secara terpisah', async () => {
    await saveProfile('a@x.co', { name: 'Ani', defaultMode: 'car', defaultPrepMinutes: 20 });
    await saveProfile('b@x.co', { name: 'Budi', defaultMode: 'walk', defaultPrepMinutes: 5 });
    expect((await getProfile('a@x.co')).name).toBe('Ani');
    expect((await getProfile('b@x.co')).defaultMode).toBe('walk');
  });

  test('normalisasi menolak moda dan menit yang tidak valid', () => {
    expect(normalizeProfile({ defaultMode: 'pesawat', defaultPrepMinutes: 121 })).toEqual({
      name: '',
      defaultMode: DEFAULT_PROFILE.defaultMode,
      defaultPrepMinutes: DEFAULT_PROFILE.defaultPrepMinutes,
    });
    expect(normalizeProfile({ defaultPrepMinutes: 1.5 }).defaultPrepMinutes).toBe(DEFAULT_PROFILE.defaultPrepMinutes);
    expect(normalizeProfile({ defaultPrepMinutes: 0 }).defaultPrepMinutes).toBe(0);
    expect(normalizeProfile(null)).toEqual(DEFAULT_PROFILE);
  });

  test('nama dirapikan dan dipotong sesuai batas', () => {
    expect(cleanName('  Ani    Putri  ')).toBe('Ani Putri');
    expect(cleanName('x'.repeat(100))).toHaveLength(NAME_MAX);
    expect(cleanName(undefined)).toBe('');
  });

  test('inisial memakai nama, lalu email, lalu tanda tanya', () => {
    expect(initialOf('ani', 'z@x.co')).toBe('A');
    expect(initialOf('', 'zed@x.co')).toBe('Z');
    expect(initialOf('', '')).toBe('?');
  });

  test('isi profil rusak jatuh ke bawaan', async () => {
    await AsyncStorage.setItem('bp.profile.v1.a@x.co', '{rusak');
    expect(await getProfile('a@x.co')).toEqual(DEFAULT_PROFILE);
  });
});
