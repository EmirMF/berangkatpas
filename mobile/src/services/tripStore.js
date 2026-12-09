import AsyncStorage from '@react-native-async-storage/async-storage';

const BASE = 'bp.trip.v2';
const PENDING_BASE = 'bp.trip.pending.v2';

let owner = '';

export function setTripOwner(id) {
  owner = String(id || '').trim().toLowerCase();
}

const keyOf = () => (owner ? `${BASE}.${owner}` : null);
const pendingKeyOf = () => (owner ? `${PENDING_BASE}.${owner}` : null);

export async function getTrip() {
  const key = keyOf();
  if (!key) return null;
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function saveTrip(trip) {
  const key = keyOf();
  if (!key) return;
  try {
    await AsyncStorage.setItem(key, JSON.stringify(trip));
  } catch {
    return;
  }
}

export async function clearTrip() {
  const key = keyOf();
  if (!key) return;
  try {
    await AsyncStorage.removeItem(key);
  } catch {
    return;
  }
}

export async function getPending() {
  const key = pendingKeyOf();
  if (!key) return [];
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function addPending(trip, suggestedArrivedAt) {
  const key = pendingKeyOf();
  if (!key) return;
  const list = (await getPending()).filter((x) => !(x.scheduleId === trip.scheduleId && x.date === trip.date));
  list.push({
    scheduleId: trip.scheduleId,
    date: trip.date,
    startedAt: trip.startedAt,
    departAt: trip.departAt,
    arrivalAt: trip.arrivalAt,
    suggestedArrivedAt: suggestedArrivedAt || trip.arrivalAt,
  });
  try {
    await AsyncStorage.setItem(key, JSON.stringify(list.slice(-30)));
  } catch {
    return;
  }
}

export async function removePending(scheduleId, date) {
  const key = pendingKeyOf();
  if (!key) return;
  const list = (await getPending()).filter((x) => !(x.scheduleId === scheduleId && x.date === date));
  try {
    await AsyncStorage.setItem(key, JSON.stringify(list));
  } catch {
    return;
  }
}
