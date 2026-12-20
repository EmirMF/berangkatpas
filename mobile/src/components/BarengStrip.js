import { View, Pressable } from 'react-native';
import Text from './Text';
import Icon from './Icon';
import Button from './Button';
import { formatCode, shortDate } from '../utils/meetup';
import { useStyles } from '../theme';
import { hairline, softShadow } from '../theme/effects';

export default function BarengStrip({ meetups = [], onCreate, onJoin, onOpen }) {
  const hasMeetups = meetups.length > 0;
  const { c, s } = useStyles((c) => ({
    box: { backgroundColor: c.surface, borderRadius: 24, borderWidth: 1, borderColor: hairline(c), padding: 16, gap: 12, ...softShadow },
    head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    tile: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: c.secondaryTint },
    title: { fontSize: 15, lineHeight: 20, fontWeight: '800' },
    sub: { fontSize: 12, lineHeight: 16, color: c.inkMuted },
    actions: { flexDirection: 'row', gap: 8 },
    item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: hairline(c) },
    itemTitle: { fontSize: 14, lineHeight: 20, fontWeight: '700' },
    itemMeta: { fontSize: 12, lineHeight: 16, color: c.inkMuted },
    code: { fontSize: 12, fontWeight: '800', letterSpacing: 1, color: c.secondaryText, backgroundColor: c.secondaryTint, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, overflow: 'hidden' },
  }));

  return (
    <View style={s.box}>
      <View style={s.head}>
        <View style={s.tile}>
          <Icon name="groups" size={20} color={c.secondaryText} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.title}>{hasMeetups ? 'Acara bareng' : 'Berangkat bareng'}</Text>
          <Text style={s.sub}>{hasMeetups ? 'Ketuk untuk buka papan grup.' : 'Satu titik temu, tiap orang dapat jam berangkat sendiri.'}</Text>
        </View>
      </View>
      {hasMeetups ? null : (
        <View style={s.actions}>
          <View style={{ flex: 1 }}>
            <Button title="Buat acara" icon="add" size="md" onPress={onCreate} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title="Gabung" icon="vpn-key" size="md" variant="tint" onPress={onJoin} />
          </View>
        </View>
      )}
      {meetups.map((m) => (
        <Pressable key={m.id} accessibilityRole="button" accessibilityLabel={`Buka acara ${m.title}`} onPress={() => onOpen(m)} style={s.item}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.itemTitle} numberOfLines={1}>{m.title}</Text>
            <Text style={s.itemMeta} numberOfLines={1}>
              {shortDate(m.date)} · tiba {m.arrivalTime} · {m.memberCount} orang{m.isHost ? ' · host' : ''}
            </Text>
          </View>
          <Text style={s.code}>{formatCode(m.code)}</Text>
          <Icon name="chevron-right" size={22} color={c.inkMuted} />
        </Pressable>
      ))}
    </View>
  );
}
