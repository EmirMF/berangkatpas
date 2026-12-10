import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'bp.jelajah.cache.v1';

export async function saveJelajahCache(items) {
  if (!Array.isArray(items) || items.length === 0) return;
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify({ items, savedAt: new Date().toISOString() }));
  } catch {}
}

export async function loadJelajahCache() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.items) ? parsed : null;
  } catch {
    return null;
  }
}
