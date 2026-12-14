jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('../src/services/notificationSync', () => ({ clearAllReminders: jest.fn(async () => {}) }));
jest.mock('../src/services/ApiService', () => {
  class ApiError extends Error {
    constructor(status, code, message) {
      super(message);
      this.status = status;
      this.code = code;
    }

    get isNetwork() {
      return this.code === 'NETWORK' || this.code === 'TIMEOUT';
    }
  }
  return {
    ApiError,
    api: {
      setAuthLostHandler: jest.fn(),
      hasSession: jest.fn(),
      me: jest.fn(),
      login: jest.fn(),
      register: jest.fn(),
      logout: jest.fn(),
    },
  };
});

import renderer, { act } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { api, ApiError } from '../src/services/ApiService';
import { clearAllReminders } from '../src/services/notificationSync';
import { saveCache, loadCache } from '../src/services/cache';

let latest;
function Probe() {
  latest = useAuth();
  return null;
}

async function mount() {
  let t;
  await act(async () => {
    t = renderer.create(
      <AuthProvider>
        <Probe />
      </AuthProvider>
    );
  });
  return t;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  latest = null;
});

describe('AuthProvider: memulihkan sesi saat aplikasi dibuka', () => {
  test('tanpa sesi tersimpan: signedOut dan server tidak dihubungi', async () => {
    api.hasSession.mockResolvedValue(false);
    const t = await mount();
    expect(latest.status).toBe('signedOut');
    expect(api.me).not.toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('sesi valid: signedIn dengan data pengguna dan disimpan untuk mode luring', async () => {
    api.hasSession.mockResolvedValue(true);
    api.me.mockResolvedValue({ id: 'u1', email: 'a@b.co' });
    const t = await mount();
    expect(latest.status).toBe('signedIn');
    expect(latest.user.email).toBe('a@b.co');
    expect(JSON.parse(await AsyncStorage.getItem('bp_cached_user')).email).toBe('a@b.co');
    act(() => t.unmount());
  });

  test('luring saat buka: tetap signedIn memakai pengguna tersimpan', async () => {
    await AsyncStorage.setItem('bp_cached_user', JSON.stringify({ id: 'u1', email: 'cache@b.co' }));
    api.hasSession.mockResolvedValue(true);
    api.me.mockRejectedValue(new ApiError(0, 'NETWORK', 'offline'));
    const t = await mount();
    expect(latest.status).toBe('signedIn');
    expect(latest.user.email).toBe('cache@b.co');
    act(() => t.unmount());
  });

  test('luring tanpa pengguna tersimpan: tetap masuk dengan email kosong, tidak crash', async () => {
    api.hasSession.mockResolvedValue(true);
    api.me.mockRejectedValue(new ApiError(0, 'TIMEOUT', 'lama'));
    const t = await mount();
    expect(latest.status).toBe('signedIn');
    expect(latest.user).toEqual({ email: '' });
    act(() => t.unmount());
  });

  test('401 atau galat server: kembali ke signedOut', async () => {
    api.hasSession.mockResolvedValue(true);
    api.me.mockRejectedValue(new ApiError(401, 'UNAUTHORIZED', 'x'));
    const t = await mount();
    expect(latest.status).toBe('signedOut');
    act(() => t.unmount());
  });
});

describe('AuthProvider: masuk, daftar, keluar', () => {
  beforeEach(() => {
    api.hasSession.mockResolvedValue(false);
  });

  test('login merapikan email (huruf kecil, tanpa spasi) dan mengubah status', async () => {
    api.login.mockResolvedValue({ id: 'u1', email: 'a@b.co' });
    const t = await mount();
    await act(async () => {
      await latest.login('  A@B.co ', 'password123');
    });
    expect(api.login).toHaveBeenCalledWith('a@b.co', 'password123');
    expect(latest.status).toBe('signedIn');
    act(() => t.unmount());
  });

  test('login gagal: galat diteruskan ke layar dan status tidak berubah', async () => {
    api.login.mockRejectedValue(new ApiError(401, 'INVALID_CREDENTIALS', 'salah'));
    const t = await mount();
    await act(async () => {
      await expect(latest.login('a@b.co', 'x')).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    });
    expect(latest.status).toBe('signedOut');
    act(() => t.unmount());
  });

  test('register mengubah status menjadi signedIn', async () => {
    api.register.mockResolvedValue({ id: 'u2', email: 'n@b.co' });
    const t = await mount();
    await act(async () => {
      await latest.register('N@b.co', 'password123');
    });
    expect(api.register).toHaveBeenCalledWith('n@b.co', 'password123');
    expect(latest.status).toBe('signedIn');
    act(() => t.unmount());
  });

  test('logout membersihkan cache, pengguna tersimpan, dan pengingat', async () => {
    api.login.mockResolvedValue({ id: 'u1', email: 'a@b.co' });
    api.logout.mockResolvedValue(undefined);
    const t = await mount();
    await act(async () => {
      await latest.login('a@b.co', 'password123');
    });
    await saveCache({ items: [{ id: 's' }] });
    await act(async () => {
      await latest.logout();
    });
    expect(latest.status).toBe('signedOut');
    expect(latest.user).toBeNull();
    expect(await loadCache()).toBeNull();
    expect(await AsyncStorage.getItem('bp_cached_user')).toBeNull();
    expect(clearAllReminders).toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('pengingat tetap dibersihkan walau penghapusan data pengguna gagal', async () => {
    api.login.mockResolvedValue({ id: 'u1', email: 'a@b.co' });
    api.logout.mockResolvedValue(undefined);
    const t = await mount();
    await act(async () => {
      await latest.login('a@b.co', 'password123');
    });
    jest.spyOn(AsyncStorage, 'removeItem').mockRejectedValueOnce(new Error('gagal'));
    await act(async () => {
      await latest.logout();
    });
    expect(clearAllReminders).toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('sesi hilang (refresh ditolak) memicu pembersihan yang sama', async () => {
    api.login.mockResolvedValue({ id: 'u1', email: 'a@b.co' });
    const t = await mount();
    await act(async () => {
      await latest.login('a@b.co', 'password123');
    });
    const handler = api.setAuthLostHandler.mock.calls.at(-1)[0];
    await act(async () => {
      handler();
      await Promise.resolve();
    });
    expect(latest.status).toBe('signedOut');
    expect(clearAllReminders).toHaveBeenCalled();
    act(() => t.unmount());
  });
});

describe('useAuth', () => {
  test('di luar AuthProvider melempar galat yang jelas', () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => {
      let t;
      act(() => {
        t = renderer.create(<Probe />);
      });
      t.unmount();
    }).toThrow('useAuth harus dipakai di dalam AuthProvider');
    spy.mockRestore();
  });
});
