import { useEffect, useState } from 'react';
import { View, ScrollView, Alert, TextInput, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Text from '../components/Text';
import Button from '../components/Button';
import DatePickerSheet from '../components/DatePickerSheet';
import Chip from '../components/Chip';
import Banner from '../components/Banner';
import Wash from '../components/Wash';
import PlacePicker from '../components/PlacePicker';
import Segmented from '../components/Segmented';
import Stepper from '../components/Stepper';
import Icon from '../components/Icon';
import ScreenHeader from '../components/ScreenHeader';
import useForm from '../hooks/useForm';
import { api, friendlyMessage } from '../services/ApiService';
import { syncReminders } from '../services/notificationSync';
import { getProfile } from '../services/profileStore';
import { accountKey } from '../utils/account';
import { useAuth } from '../context/AuthContext';
import { TIME_PATTERN, buildSchedulePayload, normalizeTime, prefillToForm, scheduleToForm, validateSchedule } from '../utils/validators';
import { arrivalPassed } from '../utils/partner';
import { DAY_SHORT, formatDate, todayJakarta } from '../utils/time';
import { useStyles } from '../theme';
import { hairline, softShadow, warnText } from '../theme/effects';

const TIME_OK = TIME_PATTERN;
const PASSED_TIME = 'Jam tiba itu sudah lewat. Pilih jam yang lebih akhir atau tanggal lain.';

const MODES = [
  { key: 'walk', label: 'Jalan kaki', icon: 'directions-walk' },
  { key: 'motorcycle', label: 'Motor', icon: 'two-wheeler' },
  { key: 'car', label: 'Mobil', icon: 'directions-car' },
];

function SectionHead({ icon, bg, fg, title, sub, s }) {
  return (
    <View style={s.head}>
      <View style={[s.headIcon, { backgroundColor: bg }]}>
        <Icon name={icon} size={20} color={fg} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.headTitle}>{title}</Text>
        {sub ? <Text style={s.note}>{sub}</Text> : null}
      </View>
    </View>
  );
}

