import { View } from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import Text from './Text';
import { useTheme } from '../theme';
import { logoPalette } from '../theme/effects';

const PIN = 'M60 112C60 112 22 76 22 48A38 38 0 0 1 98 48C98 76 60 112 60 112Z';

export function LogoMark({ size = 72 }) {
  const c = useTheme();
  const p = logoPalette(c);
  return (
    <Svg width={size * 0.8} height={size} viewBox="16 6 88 110" accessibilityLabel="Logo BerangkatPas">
      <Path d={PIN} fill={p.body} stroke={p.edge} strokeWidth={3} />
      <Path d="M60 23A25 25 0 1 1 54.8 72.5" stroke={p.blue} strokeWidth={10} strokeLinecap="round" fill="none" />
      <Path d="M51.4 71.5A25 25 0 0 1 40.3 63.4" stroke={p.yellow} strokeWidth={10} strokeLinecap="round" fill="none" />
      <Path d="M38.3 60.5A25 25 0 0 1 56.5 23.2" stroke={p.purple} strokeWidth={10} strokeLinecap="round" fill="none" />
      <Path d="M49 47L57 55L71 40" stroke={p.hand} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <Circle cx={57} cy={55} r={5} fill={p.yellow} stroke={p.dotEdge} strokeWidth={1.5} />
    </Svg>
  );
}

export default function Logo({ size = 72, wordmark }) {
  return (
    <View style={{ alignItems: 'center', gap: 16 }}>
      <LogoMark size={size} />
      {wordmark ? <Text style={{ fontSize: 28, lineHeight: 36, fontWeight: '800', letterSpacing: -0.5 }}>BerangkatPas</Text> : null}
    </View>
  );
}
