import { useCallback, useEffect, useRef, useState } from 'react';
import { View, ScrollView, Pressable, TextInput, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Text from '../components/Text';
import Icon from '../components/Icon';
import Chip from '../components/Chip';
import Banner from '../components/Banner';
import Wash from '../components/Wash';
import ScreenHeader from '../components/ScreenHeader';
import useDeviceLocation from '../hooks/useDeviceLocation';
import { api } from '../services/ApiService';
import { loadJelajahCache, saveJelajahCache } from '../services/jelajahCache';
import { OPEN_LABEL, distanceLabel, facilityLabel, normalizePlaces, openStatusNow, sourceDown } from '../utils/partner';
import { TAB_SPACE, useStyles } from '../theme';
import { hairline, softShadow } from '../theme/effects';

const JENIS = ['Semua', 'Tradisional', 'Legendaris', 'Viral'];
const FASILITAS = ['akses_kursi_roda', 'kursi_bayi', 'ramp', 'parkir', 'musala'];
const JENIS_TONE = { Tradisional: 'warn', Legendaris: 'secondary', Viral: 'primary' };

export function StatusPill({ status }) {
  const { c, s } = useStyles((c) => ({
    pill: { borderRadius: 13, paddingHorizontal: 10, height: 26, justifyContent: 'center' },
    text: { fontSize: 12, fontWeight: '700' },
  }));
  const palette = {
    open: { bg: c.successTint, fg: c.success },
    closing_soon: { bg: c.accentTint, fg: c.ink },
    closed: { bg: c.dangerTint, fg: c.danger },
    unknown: { bg: c.bg, fg: c.inkMuted },
  }[status] || { bg: c.bg, fg: c.inkMuted };
  return (
    <View style={[s.pill, { backgroundColor: palette.bg }]}>
      <Text style={[s.text, { color: palette.fg }]}>{OPEN_LABEL[status] || OPEN_LABEL.unknown}</Text>
    </View>
  );
}

export default function JelajahScreen({ navigation }) {
  const loc = useDeviceLocation();
  const [jenis, setJenis] = useState('Semua');
  const [fasilitas, setFasilitas] = useState(null);
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [state, setState] = useState({ status: 'loading', items: [], cached: null, message: '' });
  const seq = useRef(0);

  const { c, s } = useStyles((c) => ({
    screen: { flex: 1, backgroundColor: c.bg },
    content: { padding: 20, paddingTop: 32, paddingBottom: TAB_SPACE + 24, gap: 14 },
    search: { height: 50, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, borderRadius: 25, backgroundColor: c.surface, borderWidth: 1, borderColor: hairline(c), ...softShadow },
    input: { flex: 1, alignSelf: 'stretch', paddingVertical: 0, fontSize: 14, lineHeight: 20, includeFontPadding: false, textAlignVertical: 'center',  color: c.ink, fontFamily: 'PlusJakartaSans_600SemiBold' },
    chips: { gap: 8, paddingRight: 20 },
    card: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.surface, borderRadius: 22, padding: 12, borderWidth: 1, borderColor: hairline(c), ...softShadow },
    thumb: { width: 64, height: 64, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
    body: { flex: 1, minWidth: 0, gap: 5 },
    name: { fontSize: 15, lineHeight: 20, fontWeight: '800' },
    meta: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: c.inkMuted },
    tags: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
    tag: { borderRadius: 13, paddingHorizontal: 10, height: 26, justifyContent: 'center' },
    tagText: { fontSize: 12, fontWeight: '700' },
    note: { fontSize: 12, lineHeight: 18, color: c.inkMuted },
    center: { alignItems: 'center', gap: 10, paddingVertical: 32 },
    emptyTitle: { fontSize: 16, fontWeight: '800', textAlign: 'center' },
  }));

  const point = loc.point;
  const locKey = point ? `${point.lat.toFixed(3)},${point.lng.toFixed(3)}` : 'none';

  const load = useCallback(async () => {
    const mine = ++seq.current;
    setState((prev) => ({ ...prev, status: 'loading' }));
    const params = {
      ...(jenis !== 'Semua' ? { jenis } : {}),
      ...(fasilitas ? { fasilitas } : {}),
      ...(submitted ? { q: submitted } : {}),
      ...(point ? { lat: point.lat, lng: point.lng } : {}),
    };
    const unfiltered = jenis === 'Semua' && !fasilitas && !submitted;
    try {
      const res = await api.listCulinaryPlaces(params);
      if (mine !== seq.current) return;
      const items = normalizePlaces(res?.items);
      const down = res?.degraded === true || sourceDown(res?.sources, 'culinear');
      if (down && items.length === 0) {
        const cached = unfiltered ? await loadJelajahCache() : null;
        if (mine !== seq.current) return;
        setState({ status: cached ? 'cached' : 'down', items: cached ? normalizePlaces(cached.items) : [], cached, message: '' });
        return;
      }
      if (unfiltered) saveJelajahCache(items);
      setState({ status: 'ready', items, cached: null, message: '' });
    } catch {
      if (mine !== seq.current) return;
      const cached = unfiltered ? await loadJelajahCache() : null;
      if (mine !== seq.current) return;
      setState({ status: cached ? 'cached' : 'down', items: cached ? normalizePlaces(cached.items) : [], cached, message: '' });
    }
  }, [jenis, fasilitas, submitted, locKey]);

  useEffect(() => {
    if (loc.status === 'loading') return;
    load();
  }, [load, loc.status]);

  const submit = () => setSubmitted(query.trim());

  const open = (item) => navigation.navigate('KulinerDetail', { placeId: item.id, title: item.nama });
  const savedAt = state.cached?.savedAt ? new Date(state.cached.savedAt) : null;
  const ageMin = savedAt ? Math.max(1, Math.round((Date.now() - savedAt.getTime()) / 60000)) : null;

  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <Wash height={280} />
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <ScreenHeader title="Jelajah" caption="Kuliner khas di sekitar rutemu" />

        <View style={s.search}>
          <Icon name="search" size={20} color={c.inkMuted} />
          <TextInput
            style={s.input}
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={submit}
            returnKeyType="search"
            placeholder="Cari nama tempat lalu tekan cari"
            placeholderTextColor={c.inkMuted}
            accessibilityLabel="Cari kuliner"
          />
          {submitted ? (
            <Pressable accessibilityLabel="Hapus pencarian" onPress={() => { setQuery(''); setSubmitted(''); }}>
              <Icon name="close" size={20} color={c.inkMuted} />
            </Pressable>
          ) : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
          {JENIS.map((j) => (
            <Chip key={j} soft label={j} selected={jenis === j} onPress={() => setJenis(j)} />
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
          {FASILITAS.map((f) => (
            <Chip key={f} soft label={facilityLabel(f)} selected={fasilitas === f} onPress={() => setFasilitas(fasilitas === f ? null : f)} />
          ))}
        </ScrollView>

        {loc.status === 'denied' ? (
          <Text style={s.note}>Izin lokasi belum diberikan, jadi jarak ke tiap tempat tidak ditampilkan.</Text>
        ) : null}

        {state.status === 'cached' ? (
          <Banner
            tone="info"
            icon="cloud-off"
            title="Data kuliner (CuliNear) sedang tidak tersedia"
            text={`Menampilkan daftar tersimpan${ageMin ? ` dari ${ageMin} menit lalu` : ''}. Jadwal dan navigasimu tetap berjalan normal.`}
            actionLabel="Coba lagi"
            onAction={load}
          />
        ) : null}

        {state.status === 'loading' && state.items.length === 0 ? (
          <View style={s.center}>
            <ActivityIndicator color={c.primary} />
            <Text style={s.note}>Memuat…</Text>
          </View>
        ) : null}

        {state.status === 'down' ? (
          <Banner
            tone="info"
            icon="cloud-off"
            title="Data kuliner (CuliNear) sedang tidak tersedia"
            text="Belum ada data tersimpan. Fitur lain di aplikasi tetap berjalan normal."
            actionLabel="Coba lagi"
            onAction={load}
          />
        ) : null}

        {state.status === 'ready' && state.items.length === 0 ? (
          <View style={s.center}>
            <Text style={s.emptyTitle}>Belum ada tempat yang cocok</Text>
            <Text style={s.note}>Ubah kata kunci atau filter untuk melihat tempat lain.</Text>
          </View>
        ) : null}

        {(state.status === 'ready' || state.status === 'cached' || (state.status === 'loading' && state.items.length > 0)) &&
          state.items.map((item) => {
            const st = openStatusNow(item.jamBuka, item.jamTutup).status;
            const tone = JENIS_TONE[item.jenis] || 'primary';
            const bg = { warn: c.accentTint, secondary: c.secondaryTint, primary: c.primaryTint }[tone];
            const fg = { warn: c.ink, secondary: c.secondaryText, primary: c.primaryText }[tone];
            const dist = distanceLabel(item.distanceMeters);
            return (
              <Pressable key={item.id} onPress={() => open(item)} accessibilityRole="button" accessibilityLabel={`Lihat ${item.nama}`} style={s.card}>
                <View style={[s.thumb, { backgroundColor: bg }]}>
                  <Icon name="restaurant" size={28} color={fg} />
                </View>
                <View style={s.body}>
                  <Text style={s.name} numberOfLines={1}>{item.nama}</Text>
                  <View style={s.tags}>
                    {item.jenis ? (
                      <View style={[s.tag, { backgroundColor: bg }]}>
                        <Text style={[s.tagText, { color: fg }]}>{item.jenis}</Text>
                      </View>
                    ) : null}
                    <StatusPill status={st} />
                  </View>
                  <Text style={s.meta} numberOfLines={1}>
                    {[item.kota, item.jamBuka && item.jamTutup ? `${item.jamBuka}–${item.jamTutup}` : '', dist ? `${dist} dari kamu` : ''].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <Icon name="chevron-right" size={20} color={c.inkMuted} />
              </Pressable>
            );
          })}
      </ScrollView>
    </SafeAreaView>
  );
}
