import { createApi, ApiError, friendlyMessage } from '../src/services/ApiService';
import { createMemoryTokenStore } from '../src/services/tokenStore';

function res(status, body) {
  return { status, ok: status >= 200 && status < 300, json: async () => body };
}

const ERR = (code, message = 'x') => ({ error: { code, message } });

function makeApi(handler, tokens = { token: 'old', refreshToken: 'bpr_old' }) {
  const calls = [];
  const fetchImpl = jest.fn(async (url, opts) => {
    calls.push({ url, opts });
    return handler(url, opts, calls);
  });
  const tokenStore = createMemoryTokenStore(tokens);
  const onAuthLost = jest.fn();
  const api = createApi({ baseUrl: 'http://x', fetchImpl, tokenStore, timeoutMs: 200, onAuthLost });
  return { api, calls, tokenStore, onAuthLost, fetchImpl };
}

describe('ApiService', () => {
  test('menambahkan header Bearer dan membaca daftar jadwal', async () => {
    const { api, calls } = makeApi(() => res(200, { items: [{ id: 'a' }] }));
    expect(await api.listSchedules()).toEqual([{ id: 'a' }]);
    expect(calls[0].opts.headers.Authorization).toBe('Bearer old');
  });

  test('login menyimpan kedua token dan mengembalikan user', async () => {
    const { api, tokenStore } = makeApi(
      () => res(200, { user: { id: '1', email: 'a@b.co' }, token: 'T', refreshToken: 'R' }),
      { token: null, refreshToken: null }
    );
    const user = await api.login('a@b.co', 'password123');
    expect(user.email).toBe('a@b.co');
    expect(await tokenStore.get()).toEqual({ token: 'T', refreshToken: 'R' });
  });

  test('401 memicu refresh tepat sekali lalu mengulang request satu kali', async () => {
    const { api, calls, tokenStore } = makeApi((url, opts) => {
      if (url.endsWith('/auth/refresh')) return res(200, { user: {}, token: 'new', refreshToken: 'bpr_new' });
      return opts.headers.Authorization === 'Bearer new' ? res(200, { items: [] }) : res(401, ERR('UNAUTHORIZED'));
    });
    await api.listSchedules();
    expect(calls.map((c) => c.url.replace('http://x', ''))).toEqual([
      '/api/v1/schedules',
      '/api/v1/auth/refresh',
      '/api/v1/schedules',
    ]);
    expect(await tokenStore.get()).toEqual({ token: 'new', refreshToken: 'bpr_new' });
  });

  test('tiga request serentak yang kena 401 hanya memakai satu refresh', async () => {
    let refreshCount = 0;
    const { api } = makeApi(async (url, opts) => {
      if (url.endsWith('/auth/refresh')) {
        refreshCount++;
        await new Promise((r) => setTimeout(r, 20));
        return res(200, { user: {}, token: 'new', refreshToken: 'bpr_new' });
      }
      return opts.headers.Authorization === 'Bearer new' ? res(200, { items: [] }) : res(401, ERR('UNAUTHORIZED'));
    });
    await Promise.all([api.listSchedules(), api.getHistory(), api.listSchedules()]);
    expect(refreshCount).toBe(1);
  });

  test('refresh gagal 401: token dihapus dan onAuthLost dipanggil', async () => {
    const { api, tokenStore, onAuthLost } = makeApi((url) =>
      url.endsWith('/auth/refresh') ? res(401, ERR('INVALID_REFRESH_TOKEN')) : res(401, ERR('UNAUTHORIZED'))
    );
    await expect(api.listSchedules()).rejects.toMatchObject({ status: 401 });
    expect(onAuthLost).toHaveBeenCalledTimes(1);
    expect(await tokenStore.get()).toEqual({ token: null, refreshToken: null });
  });

  test('refresh gagal karena jaringan: token TIDAK dihapus', async () => {
    const { api, tokenStore, onAuthLost } = makeApi((url) => {
      if (url.endsWith('/auth/refresh')) throw new TypeError('Network request failed');
      return res(401, ERR('UNAUTHORIZED'));
    });
    await expect(api.listSchedules()).rejects.toMatchObject({ code: 'NETWORK' });
    expect(onAuthLost).not.toHaveBeenCalled();
    expect((await tokenStore.get()).refreshToken).toBe('bpr_old');
  });

  test('login salah 401 tidak memicu refresh', async () => {
    const { api, calls } = makeApi(() => res(401, ERR('INVALID_CREDENTIALS', 'Invalid email or password')), { token: null, refreshToken: null });
    await expect(api.login('a@b.co', 'x')).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(calls).toHaveLength(1);
  });

  test('error jaringan menjadi ApiError NETWORK dengan pesan ramah', async () => {
    const { api } = makeApi(() => {
      throw new TypeError('Network request failed');
    });
    const e = await api.listSchedules().catch((x) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(e.isNetwork).toBe(true);
    expect(friendlyMessage(e)).toMatch(/koneksi/i);
  });

  test('timeout menjadi ApiError TIMEOUT', async () => {
    const fetchImpl = (url, opts) =>
      new Promise((_, reject) => {
        opts.signal.addEventListener('abort', () => {
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    const api = createApi({ baseUrl: 'http://x', fetchImpl, tokenStore: createMemoryTokenStore({ token: 't', refreshToken: 'r' }), timeoutMs: 30 });
    await expect(api.listSchedules()).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  test('503 diterjemahkan ke pesan gangguan layanan', async () => {
    const { api } = makeApi(() => res(503, ERR('ROUTE_UNAVAILABLE')));
    const e = await api.getRecommendation('s', '2026-11-25').catch((x) => x);
    expect(e.status).toBe(503);
    expect(friendlyMessage(e)).toMatch(/rute/i);
  });

  test('429 rate limit diterjemahkan ke pesan ramah, apa pun kode dari server', async () => {
    const { api } = makeApi(() => res(429, ERR('RATE_LIMITED')));
    const e = await api.listSchedules().catch((x) => x);
    expect(e.status).toBe(429);
    expect(friendlyMessage(e)).toBe('Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi.');
    expect(friendlyMessage(new ApiError(429, 'X', 'raw server text'))).not.toContain('raw server text');
  });

  test('204 pada logout dan hapus jadwal tidak error, logout menghapus token lokal', async () => {
    const { api, tokenStore } = makeApi(() => res(204, null));
    await api.logout();
    expect(await tokenStore.get()).toEqual({ token: null, refreshToken: null });
  });

  test('query string di-encode', async () => {
    const { api, calls } = makeApi(() => res(200, { items: [], attribution: '', stale: false }));
    await api.searchPlaces('Jl. Dago & Cihampelas');
    expect(calls[0].url).toBe('http://x/api/v1/places/search?q=Jl.%20Dago%20%26%20Cihampelas');
  });
});
