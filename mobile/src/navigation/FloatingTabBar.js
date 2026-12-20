import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, View, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Text from '../components/Text';
import Icon from '../components/Icon';
import AddMenu from '../components/AddMenu';
import GabungBarengSheet from '../components/GabungBarengSheet';
import { ADD_ACTIONS, BAR_HEIGHT, HOLD_CANCEL_DISTANCE, distanceMoved, hitItem, menuGeometry } from '../utils/addMenu';
import { useTheme } from '../theme';
import { floatShadow, hairline, primaryShadow } from '../theme/effects';

const ICONS = { Jadwal: 'calendar-month', Jelajah: 'explore', Riwayat: 'history', Profil: 'person' };
const ADD_SIZE = 60;
const RAISE = 18;

export default function FloatingTabBar({ state, navigation }) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [menuOpen, setMenuOpen] = useState(false);
  const [hot, setHot] = useState(null);
  const [joinOpen, setJoinOpen] = useState(false);
  const hold = useRef({ active: false, start: null, hot: null });
  const barBottom = Math.max(insets.bottom, 12) + 8;
  const geometry = useMemo(() => menuGeometry({ windowWidth: width, windowHeight: height, barBottom }), [width, height, barBottom]);

  const closeMenu = useCallback(() => {
    hold.current = { active: false, start: null, hot: null };
    setMenuOpen(false);
    setHot(null);
  }, []);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeMenu();
      return true;
    });
    return () => sub.remove();
  }, [menuOpen, closeMenu]);

  const choose = (key) => {
    closeMenu();
    if (key === 'solo') navigation.navigate('FormJadwal', {});
    else if (key === 'group') navigation.navigate('FormBareng', {});
    else if (key === 'join') setJoinOpen(true);
  };

  const point = (e) => ({ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY });

  const onTouchStart = (e) => {
    hold.current = { active: false, start: point(e), hot: null };
  };
  const onTouchMove = (e) => {
    if (!hold.current.active) return;
    const next = hitItem(point(e), geometry);
    hold.current.hot = next;
    setHot(next);
  };
  const onTouchEnd = (e) => {
    const h = hold.current;
    if (!h.active) return;
    h.active = false;
    const target = hitItem(point(e), geometry);
    if (target !== null) {
      choose(ADD_ACTIONS[target].key);
    } else if (distanceMoved(h.start, point(e)) > HOLD_CANCEL_DISTANCE) {
      closeMenu();
    } else {
      setHot(null);
    }
  };
  const onTouchCancel = () => {
    if (hold.current.active) closeMenu();
  };
  const onLongPress = () => {
    hold.current.active = true;
    setMenuOpen(true);
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {menuOpen ? <AddMenu geometry={geometry} hot={hot} onSelect={choose} onClose={closeMenu} /> : null}
      <View
        style={{
          position: 'absolute',
          left: 20,
          right: 20,
          bottom: barBottom,
          height: BAR_HEIGHT,
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 8,
          borderRadius: 28,
          borderWidth: 1,
          borderColor: hairline(c),
          backgroundColor: c.surface,
          ...floatShadow,
        }}
      >
        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const color = focused ? c.primaryText : c.inkMuted;
          const onPress = () => {
            if (menuOpen) closeMenu();
            const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigation.navigate(route.name);
          };
          return (
            <Fragment key={route.key}>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={route.name}
                onPress={onPress}
                style={{ flex: 1, height: 56, borderRadius: 20, alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: focused ? c.primaryTint : 'transparent' }}
              >
                <Icon name={ICONS[route.name]} size={24} color={color} />
                <Text style={{ fontSize: 12, lineHeight: 16, fontWeight: focused ? '700' : '600', color }}>{route.name}</Text>
              </Pressable>
              {index === 1 ? <View style={{ flex: 1 }} /> : null}
            </Fragment>
          );
        })}
      </View>
      <View
        pointerEvents="box-none"
        style={{ position: 'absolute', left: 20, right: 20, bottom: barBottom, height: BAR_HEIGHT + RAISE, alignItems: 'center' }}
      >
        <View onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchCancel}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tambah jadwal"
            accessibilityHint="Ketuk untuk memilih berangkat sendiri, bareng, atau gabung. Tahan lalu geser untuk memilih cepat."
            accessibilityState={{ expanded: menuOpen }}
            delayLongPress={300}
            onPress={() => (menuOpen ? closeMenu() : setMenuOpen(true))}
            onLongPress={onLongPress}
            style={{
              width: ADD_SIZE + 8,
              height: ADD_SIZE + 8,
              borderRadius: (ADD_SIZE + 8) / 2,
              backgroundColor: c.primary,
              borderWidth: 4,
              borderColor: c.bg,
              alignItems: 'center',
              justifyContent: 'center',
              ...primaryShadow,
            }}
          >
            <View style={{ transform: [{ rotate: menuOpen ? '45deg' : '0deg' }] }}>
              <Icon name="add" size={30} color={c.onPrimary} />
            </View>
          </Pressable>
        </View>
      </View>
      <GabungBarengSheet
        visible={joinOpen}
        onClose={() => setJoinOpen(false)}
        onJoined={(res) => {
          setJoinOpen(false);
          navigation.navigate('BarengDetail', { meetupId: res.id, title: res.title });
        }}
      />
    </View>
  );
}
