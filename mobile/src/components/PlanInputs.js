import { useState } from 'react';
import { View, Pressable, TextInput } from 'react-native';
import Text from './Text';
import Segmented from './Segmented';
import Icon from './Icon';
import DatePickerSheet from './DatePickerSheet';
import { formatDate, todayJakarta } from '../utils/time';
import { validClock } from '../utils/partner';
import { useStyles } from '../theme';

export const PLAN_MODES = [
  { key: 'walk', label: 'Jalan', icon: 'directions-walk' },
  { key: 'motorcycle', label: 'Motor', icon: 'two-wheeler' },
  { key: 'car', label: 'Mobil', icon: 'directions-car' },
];

export default function PlanInputs({ date, onDate, arrival, onArrival, mode, onMode, passed }) {
  const [open, setOpen] = useState(false);
  const { c, s } = useStyles((c) => ({
    row: { flexDirection: 'row', gap: 8, marginTop: 12 },
    dateBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8 },
    box: { width: 104, backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8 },
    cap: { fontSize: 11, lineHeight: 14, fontWeight: '700', color: c.onPrimary, opacity: 0.85 },
    value: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: c.onPrimary },
    input: { fontSize: 15, lineHeight: 20, includeFontPadding: false, textAlignVertical: 'center', fontWeight: '700', color: c.onPrimary, padding: 0, fontFamily: 'PlusJakartaSans_700Bold' },
    warn: { marginTop: 8, fontSize: 12, lineHeight: 16, fontWeight: '600', color: c.onPrimary },
  }));
  const today = todayJakarta();
  const badFormat = String(arrival || '').length >= 4 && !validClock(arrival);
  return (
    <View>
      <View style={s.row}>
        <Pressable accessibilityRole="button" accessibilityLabel="Tanggal berangkat" onPress={() => setOpen(true)} style={s.dateBox}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.cap}>TANGGAL</Text>
            <Text style={s.value} numberOfLines={1}>{formatDate(date)}</Text>
          </View>
          <Icon name="event" size={20} color={c.onPrimary} />
        </Pressable>
        <View style={s.box}>
          <Text style={s.cap}>TIBA</Text>
          <TextInput
            style={s.input}
            value={arrival}
            onChangeText={(v) => onArrival(v.replace(/[^0-9:]/g, '').slice(0, 5))}
            keyboardType="numbers-and-punctuation"
            maxLength={5}
            accessibilityLabel="Jam tiba"
          />
        </View>
      </View>
      <View style={{ marginTop: 10 }}>
        <Segmented options={PLAN_MODES} value={mode} onChange={onMode} />
      </View>
      {badFormat ? <Text style={s.warn}>Format jam H:mm atau HH:mm, contoh 8:00 atau 08:00.</Text> : null}
      {passed && !badFormat ? <Text style={s.warn}>Jam tiba itu sudah lewat. Pilih tanggal atau jam yang lebih akhir.</Text> : null}
      <DatePickerSheet visible={open} value={date} min={today} onPick={(d) => { onDate(d); setOpen(false); }} onClose={() => setOpen(false)} />
    </View>
  );
}
