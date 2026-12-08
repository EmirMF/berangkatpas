import { Platform } from 'react-native';
import { isRunningInExpoGo } from 'expo';
import {
  AndroidImportance,
  SchedulableTriggerInputTypes,
  cancelAllScheduledNotificationsAsync,
  cancelScheduledNotificationAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  scheduleNotificationAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { planNotifications, applyPlanToStore } from './notificationPlanner';
import { SYNC_DAYS } from '../config';
import { ApiError } from './ApiService';

const STORE_KEY = 'bp_reminder_store_v1';
const CHANNEL_ID = 'berangkat';
// Expo Go's Android channel manager can reject channel creation (expo/expo#53907).
const useCustomChannel = Platform.OS === 'android' && !isRunningInExpoGo();

setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

let running = null;

async function readStore() {
  try {
    const raw = await AsyncStorage.getItem(STORE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

async function writeStore(value) {
  try {
    await AsyncStorage.setItem(STORE_KEY, JSON.stringify(value));
  } catch {
    return;
  }
}

export async function ensurePermission(ask = true) {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
    throw new ApiError(0, 'NOTIFICATIONS_UNSUPPORTED', 'Pengingat lokal tersedia di aplikasi Android dan iOS.');
  }
  if (useCustomChannel) {
    await setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Pengingat berangkat',
      importance: AndroidImportance.HIGH,
    });
  }
  let { status } = await getPermissionsAsync();
  if (status !== 'granted' && ask) {
    ({ status } = await requestPermissionsAsync());
  }
  return status === 'granted';
}

function dateTrigger(at) {
  const date = new Date(at);
  /** @type {import('expo-notifications').DateTriggerInput} */
  const base = { type: SchedulableTriggerInputTypes.DATE, date };
  return useCustomChannel ? { ...base, channelId: CHANNEL_ID } : base;
}

async function cancelIds(ids) {
  await Promise.all(
    (ids || []).map((id) => cancelScheduledNotificationAsync(id).catch(() => {}))
  );
}

async function runSync(api) {
  const manifest = await api.getManifest(SYNC_DAYS);
  let granted;
  try {
    granted = await ensurePermission(true);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    console.warn('Local notification setup failed', error);
    throw new ApiError(0, 'NOTIFICATION_SETUP_FAILED', 'Pengingat gagal disiapkan di perangkat ini. Coba buka ulang aplikasi.');
  }
  if (!granted) {
    return { granted: false, scheduled: 0, nextDepartAt: null, hasErrors: manifest.errors.length > 0 };
  }
  const stored = await readStore();
  const plan = planNotifications({ items: manifest.items, errors: manifest.errors, stored });

  for (const key of plan.cancelKeys) await cancelIds(stored[key]?.ids);

  const idsByKey = {};
  const revisionByKey = {};
  const failedKeys = new Set();
  for (const n of plan.schedule) {
    try {
      const id = await scheduleNotificationAsync({
        content: { title: n.title, body: n.body, data: n.data, sound: true },
        trigger: dateTrigger(n.at),
      });
      (idsByKey[n.reminderKey] = idsByKey[n.reminderKey] || []).push(id);
      revisionByKey[n.reminderKey] = n.revision;
    } catch (error) {
      if (!failedKeys.size) console.warn('Local notification scheduling failed', error);
      failedKeys.add(n.reminderKey);
    }
  }

  for (const key of failedKeys) revisionByKey[key] = null;
  await writeStore(applyPlanToStore(stored, plan, idsByKey, revisionByKey));
  const scheduled = Object.values(idsByKey).reduce((sum, ids) => sum + ids.length, 0);
  if (failedKeys.size && !scheduled) {
    throw new ApiError(0, 'NOTIFICATION_SCHEDULE_FAILED', 'Perangkat gagal menjadwalkan pengingat. Coba sinkronkan lagi.');
  }
  return {
    granted: true,
    scheduled,
    nextDepartAt: plan.nextDepartAt,
    hasErrors: plan.hasErrors || failedKeys.size > 0,
    dropped: plan.dropped,
  };
}

export function syncReminders(api) {
  if (!running) {
    running = runSync(api).finally(() => {
      running = null;
    });
  }
  return running;
}

export async function clearAllReminders() {
  try {
    await cancelAllScheduledNotificationsAsync();
  } catch {
    return;
  }
  await writeStore({});
}

export async function scheduleArrivalPrompt(at, title) {
  try {
    const granted = await ensurePermission(false);
    if (!granted) return null;
    return await scheduleNotificationAsync({
      content: {
        title: 'Sudah sampai?',
        body: `Buka BerangkatPas dan tekan "Sudah sampai" untuk ${title || 'perjalananmu'}.`,
        data: { type: 'arrival-prompt' },
        sound: true,
      },
      trigger: dateTrigger(at),
    });
  } catch {
    return null;
  }
}

export async function cancelNotification(id) {
  if (!id) return;
  try {
    await cancelScheduledNotificationAsync(id);
  } catch {
    return;
  }
}
