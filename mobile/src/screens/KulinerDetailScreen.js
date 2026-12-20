import { useCallback, useEffect, useState } from 'react';
import { View, ScrollView, Pressable, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Text from '../components/Text';
import Icon from '../components/Icon';
import Card from '../components/Card';
import Button from '../components/Button';
import HeroCard from '../components/HeroCard';
import PlanInputs from '../components/PlanInputs';
import PlaceHero from '../components/PlaceHero';
import StateView from '../components/StateView';
import Wash from '../components/Wash';
import ScreenHeader from '../components/ScreenHeader';
import Segmented from '../components/Segmented';
import { StatusPill } from './JelajahScreen';
import useDeviceLocation from '../hooks/useDeviceLocation';
import { api, friendlyMessage } from '../services/ApiService';
import {
  addressLine,
  facilityLabel,
  arrivalPassed,
  formatRupiah,
  normalizePlace,
  openStatusNow,
  sourceDown,
  validClock,
} from '../utils/partner';
import { addDays, todayJakarta } from '../utils/time';
import { useStyles } from '../theme';
import { hairline, softShadow } from '../theme/effects';

const KIND_OPTIONS = [
  { key: 'solo', label: 'Sendiri', icon: 'person' },
  { key: 'group', label: 'Bareng teman', icon: 'groups' },
];

function Accordion({ title, summary, icon, open, onToggle, children }) {
  const { c, s } = useStyles((c) => ({
    box: { backgroundColor: c.surface, borderRadius: 24, borderWidth: 1, borderColor: hairline(c), paddingHorizontal: 16, paddingVertical: 14, ...softShadow },
    head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    tile: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: c.primaryTint },
    title: { fontSize: 15, lineHeight: 20, fontWeight: '800' },
    summary: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: c.inkMuted },
    body: { borderTopWidth: 1, borderTopColor: hairline(c), marginTop: 12, paddingTop: 4 },
  }));
  return (
    <View style={s.box}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={title} onPress={onToggle} style={s.head}>
        <View style={s.tile}>
          <Icon name={icon} size={18} color={c.primaryText} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.title}>{title}</Text>
          <Text style={s.summary}>{summary}</Text>
        </View>
        <Icon name={open ? 'expand-less' : 'expand-more'} size={24} color={c.inkMuted} />
      </Pressable>
      {open ? <View style={s.body}>{children}</View> : null}
    </View>
  );
}

