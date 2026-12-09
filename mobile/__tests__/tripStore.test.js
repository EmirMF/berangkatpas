const mem = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (k) => (k in mem ? mem[k] : null)),
  setItem: jest.fn(async (k, v) => {
    mem[k] = v;
  }),
  removeItem: jest.fn(async (k) => {
    delete mem[k];
  }),
}));

import { addPending, clearTrip, getPending, getTrip, removePending, saveTrip, setTripOwner } from '../src/services/tripStore';

const trip = { scheduleId: 's1', date: '2026-11-24', startedAt: '2026-11-24T06:00:00+07:00', departAt: '2026-11-24T05:57:00+07:00', arrivalAt: '2026-11-24T06:55:00+07:00' };

describe('tripStore per akun', () => {
  beforeEach(() => {
    Object.keys(mem).forEach((k) => delete mem[k]);
    setTripOwner('');
  });

  test('tanpa pemilik: tidak membaca dan tidak menulis apa pun', async () => {
    await saveTrip(trip);
    await addPending(trip);
    expect(await getTrip()).toBeNull();
    expect(await getPending()).toEqual([]);
    expect(Object.keys(mem)).toHaveLength(0);
  });

  test('akun berbeda tidak saling melihat data', async () => {
    setTripOwner('a@itb.ac.id');
    await saveTrip(trip);
    await addPending(trip);
    setTripOwner('b@itb.ac.id');
    expect(await getTrip()).toBeNull();
    expect(await getPending()).toEqual([]);
  });

  test('akun yang sama tetap punya datanya setelah keluar dan masuk lagi', async () => {
    setTripOwner('a@itb.ac.id');
    await saveTrip(trip);
    await addPending(trip);
    setTripOwner('');
    setTripOwner('A@itb.ac.id');
    expect((await getTrip()).scheduleId).toBe('s1');
    expect(await getPending()).toHaveLength(1);
  });

  test('hapus trip dan antrean hanya memengaruhi akun aktif', async () => {
    setTripOwner('a@itb.ac.id');
    await saveTrip(trip);
    await addPending(trip);
    await clearTrip();
    await removePending('s1', '2026-11-24');
    expect(await getTrip()).toBeNull();
    expect(await getPending()).toEqual([]);
  });
});
