import { useEffect, useMemo, useRef } from 'react';
import { Animated, PanResponder } from 'react-native';
import { shouldCloseSwipe, shouldStartSwipe } from '../utils/swipeClose';

export default function useSwipeDownClose(visible, onClose) {
  const translateY = useRef(new Animated.Value(0)).current;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (visible) translateY.setValue(0);
  }, [visible, translateY]);

  const panHandlers = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) => shouldStartSwipe(g.dx, g.dy),
        onPanResponderMove: (_, g) => {
          translateY.setValue(Math.max(0, g.dy));
        },
        onPanResponderRelease: (_, g) => {
          if (shouldCloseSwipe(g.dy, g.vy)) {
            closeRef.current();
          } else {
            Animated.spring(translateY, { toValue: 0, useNativeDriver: true }).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(translateY, { toValue: 0, useNativeDriver: true }).start();
        },
      }).panHandlers,
    [translateY]
  );

  return { translateY, panHandlers };
}
