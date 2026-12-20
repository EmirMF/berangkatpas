import { View, Pressable } from 'react-native';
import Text from './Text';
import Icon from './Icon';
import { useStyles } from '../theme';
import { floatShadow } from '../theme/effects';

export default function ArrivalToast({ place, seconds, onUndo, bottom = 112 }) {
  const { c, s } = useStyles((c) => ({
    box: { position: 'absolute', left: 20, right: 20, bottom, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, paddingLeft: 14, borderRadius: 20, backgroundColor: c.ink, ...floatShadow },
    badge: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: c.success },
    title: { fontSize: 14, lineHeight: 19, fontWeight: '800', color: c.bg },
    sub: { fontSize: 12, lineHeight: 16, color: c.bg, opacity: 0.8 },
    undo: { paddingHorizontal: 8, paddingVertical: 10, minHeight: 44, justifyContent: 'center' },
    undoText: { fontSize: 14, fontWeight: '800', color: c.primary },
  }));
  return (
    <View style={s.box} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <View style={s.badge}>
        <Icon name="check" size={18} color="#ffffff" />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.title}>Terdeteksi sudah sampai</Text>
        <Text style={s.sub} numberOfLines={1}>{`${place ? `Kamu dekat ${place}` : 'Kamu dekat tujuan'} · ditandai dalam ${seconds} dtk`}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Batalkan" onPress={onUndo} style={s.undo}>
        <Text style={s.undoText}>Batalkan</Text>
      </Pressable>
    </View>
  );
}