export default function KulinerDetailScreen({ navigation, route }) {
  const { placeId, title } = route.params;
  const loc = useDeviceLocation();
  const [kind, setKind] = useState('solo');
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openDishes, setOpenDishes] = useState(false);
  const [openReviews, setOpenReviews] = useState(false);
  const [date, setDate] = useState(() => addDays(todayJakarta(), arrivalPassed(todayJakarta(), '12:00') ? 1 : 0));
  const [arrival, setArrival] = useState('12:00');
  const [mode, setMode] = useState('walk');

  const { c, s } = useStyles((c) => ({
    screen: { flex: 1, backgroundColor: c.bg },
    content: { padding: 20, paddingTop: 24, paddingBottom: 40, gap: 16 },
    infoRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    tile: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    cap: { fontSize: 11, lineHeight: 16, fontWeight: '700', color: c.inkMuted, letterSpacing: 0.5 },
    val: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    fchip: { borderRadius: 13, paddingHorizontal: 10, height: 26, justifyContent: 'center', backgroundColor: c.primaryTint },
    fchipOk: { backgroundColor: c.successTint },
    fchipText: { fontSize: 12, fontWeight: '700', color: c.primaryText },
    story: { fontSize: 13, lineHeight: 20, color: c.inkMuted },
    planTitle: { fontSize: 16, lineHeight: 24, fontWeight: '800', color: c.onPrimary },
    planNote: { fontSize: 11, lineHeight: 14, fontWeight: '700', color: c.onPrimary, opacity: 0.85, marginTop: 8 },
    planLabel: { fontSize: 12, lineHeight: 16, fontWeight: '700', color: c.onPrimary, opacity: 0.9, marginTop: 14, marginBottom: 6 },
    body: { fontSize: 13, lineHeight: 19, color: c.inkMuted },
    dish: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, gap: 12 },
    dishName: { flex: 1, fontSize: 14, lineHeight: 20, fontWeight: '600' },
    dishPrice: { fontSize: 14, fontWeight: '800' },
    review: { flexDirection: 'row', gap: 10, paddingVertical: 10 },
    avatar: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: c.secondaryTint },
    avatarText: { fontSize: 13, fontWeight: '800', color: c.secondaryText },
    reviewHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    reviewName: { fontSize: 13, fontWeight: '800' },
    attr: { fontSize: 12, lineHeight: 16, color: c.inkMuted },
  }));

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getCulinaryPlace(placeId);
      const place = normalizePlace(res?.place);
      if (!place) throw new Error('INVALID');
      setDetail({
        place,
        dishes: Array.isArray(res.dishes) ? res.dishes.filter((d) => d && d.nama) : [],
        reviews: Array.isArray(res.reviews) ? res.reviews.filter((r) => r && r.komentar) : [],
        culinearDown: sourceDown(res?.sources, 'culinearPlace'),
      });
    } catch (e) {
      setError(e && e.name === 'ApiError' ? friendlyMessage(e) : 'Data tempat makan belum dapat dimuat. Coba lagi sebentar lagi.');
    }
    setLoading(false);
  }, [placeId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const place = detail?.place;
  const origin = loc.point ? { label: 'Posisimu sekarang', ...loc.point } : null;
  const status = place ? openStatusNow(place.jamBuka, place.jamTutup).status : 'unknown';

  const clock = validClock(arrival);
  const passed = arrivalPassed(date, clock);
  const canCheck = Boolean(clock && !passed);

  const goBareng = () => {
    if (!place || !canCheck) return;
    navigation.navigate('FormBareng', {
      prefill: {
        title: `Makan di ${place.nama}`.slice(0, 80),
        destination: { lat: place.lat, lng: place.lng, label: place.nama },
        date,
        arrivalTime: clock,
        mode,
        ...(origin ? { origin } : {}),
      },
    });
  };

  const goPlan = () => {
    if (!place || !canCheck) return;
    navigation.navigate('KulinerRencana', { place, date, arrival: clock, mode, origin });
  };


  return (
    <SafeAreaView style={s.screen} edges={['top', 'bottom']}>
      <Wash height={260} />
      <View style={{ paddingHorizontal: 20, paddingTop: 16 }}>
        <ScreenHeader onBack={() => navigation.goBack()} title="Detail kuliner" />
      </View>
      <StateView loading={loading} error={error} onRetry={loadDetail}>
        {place ? (
          <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
            <PlaceHero place={place} status={status} title={title} />

            <Card>
              <View style={{ gap: 12 }}>
                <View style={s.infoRow}>
                  <View style={[s.tile, { backgroundColor: c.secondaryTint }]}>
                    <Icon name="place" size={18} color={c.secondaryText} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.cap}>ALAMAT</Text>
                    <Text style={s.val}>{addressLine(place.alamat, place.kota) || 'Alamat belum tersedia'}</Text>
                  </View>
                </View>
                <View style={s.infoRow}>
                  <View style={[s.tile, { backgroundColor: c.primaryTint }]}>
                    <Icon name="schedule" size={18} color={c.primaryText} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.cap}>JAM BUKA</Text>
                    <Text style={s.val}>{place.jamBuka && place.jamTutup ? `${place.jamBuka}–${place.jamTutup}` : 'Belum tersedia'}</Text>
                  </View>
                </View>
                {place.fasilitasKhusus.length + place.fasilitasUmum.length > 0 ? (
                  <View style={s.chips}>
                    {place.fasilitasKhusus.map((f) => (
                      <View key={`k-${f}`} style={[s.fchip, s.fchipOk]}>
                        <Text style={[s.fchipText, { color: c.success }]}>{facilityLabel(f)}</Text>
                      </View>
                    ))}
                    {place.fasilitasUmum.map((f) => (
                      <View key={`u-${f}`} style={s.fchip}>
                        <Text style={s.fchipText}>{facilityLabel(f)}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
                {place.cerita ? <Text style={s.story}>{place.cerita}</Text> : null}
              </View>
            </Card>

            <HeroCard padding={18}>
              <Text style={s.planTitle}>Mau ke sini? Cek jam berangkatnya</Text>
              <PlanInputs date={date} onDate={setDate} arrival={arrival} onArrival={setArrival} mode={mode} onMode={setMode} passed={Boolean(clock) && passed} />
              <Text style={s.planLabel}>Berangkat</Text>
              <Segmented options={KIND_OPTIONS} value={kind} onChange={setKind} />
              <View style={{ marginTop: 12 }}>
                {kind === 'solo' ? (
                  <Button title="Cek jam berangkat" icon="schedule" variant="outline" disabled={!canCheck} onPress={goPlan} />
                ) : (
                  <Button title="Buat acara bareng" icon="groups" variant="tint" disabled={!canCheck} onPress={goBareng} />
                )}
              </View>
              {kind === 'group' ? <Text style={s.planNote}>Tempat, tanggal, jam, dan moda ikut terisi di form acara.</Text> : null}
              {!clock ? <Text style={s.planNote}>Format jam tiba H:mm atau HH:mm, misalnya 8:00 atau 12:00.</Text> : null}
              {!origin ? (
                <Text style={s.planNote}>
                  {loc.status === 'loading' ? 'Mencari posisimu…' : 'Posisimu belum diketahui. Kamu bisa memilih lokasi awal di halaman berikutnya.'}
                </Text>
              ) : null}
            </HeroCard>

            <Accordion
              title="Hidangan andalan"
              summary={detail.dishes.length ? `${detail.dishes.length} menu` : 'Belum ada data menu'}
              icon="restaurant-menu"
              open={openDishes}
              onToggle={() => setOpenDishes((v) => !v)}
            >
              {detail.dishes.length === 0 ? <Text style={s.body}>Belum ada menu yang tercatat.</Text> : null}
              {detail.dishes.map((d) => (
                <View key={d.id || d.nama} style={s.dish}>
                  <Text style={s.dishName}>{d.nama}</Text>
                  {d.harga ? <Text style={s.dishPrice}>{formatRupiah(d.harga)}</Text> : null}
                </View>
              ))}
            </Accordion>

            <Accordion
              title="Ulasan"
              summary={detail.reviews.length ? `${detail.reviews.length} ulasan · CuliNear` : 'Belum ada ulasan'}
              icon="star"
              open={openReviews}
              onToggle={() => setOpenReviews((v) => !v)}
            >
              {detail.reviews.length === 0 ? <Text style={s.body}>Belum ada ulasan.</Text> : null}
              {detail.reviews.map((r) => {
                const who = r.personaLabel || r.persona || 'Pengunjung';
                const stars = Math.max(0, Math.min(5, Math.round(Number(r.rating) || 0)));
                return (
                  <View key={r.id || `${who}-${r.komentar}`} style={s.review}>
                    <View style={s.avatar}>
                      <Text style={s.avatarText}>{String(who).charAt(0).toUpperCase()}</Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <View style={s.reviewHead}>
                        <Text style={s.reviewName}>{who}</Text>
                        <Text style={s.body} accessibilityLabel={`Rating ${stars} dari 5`}>{'★'.repeat(stars)}{'☆'.repeat(5 - stars)}</Text>
                      </View>
                      <Text style={s.body}>{String(r.komentar)}</Text>
                    </View>
                  </View>
                );
              })}
            </Accordion>

            <Text style={s.attr}>Data kuliner: CuliNear (K02 The Deadliners) · Trotoar: StepSafe (K01) · Cuaca & AQI: Open-Meteo</Text>
          </ScrollView>
        ) : null}
      </StateView>
    </SafeAreaView>
  );
}
