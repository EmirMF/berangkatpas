import { useEffect, useRef, useState } from 'react';
import { View, ScrollView, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Text from '../components/Text';
import Button from '../components/Button';
import Banner from '../components/Banner';
import PlacePicker from '../components/PlacePicker';
import HeroCard from '../components/HeroCard';
import PlanInputs from '../components/PlanInputs';
import PlaceHero from '../components/PlaceHero';
import WalkabilityCard from '../components/WalkabilityCard';
import Wash from '../components/Wash';
import ScreenHeader from '../components/ScreenHeader';
import { StatusPill } from './JelajahScreen';
import { api, friendlyMessage } from '../services/ApiService';
import { arrivalPassed, buildLocalPrefill, openStatusNow, suggestOpeningSlot, validClock } from '../utils/partner';
import { addDays, clockOf, minutesLabel, todayJakarta } from '../utils/time';
import { syncReminders } from '../services/notificationSync';
import { getProfile } from '../services/profileStore';
import { accountKey } from '../utils/account';
import { useAuth } from '../context/AuthContext';
import { buildSchedulePayload, validateSchedule } from '../utils/validators';
import { useStyles } from '../theme';

export default function KulinerRencanaScreen({ navigation, route }) {
  const { place } = route.params;
  const [origin, setOrigin] = useState(route.params.origin || null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const { user } = useAuth();
  const [date, setDate] = useState(route.params.date || addDays(todayJakarta(), arrivalPassed(todayJakarta(), '12:00') ? 1 : 0));
  const [arrival, setArrival] = useState(route.params.arrival || '12:00');
  const [mode, setMode] = useState(route.params.mode || 'walk');
  const [plan, setPlan] = useState({ status: 'loading', data: null, message: '' });
  const seq = useRef(0);

  const { c, s } = useStyles((c) => ({
    screen: { flex: 1, backgroundColor: c.bg },
    content: { padding: 20, paddingTop: 24, paddingBottom: 40, gap: 16 },
    title: { fontSize: 16, lineHeight: 24, fontWeight: '800', color: c.onPrimary },
    result: { backgroundColor: c.surface, borderRadius: 20, padding: 14, gap: 8, marginTop: 12 },
    resultHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    cap: { fontSize: 11, lineHeight: 16, fontWeight: '700', color: c.inkMuted },
    time: { fontSize: 34, lineHeight: 38, fontWeight: '800', color: c.primaryText },
    body: { fontSize: 13, lineHeight: 19, color: c.inkMuted },
    loading: { fontSize: 13, lineHeight: 19, color: c.inkMuted, textAlign: 'center', paddingVertical: 8 },
  }));

  const clock = validClock(arrival);
  const passed = arrivalPassed(date, clock);

  const run = async () => {
    const mine = ++seq.current;
    if (!clock || passed || !origin) {
      setPlan({ status: 'idle', data: null, message: '' });
      return;
    }
    setPlan((prev) => ({ ...prev, status: 'loading' }));
    try {
      const data = await api.planCulinaryTrip({ placeId: place.id, origin, date, arrivalTime: clock, mode, radius: 500 });
      if (mine === seq.current) setPlan({ status: 'ready', data, message: '' });
    } catch (e) {
      if (mine === seq.current) setPlan({ status: 'down', data: null, message: friendlyMessage(e) });
    }
  };

  useEffect(() => {
    const timer = setTimeout(run, 350);
    return () => clearTimeout(timer);
  }, [date, arrival, mode, origin]);

  const planned = plan.data;
  const dest = buildLocalPrefill({ place, origin, mode, arrivalTime: clock || '12:00', date })?.destination;
  const values = { title: String(place.nama || '').slice(0, 80), origin, destination: dest, arrivalTime: clock || '', mode, repeat: 'once', date, weekdays: [], preparationMinutes: '' };
  const problems = validateSchedule(values);
  const canSave = Object.keys(problems).length === 0 && !passed && plan.status !== 'loading' && !saving;

  const open = planned?.openStatus;
  const closed = plan.status === 'ready' && open?.status === 'closed';
  const slot = closed && place.jamBuka ? suggestOpeningSlot({ openTime: place.jamBuka, arrival: clock, date }) : null;
  const useSlot = () => {
    if (!slot) return;
    setDate(slot.date);
    setArrival(slot.arrival);
  };

  const goBareng = () => {
    if (!origin || !clock || passed || !dest) return;
    navigation.navigate('FormBareng', {
      prefill: {
        title: `Makan di ${place.nama}`.slice(0, 80),
        destination: dest,
        date,
        arrivalTime: clock,
        mode,
        origin,
      },
    });
  };

  const confirmSave = () => {
    if (!canSave || arrivalPassed(date, clock)) return;
    if (!closed) {
      save();
      return;
    }
    const hours = place.jamBuka && place.jamTutup ? ` (jam buka ${place.jamBuka}–${place.jamTutup})` : '';
    Alert.alert('Tempat diperkirakan tutup', `${place.nama} diperkirakan tutup saat kamu tiba${hours}. Kamu yakin tetap menjadwalkan perjalanan ini?`, [
      { text: 'Batal', style: 'cancel' },
      { text: 'Tetap jadwalkan', style: 'destructive', onPress: save },
    ]);
  };

  const save = async () => {
    setSaving(true);
    setSaveError('');
    try {
      const profile = await getProfile(accountKey(user));
      const payload = buildSchedulePayload({ ...values, preparationMinutes: String(profile.defaultPrepMinutes ?? 15) });
      await api.createSchedule(payload);
      syncReminders(api).catch(() => {});
      navigation.navigate('Tabs', { screen: 'Jadwal' });
    } catch (e) {
      setSaveError(friendlyMessage(e));
      setSaving(false);
    }
  };
  const departAt = planned?.departure?.departAt;

  return (
    <SafeAreaView style={s.screen} edges={['top', 'bottom']}>
      <Wash height={260} />
      <View style={{ paddingHorizontal: 20, paddingTop: 16 }}>
        <ScreenHeader onBack={() => navigation.goBack()} title="Rencana perjalanan" />
      </View>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <PlaceHero place={place} status={openStatusNow(place.jamBuka, place.jamTutup).status} title={place.nama} />

        <HeroCard padding={18}>
          <Text style={s.title}>Atur jam berangkatmu</Text>
          <View style={{ marginTop: 12 }}>
            <PlacePicker compact onDark label="DARI" value={origin} onChange={setOrigin} allowGps placeholder="Cari lokasi awal" />
          </View>
          <PlanInputs
            date={date}
            onDate={setDate}
            arrival={arrival}
            onArrival={setArrival}
            mode={mode}
            onMode={setMode}
            passed={Boolean(clock) && passed}
          />

          {plan.status === 'loading' ? (
            <View style={s.result}>
              <Text style={s.loading}>Menghitung jam berangkat…</Text>
            </View>
          ) : null}

          {plan.status === 'ready' && planned ? (
            <View style={s.result}>
              <View style={s.resultHead}>
                <View>
                  <Text style={s.cap}>BERANGKAT</Text>
                  <Text style={s.time}>{departAt ? clockOf(departAt) : '--:--'}</Text>
                </View>
                {open?.status ? <StatusPill status={open.status} /> : null}
              </View>
              {planned.departure ? (
                <Text style={s.body}>Perjalanan {minutesLabel(planned.departure.totalMinutes)} termasuk cadangan.</Text>
              ) : (
                <Text style={s.body}>Jam berangkat belum bisa dihitung sekarang, tapi kamu tetap bisa menjadwalkan.</Text>
              )}
              {open?.message ? <Text style={s.body}>{open.message}</Text> : null}
              {slot ? <Button title={`Pakai jam buka (${slot.arrival}${slot.date !== date ? ', besok' : ''})`} icon="schedule" variant="tint" size="md" onPress={useSlot} /> : null}
            </View>
          ) : null}
        </HeroCard>

        {plan.status === 'down' ? (
          <Banner
            tone="info"
            icon="cloud-off"
            title="Perencana jam belum bisa dipakai"
            text={`${plan.message} Kamu tetap bisa menjadwalkan perjalanan ke tempat ini.`}
            actionLabel="Coba lagi"
            onAction={run}
          />
        ) : null}

        {plan.status === 'ready' && planned ? (
          <WalkabilityCard data={planned} walkMode={mode === 'walk'} unavailable={!planned.walkability} onRetry={run} />
        ) : null}

        {saveError ? <Banner tone="danger" text={saveError} /> : null}
        {!origin ? <Text style={s.body}>Pilih lokasi awal dulu supaya jam berangkat bisa dihitung dan jadwal bisa disimpan.</Text> : null}
        <Button title={saving ? 'Menyimpan…' : 'Jadwalkan perjalanan'} icon="event" disabled={!canSave} onPress={confirmSave} />
        <Button
          title="Ajak berangkat bareng"
          icon="groups"
          variant="tint"
          disabled={saving || !origin || !clock || passed || !dest}
          onPress={goBareng}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
