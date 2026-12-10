import { useState } from 'react';
import { View, Image } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle } from 'react-native-svg';
import Text from './Text';
import Icon from './Icon';
import { StatusPill } from '../screens/JelajahScreen';
import { useStyles } from '../theme';

export default function PlaceHero({ place, status, title }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const { s } = useStyles((c) => ({
    hero: { backgroundColor: c.accentTint, borderRadius: 28, height: 168, overflow: 'hidden', justifyContent: 'flex-end' },
    heroBody: { padding: 18, gap: 8 },
    heroIcon: { position: 'absolute', right: 20, top: 18, opacity: 0.7 },
    heroName: { fontSize: 22, lineHeight: 28, fontWeight: '800', color: c.ink },
    heroTags: { flexDirection: 'row', gap: 6, alignItems: 'center' },
    tag: { borderRadius: 13, paddingHorizontal: 10, height: 26, justifyContent: 'center', backgroundColor: c.surface },
    tagText: { fontSize: 12, fontWeight: '700', color: c.ink },
  }));
  return (
    <View style={s.hero}>
      {place.gambar && !photoFailed ? (
        <>
          <Image
            source={{ uri: place.gambar }}
            style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
            resizeMode="cover"
            accessibilityIgnoresInvertColors
            onError={() => setPhotoFailed(true)}
          />
          <LinearGradient colors={['rgba(11,27,43,0)', 'rgba(11,27,43,0.72)']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 120 }} />
        </>
      ) : (
        <>
          <Svg width={200} height={200} viewBox="0 0 200 200" style={{ position: 'absolute', right: -50, top: -50 }} pointerEvents="none">
            <Circle cx={100} cy={100} r={70} stroke="#8a5a00" strokeOpacity={0.12} strokeWidth={26} fill="none" />
          </Svg>
          <View style={s.heroIcon}>
            <Icon name="restaurant" size={44} color="#8a5a00" />
          </View>
        </>
      )}
      <View style={s.heroBody}>
        <View style={s.heroTags}>
          {place.jenis ? (
            <View style={s.tag}>
              <Text style={s.tagText}>{place.jenis}</Text>
            </View>
          ) : null}
          <StatusPill status={status} />
        </View>
        <Text style={[s.heroName, place.gambar && !photoFailed ? { color: '#ffffff' } : null]} numberOfLines={2}>{place.nama || title}</Text>
      </View>
    </View>
  );
}
