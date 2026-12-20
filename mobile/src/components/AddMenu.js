import { View, Pressable, StyleSheet } from 'react-native';
import Text from './Text';
import Icon from './Icon';
import { ADD_ACTIONS, MENU_ITEM_HEIGHT, MENU_GAP } from '../utils/addMenu';
import { useStyles } from '../theme';
import { floatShadow, hairline } from '../theme/effects';

export default function AddMenu({ geometry, hot, onSelect, onClose }) {
  const { c, s } = useStyles((c) => ({
    scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(11,27,43,0.55)' },
    item: { height: MENU_ITEM_HEIGHT, borderRadius: 24, borderWidth: 1.5, borderColor: hairline(c), backgroundColor: c.surface, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, ...floatShadow },
    itemHot: { borderColor: c.primary, borderWidth: 2, backgroundColor: c.primaryTint },
    tile: { width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
    label: { fontSize: 15, lineHeight: 20, fontWeight: '800', color: c.ink },
    hint: { fontSize: 12, lineHeight: 16, color: c.inkMuted },
  }));

  return (
    <>
      <Pressable style={s.scrim} accessibilityRole="button" accessibilityLabel="Tutup menu tambah" onPress={onClose} />
      <View
        style={{ position: 'absolute', left: geometry.left, width: geometry.width, top: geometry.items[geometry.items.length - 1].top, gap: MENU_GAP }}
        accessibilityRole="menu"
        pointerEvents="box-none"
      >
        {[...ADD_ACTIONS].reverse().map((a) => {
          const index = ADD_ACTIONS.indexOf(a);
          const tint = a.tone === 'secondary' ? c.secondaryTint : c.primaryTint;
          const fg = a.tone === 'secondary' ? c.secondaryText : c.primaryText;
          return (
            <Pressable
              key={a.key}
              accessibilityRole="menuitem"
              accessibilityLabel={a.label}
              accessibilityHint={a.hint}
              onPress={() => onSelect(a.key)}
              style={[s.item, hot === index && s.itemHot]}
            >
              <View style={[s.tile, { backgroundColor: tint }]}>
                <Icon name={a.icon} size={24} color={fg} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.label}>{a.label}</Text>
                <Text style={s.hint} numberOfLines={1}>{a.hint}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}