export default function FormJadwalScreen({ navigation, route }) {
  const editing = route.params?.schedule || null;
  const prefill = !editing ? route.params?.prefill || null : null;
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState('');
  const [dateOpen, setDateOpen] = useState(false);
  const { c, s } = useStyles((c) => ({
    screen: { flex: 1, backgroundColor: c.bg },
    content: { padding: 20, paddingTop: 24, paddingBottom: 40, gap: 14 },
    group: { gap: 8 },
    card: { backgroundColor: c.surface, borderRadius: 24, padding: 16, gap: 12, borderWidth: 1, borderColor: hairline(c), ...softShadow },
    head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    headIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    headTitle: { fontSize: 15, lineHeight: 22, fontWeight: '800' },
    lead: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: c.inkMuted, paddingHorizontal: 4 },
    label: { fontSize: 13, lineHeight: 20, fontWeight: '700' },
    timeBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 72, backgroundColor: c.surface, borderWidth: 1, borderColor: c.borderStrong, borderRadius: 20, paddingHorizontal: 20 },
    timeInput: { flex: 1, fontSize: 40, lineHeight: 48, color: c.ink, fontFamily: 'PlusJakartaSans_800ExtraBold', letterSpacing: -1, padding: 0 },
    note: { fontSize: 12, lineHeight: 16, color: c.inkMuted },
    error: { fontSize: 12, lineHeight: 16, color: c.danger },
    row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
    days: { flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
    places: { backgroundColor: c.surface, borderRadius: 24, paddingHorizontal: 16, paddingVertical: 4, borderWidth: 1, borderColor: hairline(c), ...softShadow },
    divider: { height: 1, backgroundColor: hairline(c) },
    pair: { flexDirection: 'row', gap: 10 },
    nameBox: { flex: 1, minWidth: 0, backgroundColor: c.surface, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 12, borderWidth: 1, borderColor: hairline(c), ...softShadow },
    timeCard: { width: 132, backgroundColor: c.accentTint, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 12 },
    cap: { fontSize: 11, lineHeight: 16, fontWeight: '700', color: c.inkMuted, letterSpacing: 0.5 },
    nameInput: { fontSize: 16, lineHeight: 22, includeFontPadding: false, textAlignVertical: 'center', fontWeight: '700', color: c.ink, padding: 0, fontFamily: 'PlusJakartaSans_700Bold' },
    timeInput2: { fontSize: 24, lineHeight: 30, includeFontPadding: false, textAlignVertical: 'center', color: c.ink, padding: 0, fontFamily: 'PlusJakartaSans_800ExtraBold' },
    prepCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, backgroundColor: c.surface, borderRadius: 24, paddingHorizontal: 16, paddingVertical: 14, borderWidth: 1, borderColor: hairline(c), ...softShadow },
    dateField: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52, borderWidth: 1, borderColor: c.border, borderRadius: 20, paddingHorizontal: 16, backgroundColor: c.surface },
    dateErr: { borderColor: c.danger, borderWidth: 2 },
    dateText: { flex: 1, fontSize: 15, lineHeight: 22, fontWeight: '600' },
    prepTitle: { fontSize: 15, lineHeight: 22, fontWeight: '800' },
  }));

  const isUnchanged = (v) =>
    Boolean(editing) && v.date === editing.date && normalizeTime(v.arrivalTime) === editing.arrivalTime;

  const form = useForm(
    editing
      ? scheduleToForm(editing)
      : {
          title: '',
          origin: null,
          destination: null,
          arrivalTime: '08:00',
          mode: 'motorcycle',
          repeat: 'weekly',
          date: todayJakarta(),
          weekdays: [1, 2, 3, 4, 5],
          preparationMinutes: '15',
          ...(prefill ? prefillToForm(prefill) : {}),
        },
    (v) => {
      const e = validateSchedule(v);
      if (v.repeat === 'once' && !e.date && !e.arrivalTime && !isUnchanged(v)) {
        if (v.date < todayJakarta()) e.date = 'Tanggal sudah lewat. Pilih hari ini atau sesudahnya.';
        else if (arrivalPassed(v.date, normalizeTime(v.arrivalTime))) e.arrivalTime = PASSED_TIME;
      }
      return e;
    }
  );
  const { values, errors, setValue } = form;
  const timePassed =
    values.repeat === 'once' &&
    TIME_OK.test(String(values.arrivalTime || '').trim()) &&
    values.date >= todayJakarta() &&
    !isUnchanged(values) &&
    arrivalPassed(values.date, normalizeTime(values.arrivalTime));
  const { user } = useAuth();
  const userKey = accountKey(user);
  useEffect(() => {
    if (editing) return;
    getProfile(userKey).then((p) => {
      if (!prefill?.mode) setValue('mode', p.defaultMode);
      setValue('preparationMinutes', String(p.defaultPrepMinutes));
    });
  }, [userKey]);

  const toggleDay = (d) => {
    const has = values.weekdays.includes(d);
    setValue('weekdays', has ? values.weekdays.filter((x) => x !== d) : [...values.weekdays, d]);
  };

  const save = form.handleSubmit(async (v) => {
    setBusy(true);
    setServerError('');
    try {
      const payload = buildSchedulePayload(v);
      if (editing) await api.updateSchedule(editing.id, payload);
      else await api.createSchedule(payload);
      syncReminders(api).catch(() => {});
      navigation.goBack();
    } catch (e) {
      setServerError(friendlyMessage(e));
      setBusy(false);
    }
  });

  const remove = () => {
    Alert.alert('Nonaktifkan jadwal', 'Jadwal ini tidak akan diingatkan lagi. Lanjutkan?', [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Nonaktifkan',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            await api.deleteSchedule(editing.id);
            syncReminders(api).catch(() => {});
            navigation.popToTop();
          } catch (e) {
            setServerError(friendlyMessage(e));
            setBusy(false);
          }
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={s.screen} edges={['top', 'bottom']}>
      <Wash height={240} />
      <View style={{ paddingHorizontal: 20, paddingTop: 24 }}>
        <ScreenHeader onBack={() => navigation.goBack()} title={editing ? 'Ubah jadwal' : 'Jadwal baru'} />
      </View>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        {serverError ? <Banner tone="danger" icon="error-outline" text={serverError} /> : null}

        <Text style={s.lead}>Isi tujuan dan jam tiba, jam berangkatnya kami hitung.</Text>

        <View style={s.places}>
          <PlacePicker compact tone="primary" label="DARI" value={values.origin} onChange={(p) => setValue('origin', p)} error={errors.origin} allowGps />
          <View style={s.divider} />
          <PlacePicker compact tone="secondary" label="KE" value={values.destination} onChange={(p) => setValue('destination', p)} error={errors.destination} />
        </View>

        <View style={s.pair}>
          <View style={s.nameBox}>
            <Text style={s.cap}>NAMA</Text>
            <TextInput
              style={s.nameInput}
              value={values.title}
              onChangeText={form.handleChange('title')}
              placeholder="Opsional"
              placeholderTextColor={c.inkMuted}
              maxLength={80}
              accessibilityLabel="Nama jadwal"
            />
          </View>
          <View style={s.timeCard}>
            <Text style={[s.cap, { color: warnText(c) }]}>TIBA PUKUL</Text>
            <TextInput
              style={s.timeInput2}
              value={values.arrivalTime}
              onChangeText={form.handleChange('arrivalTime')}
              placeholder="08:00"
              placeholderTextColor={c.inkMuted}
              keyboardType="numbers-and-punctuation"
              maxLength={5}
              accessibilityLabel="Harus tiba pukul (WIB)"
            />
          </View>
        </View>
        {errors.title ? <Text style={s.error}>{errors.title}</Text> : null}
        {errors.arrivalTime ? <Text style={s.error}>{errors.arrivalTime}</Text> : null}
        {!errors.arrivalTime && timePassed ? <Text style={s.error}>{PASSED_TIME}</Text> : null}

        <View style={s.card}>
          <SectionHead s={s} icon="commute" bg={c.successTint} fg={c.success} title="Moda" sub="Estimasi mengikuti moda" />
          <Segmented options={MODES} value={values.mode} onChange={(m) => setValue('mode', m)} />
          {values.mode === 'motorcycle' ? (
            <Text style={s.note}>Estimasi motor memakai profil rute mobil, jadi hanya perkiraan.</Text>
          ) : null}
        </View>

        <View style={s.card}>
          <SectionHead s={s} icon="event-repeat" bg={c.secondaryTint} fg={c.secondaryText} title="Ulangi" sub="Pilih hari atau sekali jalan" />
          <View style={s.row}>
            <Chip soft label="Berulang" selected={values.repeat === 'weekly'} onPress={() => setValue('repeat', 'weekly')} />
            <Chip soft label="Sekali jalan" selected={values.repeat === 'once'} onPress={() => {
              setValue('repeat', 'once');
              if (!/^\d{4}-\d{2}-\d{2}$/.test(values.date || '')) setValue('date', todayJakarta());
            }} />
          </View>
          {values.repeat === 'weekly' ? (
            <>
              <View style={s.days}>
                {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                  <Chip key={d} round label={DAY_SHORT[d]} selected={values.weekdays.includes(d)} onPress={() => toggleDay(d)} />
                ))}
              </View>
              {errors.weekdays ? <Text style={s.error}>{errors.weekdays}</Text> : null}
            </>
          ) : (
            <View style={{ gap: 8 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Tanggal perjalanan"
                onPress={() => setDateOpen(true)}
                style={[s.dateField, errors.date && s.dateErr]}
              >
                <Icon name="event" size={20} color={c.inkMuted} />
                <Text style={s.dateText}>{formatDate(values.date)}</Text>
                <Icon name="expand-more" size={20} color={c.inkMuted} />
              </Pressable>
              {errors.date ? <Text style={s.error}>{errors.date}</Text> : null}
              <DatePickerSheet
                visible={dateOpen}
                value={values.date}
                min={todayJakarta()}
                onPick={(d) => {
                  setValue('date', d);
                  setDateOpen(false);
                }}
                onClose={() => setDateOpen(false)}
              />
            </View>
          )}
        </View>

        <View>
          <View style={s.prepCard}>
            <View style={[s.headIcon, { backgroundColor: c.accentTint }]}>
              <Icon name="alarm" size={20} color={warnText(c)} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.prepTitle}>Waktu bersiap</Text>
              <Text style={s.note}>Sebelum berangkat, 0 sampai 120 menit</Text>
            </View>
            <Stepper inline value={values.preparationMinutes} onChange={(v) => setValue('preparationMinutes', v)} />
          </View>
          {errors.preparationMinutes ? <Text style={[s.error, { marginTop: 8 }]}>{errors.preparationMinutes}</Text> : null}
        </View>

        <Button title={busy ? 'Menyimpan…' : 'Simpan'} onPress={save} disabled={busy} />
        {editing ? <Button title="Nonaktifkan jadwal" icon="delete-outline" variant="danger" onPress={remove} disabled={busy} /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}
