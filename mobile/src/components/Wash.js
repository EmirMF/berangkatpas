import { LinearGradient } from 'expo-linear-gradient';
import { dark, useTheme } from '../theme';

const LIGHT_FULL = ['#cfe4ff', '#e9eefc', '#f1e9fc', '#f4f8fd'];
const DARK_FULL = ['#10223d', '#1a2144', '#141b36', '#0a1220'];
const FULL_STOPS = [0, 0.35, 0.7, 1];

export default function Wash({ height, colors }) {
  const c = useTheme();
  if (colors) {
    return (
      <LinearGradient
        colors={colors}
        pointerEvents="none"
        style={{ position: 'absolute', left: 0, right: 0, top: 0, height: height ?? 300 }}
      />
    );
  }
  return (
    <LinearGradient
      colors={c === dark ? DARK_FULL : LIGHT_FULL}
      locations={FULL_STOPS}
      start={{ x: 0.35, y: 0 }}
      end={{ x: 0.65, y: 1 }}
      pointerEvents="none"
      style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
    />
  );
}
