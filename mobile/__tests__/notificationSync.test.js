jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('expo', () => ({ ...jest.requireActual('expo'), isRunningInExpoGo: () => false }));
jest.mock('expo-notifications', () => ({
  AndroidImportance: { HIGH: 4 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  cancelAllScheduledNotificationsAsync: jest.fn(async () => {}),
  cancelScheduledNotificationAsync: jest.fn(async () => {}),
  getPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  requestPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  scheduleNotificationAsync: jest.fn(async () => `id-${Math.random()}`),
  setNotificationChannelAsync: jest.fn(async () => {}),
  setNotificationHandler: jest.fn(),
}));

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as N from 'expo-notifications';
import { cancelNotification, clearAllReminders, scheduleArrivalPrompt, syncReminders } from '../src/services/notificationSync';

const future = (mins) => new Date(Date.now() + mins * 60000).toISOString();

function manifest(extra = {}) {
  return {
    items: [
      {
        reminderKey: 's1:2099-01-01',
        scheduleId: 's1',
        occurrenceDate: '2099-01-01',
        title: 'Kuliah',
        revision: 'r1',
        recommendation: {
          departAt: future(120),
          navigationUrl: null,
          reminderEvents: [
            { at: future(60), kinds: ['prepare'] },
            { at: future(120), kinds: ['depart'] },
          ],
        },
      },
    ],
    errors: [],
    ...extra,
  };
}

const makeApi = (m) => ({ getManifest: jest.fn(async () => m) });

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  N.getPermissionsAsync.mockResolvedValue({ status: 'granted' });
  N.requestPermissionsAsync.mockResolvedValue({ status: 'granted' });
  N.scheduleNotificationAsync.mockImplementation(async () => `id-${Math.random()}`);
});

describe('syncReminders', () => {
  test('menjadwalkan notifikasi lokal dan menyimpan catatan revisi', async () => {
    const result = await syncReminders(makeApi(manifest()));
    expect(result.granted).toBe(true);
    expect(result.scheduled).toBe(2);
    expect(N.scheduleNotificationAsync).toHaveBeenCalledTimes(2);
    const store = JSON.parse(await AsyncStorage.getItem('bp_reminder_store_v1'));
    expect(store['s1:2099-01-01'].revision).toBe('r1');
    expect(store['s1:2099-01-01'].ids).toHaveLength(2);
  });

  test('sinkron ulang dengan revisi sama tidak menjadwalkan ganda', async () => {
    const api = makeApi(manifest());
    await syncReminders(api);
    N.scheduleNotificationAsync.mockClear();
    const again = await syncReminders(api);
    expect(N.scheduleNotificationAsync).not.toHaveBeenCalled();
    expect(again.scheduled).toBe(0);
  });

  test('revisi berubah membatalkan notifikasi lama dan menjadwalkan ulang', async () => {
    await syncReminders(makeApi(manifest()));
    const changed = manifest();
    changed.items[0].revision = 'r2';
    await syncReminders(makeApi(changed));
    expect(N.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(2);
    const store = JSON.parse(await AsyncStorage.getItem('bp_reminder_store_v1'));
    expect(store['s1:2099-01-01'].revision).toBe('r2');
  });

  test('izin ditolak: tidak menjadwalkan dan melaporkan granted false', async () => {
    N.getPermissionsAsync.mockResolvedValue({ status: 'denied' });
    N.requestPermissionsAsync.mockResolvedValue({ status: 'denied' });
    const result = await syncReminders(makeApi(manifest()));
    expect(result).toMatchObject({ granted: false, scheduled: 0 });
    expect(N.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  test('seluruh penjadwalan gagal: melempar galat yang ramah', async () => {
    N.scheduleNotificationAsync.mockRejectedValue(new Error('gagal'));
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(syncReminders(makeApi(manifest()))).rejects.toMatchObject({ code: 'NOTIFICATION_SCHEDULE_FAILED' });
  });

  test('sebagian gagal: tetap lanjut dan revisi yang gagal tidak dianggap tersimpan', async () => {
    N.scheduleNotificationAsync.mockResolvedValueOnce('id-ok').mockRejectedValueOnce(new Error('gagal'));
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    const result = await syncReminders(makeApi(manifest()));
    expect(result.scheduled).toBe(1);
    expect(result.hasErrors).toBe(true);
    const store = JSON.parse(await AsyncStorage.getItem('bp_reminder_store_v1'));
    expect(store['s1:2099-01-01'].revision).toBeNull();
  });

  test('panggilan serentak berbagi satu proses sinkron', async () => {
    const api = makeApi(manifest());
    const [a, b] = await Promise.all([syncReminders(api), syncReminders(api)]);
    expect(api.getManifest).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
  });

  test('server gagal: galat diteruskan dan proses berikutnya tetap bisa jalan', async () => {
    const bad = { getManifest: jest.fn(async () => { throw new Error('mati'); }) };
    await expect(syncReminders(bad)).rejects.toThrow('mati');
    await expect(syncReminders(makeApi(manifest()))).resolves.toMatchObject({ granted: true });
  });
});

describe('clearAllReminders, scheduleArrivalPrompt, cancelNotification', () => {
  test('clearAllReminders membatalkan semua dan mengosongkan catatan', async () => {
    await syncReminders(makeApi(manifest()));
    await clearAllReminders();
    expect(N.cancelAllScheduledNotificationsAsync).toHaveBeenCalled();
    expect(JSON.parse(await AsyncStorage.getItem('bp_reminder_store_v1'))).toEqual({});
  });

  test('clearAllReminders tetap mengosongkan catatan walau pembatalan gagal', async () => {
    await syncReminders(makeApi(manifest()));
    N.cancelAllScheduledNotificationsAsync.mockRejectedValueOnce(new Error('gagal'));
    await clearAllReminders();
    expect(JSON.parse(await AsyncStorage.getItem('bp_reminder_store_v1'))).toEqual({});
  });

  test('pengingat "Sudah sampai" dijadwalkan bila izin ada, dan null bila tidak', async () => {
    const id = await scheduleArrivalPrompt(future(30), 'Kuliah');
    expect(typeof id).toBe('string');
    N.getPermissionsAsync.mockResolvedValue({ status: 'denied' });
    expect(await scheduleArrivalPrompt(future(30), 'Kuliah')).toBeNull();
    expect(N.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  test('pengingat tiba yang gagal dijadwalkan mengembalikan null tanpa melempar', async () => {
    N.scheduleNotificationAsync.mockRejectedValueOnce(new Error('gagal'));
    expect(await scheduleArrivalPrompt(future(30), 'Kuliah')).toBeNull();
  });

  test('cancelNotification mengabaikan id kosong dan galat', async () => {
    await cancelNotification(null);
    expect(N.cancelScheduledNotificationAsync).not.toHaveBeenCalled();
    N.cancelScheduledNotificationAsync.mockRejectedValueOnce(new Error('x'));
    await expect(cancelNotification('abc')).resolves.toBeUndefined();
  });
});
