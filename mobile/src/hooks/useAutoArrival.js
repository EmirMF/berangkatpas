import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import * as Location from 'expo-location';
import { ARRIVAL_DWELL_MS, judgeFix, validDestination } from '../utils/arrival';

export default function useAutoArrival({ enabled, destination, onArrive }) {
  const callback = useRef(onArrive);
  callback.current = onArrive;
  const lat = destination ? destination.lat : null;
  const lng = destination ? destination.lng : null;

  useEffect(() => {
    const target = { lat, lng };
    if (!enabled || !validDestination(target)) return undefined;

    let stopped = false;
    let fired = false;
    let subscription = null;
    let starting = false;
    let timer = null;
    let since = null;

    const clearTimer = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      since = null;
    };

    const onFix = (fix) => {
      if (stopped || fired) return;
      const verdict = judgeFix(fix, target);
      if (verdict === 'ignore') return;
      if (verdict === 'far') {
        clearTimer();
        return;
      }
      if (timer) return;
      since = new Date();
      const firstNear = since;
      timer = setTimeout(() => {
        timer = null;
        if (stopped || fired) return;
        fired = true;
        stopWatching();
        callback.current({ detectedAt: firstNear });
      }, ARRIVAL_DWELL_MS);
    };

    const stopWatching = () => {
      clearTimer();
      if (subscription) {
        try {
          subscription.remove();
        } catch {
          subscription = null;
        }
      }
      subscription = null;
    };

    const startWatching = async () => {
      if (subscription || starting || stopped || fired) return;
      starting = true;
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (!perm || !perm.granted || stopped) return;
        const sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.Balanced, timeInterval: 3000, distanceInterval: 0 },
          onFix
        );
        if (stopped || fired) {
          sub.remove();
          return;
        }
        subscription = sub;
      } catch {
        subscription = null;
      } finally {
        starting = false;
      }
    };

    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') startWatching();
      else stopWatching();
    });
    if (AppState.currentState !== 'background' && AppState.currentState !== 'inactive') startWatching();

    return () => {
      stopped = true;
      appSub.remove();
      stopWatching();
    };
  }, [enabled, lat, lng]);
}
