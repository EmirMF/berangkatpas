import { metersBetween } from './partner';

export const ARRIVAL_RADIUS_M = 100;
export const ARRIVAL_DWELL_MS = 30_000;
export const ARRIVAL_MAX_ACCURACY_M = 100;
export const ARRIVAL_UNDO_SECONDS = 8;

export function validDestination(point) {
  return Boolean(point) && Number.isFinite(point.lat) && Number.isFinite(point.lng);
}

export function judgeFix(fix, destination, { radius = ARRIVAL_RADIUS_M, maxAccuracy = ARRIVAL_MAX_ACCURACY_M } = {}) {
  const c = fix && fix.coords;
  if (!c || !Number.isFinite(c.latitude) || !Number.isFinite(c.longitude) || !validDestination(destination)) return 'ignore';
  if (Number.isFinite(c.accuracy) && c.accuracy > maxAccuracy) return 'ignore';
  const meters = metersBetween({ lat: c.latitude, lng: c.longitude }, destination);
  return meters <= radius ? 'near' : 'far';
}

export function clampArrival(detectedAt, startedAtIso) {
  const detected = detectedAt instanceof Date ? detectedAt.getTime() : NaN;
  const started = new Date(startedAtIso).getTime();
  if (Number.isNaN(detected)) return null;
  return new Date(Number.isNaN(started) ? detected : Math.max(detected, started));
}
