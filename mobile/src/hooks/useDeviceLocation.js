import { useCallback, useEffect, useRef, useState } from 'react';
import * as Location from 'expo-location';
import { validPoint } from '../utils/partner';

export default function useDeviceLocation() {
  const [state, setState] = useState({ status: 'loading', point: null });
  const alive = useRef(true);

  const request = useCallback(async () => {
    setState((prev) => ({ ...prev, status: 'loading' }));
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        if (alive.current) setState({ status: 'denied', point: null });
        return;
      }
      let pos = await Location.getLastKnownPositionAsync({ maxAge: 120000, requiredAccuracy: 200 });
      if (!pos) pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const point = validPoint(pos?.coords?.latitude, pos?.coords?.longitude);
      if (alive.current) setState(point ? { status: 'ready', point } : { status: 'error', point: null });
    } catch {
      if (alive.current) setState({ status: 'error', point: null });
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    request();
    return () => {
      alive.current = false;
    };
  }, [request]);

  return { ...state, retry: request };
}
