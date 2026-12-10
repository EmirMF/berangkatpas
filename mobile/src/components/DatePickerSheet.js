import { useEffect, useMemo, useState } from 'react';
import { Modal, View, Pressable } from 'react-native';
import Text from './Text';
import Icon from './Icon';
import { useStyles } from '../theme';

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const WEEK = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const pad = (n) => String(n).padStart(2, '0');
const key = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;

export function monthGrid(year, month) {
  const first = new Date(Date.UTC(year, month, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cells = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d += 1) cells.push(key(year, month, d));
  while (cells.length % 7) cells.push(null);
  return cells;
}

export default function DatePickerSheet({ visible, value, min, maxDays = 365, onPick, onClose }) {
  const start = /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value : min;
  const [cursor, setCursor] = useState({ y: Number(start.slice(0, 4)), m: Number(start.slice(5, 7)) - 1 });

  useEffect(() => {
    if (visible) setCursor({ y: Number(start.slice(0, 4)), m: Number(start.slice(5, 7)) - 1 });
  }, [visible, start]);

  const max = useMemo(() => {
    const d = new Date(`${min}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + maxDays);
    return d.toISOString().slice(0, 10);
  }, [min, maxDays]);

  const { c, s } = useStyles((c) => ({
    backdrop: { flex: 1, backgroundColor: 'rgba(11,27,43,0.45)', justifyContent: 'flex-end' },
    sheet: { backgroundColor: c.surface, borderTopLeftRadius: 32, borderTopRightRadius: 32, padding: 20, paddingTop: 12, paddingBottom: 32, gap: 12 },
    grab: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: c.border },
    head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    nav: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: c.primaryTint },
    month: { fontSize: 17, lineHeight: 24, fontWeight: '800' },
    row: { flexDirection: 'row' },
    cellBox: { flex: 1, alignItems: 'center', paddingVertical: 3 },
    week: { fontSize: 12, lineHeight: 16, fontWeight: '700', color: c.inkMuted, textAlign: 'center', flex: 1 },
    cell: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
    cellOn: { backgroundColor: c.primary },
    day: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
  }));

  const cells = monthGrid(cursor.y, cursor.m);
  const rows = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  const prevKey = key(cursor.y, cursor.m, 1);
  const canPrev = prevKey > `${min.slice(0, 7)}-01`;
  const nextFirst = cursor.m === 11 ? key(cursor.y + 1, 0, 1) : key(cursor.y, cursor.m + 1, 1);
  const canNext = nextFirst <= max;
  const shift = (n) => setCursor((p) => {
    const t = p.y * 12 + p.m + n;
    return { y: Math.floor(t / 12), m: t % 12 };
  });

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose}>
        <Pressable style={s.sheet} onPress={() => {}}>
          <View style={s.grab} />
          <View style={s.head}>
            <Pressable accessibilityRole="button" accessibilityLabel="Bulan sebelumnya" disabled={!canPrev} onPress={() => shift(-1)} style={[s.nav, !canPrev && { opacity: 0.35 }]}>
              <Icon name="chevron-left" size={24} color={c.primaryText} />
            </Pressable>
            <Text style={s.month}>{MONTHS[cursor.m]} {cursor.y}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Bulan berikutnya" disabled={!canNext} onPress={() => shift(1)} style={[s.nav, !canNext && { opacity: 0.35 }]}>
              <Icon name="chevron-right" size={24} color={c.primaryText} />
            </Pressable>
          </View>
          <View style={s.row}>
            {WEEK.map((w) => <Text key={w} style={s.week}>{w}</Text>)}
          </View>
          {rows.map((r, i) => (
            <View key={i} style={s.row}>
              {r.map((d, j) => {
                if (!d) return <View key={j} style={s.cellBox} />;
                const off = d < min || d > max;
                const on = d === value;
                return (
                  <View key={d} style={s.cellBox}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Tanggal ${d}`}
                      accessibilityState={{ disabled: off, selected: on }}
                      disabled={off}
                      onPress={() => onPick(d)}
                      style={[s.cell, on && s.cellOn]}
                    >
                      <Text style={[s.day, { color: on ? c.onPrimary : off ? c.border : c.ink }]}>{Number(d.slice(8))}</Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          ))}
        </Pressable>
      </Pressable>
    </Modal>
  );
}
