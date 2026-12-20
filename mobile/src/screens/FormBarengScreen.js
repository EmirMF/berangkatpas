import { useEffect, useState } from 'react';
import { View, ScrollView, Pressable, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Text from '../components/Text';
import Icon from '../components/Icon';
import Button from '../components/Button';
import Banner from '../components/Banner';
import Wash from '../components/Wash';
import PlacePicker from '../components/PlacePicker';
import MemberFields from '../components/MemberFields';
import DatePickerSheet from '../components/DatePickerSheet';
import ScreenHeader from '../components/ScreenHeader';
import useForm from '../hooks/useForm';
import { useAuth } from '../context/AuthContext';
import { api, friendlyMessage } from '../services/ApiService';
import { syncReminders } from '../services/notificationSync';
import { getProfile } from '../services/profileStore';
import { accountKey } from '../utils/account';
import { arrivalPassed } from '../utils/partner';
import { buildMeetupPayload, MEETUP_TITLE_MAX, validateMeetupForm } from '../utils/meetup';
import { addDays, formatDate, todayJakarta } from '../utils/time';
import { useStyles } from '../theme';
import { hairline, softShadow } from '../theme/effects';

const DEFAULT_CLOCK = '19:00';

function initialValues(editing, prefill) {
  if (editing) {
    return {
      title: editing.title,
      destination: editing.destination,
      date: editing.date,
      arrivalTime: editing.arrivalTime,
    };
  }
  const today = todayJakarta();
  return {
    title: '',
    destination: null,
    date: arrivalPassed(today, DEFAULT_CLOCK) ? addDays(today, 1) : today,
    arrivalTime: DEFAULT_CLOCK,
    displayName: '',
    origin: null,
    mode: 'motorcycle',
    preparationMinutes: '15',
    hideOrigin: true,
    ...(prefill || {}),
  };
}

export default function FormBarengScreen({ navigation, route }) {
  const editing = route.params?.meetup || null;
  const prefill = !editing ? route.params?.prefill || null : null;
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState('');
  const [pickDate, setPickDate] = useState(false);
  const { c, s } = useStyles((c) => ({
    screen: { flex: 1, backgroundColor: c.bg },
    content: { padding: 20, paddingTop: 24, paddingBottom: 40, gap: 24 },
    section: { gap: 12 },
    sectionTitle: { fontSize: 14, lineHeight: 20, fontWeight: '800' },
    note: { fontSize: 12, lineHeight: 16, color: c.inkMuted },
    error: { fontSize: 12, lineHeight: 16, color: c.danger },
    places: { backgroundColor: c.surface, borderRadius: 24, paddingHorizontal: 16, paddingVertical: 4, borderWidth: 1, borderColor: hairline(c), ...softShadow },
    pair: { flexDirection: 'row', gap: 10 },
    box: { flex: 1, minWidth: 0, backgroundColor: c.surface, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 12, borderWidth: 1, borderColor: hairline(c), ...softShadow },
    dateBox: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    timeCard: { width: 132, backgroundColor: c.primaryTint, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 12 },
    cap: { fontSize: 11, lineHeight: 16, fontWeight: '700', color: c.inkMuted, letterSpacing: 0.5 },
    value: { fontSize: 15, lineHeight: 22, fontWeight: '700' },
    nameInput: { fontSize: 16, lineHeight: 22, fontWeight: '700', color: c.ink, padding: 0, fontFamily: 'PlusJakartaSans_700Bold' },
    timeInput: { fontSize: 24, lineHeight: 30, color: c.primaryText, padding: 0, fontFamily: 'PlusJakartaSans_800ExtraBold' },
  }));

  const form = useForm(initialValues(editing, prefill), (v) => validateMeetupForm(v, { editing: Boolean(editing) }));
  const { values, errors, setValue } = form;
  const { user } = useAuth();
  const userKey = accountKey(user);

  useEffect(() => {
    if (editing) return;
    getProfile(userKey).then((p) => {
      if (p.name) setValue('displayName', p.name);
      if (!prefill?.mode) setValue('mode', p.defaultMode);
      setValue('preparationMinutes', String(p.defaultPrepMinutes));
    });
  }, [userKey]);

  const save = form.handleSubmit(async (v) => {
    setBusy(true);
    setServerError('');
    try {
      if (editing) {
        await api.updateMeetup(editing.id, buildMeetupPayload(v, { editing: true }));
        syncReminders(api).catch(() => {});
        navigation.goBack();
        return;
      }
      const created = await api.createMeetup(buildMeetupPayload(v));
      syncReminders(api).catch(() => {});
      navigation.replace('BarengDetail', { meetupId: created.id, title: created.title });
    } catch (e) {
      setServerError(friendlyMessage(e));
      setBusy(false);
    }
  });

  return (
    <SafeAreaView style={s.screen} edges={['top', 'bottom']}>
      <Wash height={240} />
      <View style={{ paddingHorizontal: 20, paddingTop: 24 }}>
        <ScreenHeader onBack={() => navigation.goBack()} title={editing ? 'Ubah acara' : 'Acara bareng baru'} />
      </View>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        {serverError ? <Banner tone="danger" icon="error-outline" text={serverError} /> : null}

        <View style={s.section}>
          <Text style={s.sectionTitle}>Acara</Text>
          <View style={s.box}>
            <Text style={s.cap}>NAMA ACARA</Text>
            <TextInput
              style={s.nameInput}
              value={values.title}
              onChangeText={form.handleChange('title')}
              placeholder="Contoh: Kumpul di Braga"
              placeholderTextColor={c.inkMuted}
              maxLength={MEETUP_TITLE_MAX}
              accessibilityLabel="Nama acara"
            />
          </View>
          {errors.title ? <Text style={s.error}>{errors.title}</Text> : null}

          <View style={s.places}>
            <PlacePicker compact tone="secondary" label="TITIK TEMU" value={values.destination} onChange={(p) => setValue('destination', p)} error={errors.destination} />
          </View>

          <View style={s.pair}>
            <Pressable accessibilityRole="button" accessibilityLabel="Tanggal acara" onPress={() => setPickDate(true)} style={[s.box, s.dateBox]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.cap}>TANGGAL</Text>
                <Text style={s.value} numberOfLines={1}>{formatDate(values.date)}</Text>
              </View>
              <Icon name="event" size={20} color={c.primaryText} />
            </Pressable>
            <View style={s.timeCard}>
              <Text style={[s.cap, { color: c.primaryText }]}>JAM KUMPUL</Text>
              <TextInput
                style={s.timeInput}
                value={values.arrivalTime}
                onChangeText={(v) => form.setValue('arrivalTime', v.replace(/[^0-9:]/g, '').slice(0, 5))}
                placeholder="19:00"
                placeholderTextColor={c.inkMuted}
                keyboardType="numbers-and-punctuation"
                maxLength={5}
                accessibilityLabel="Jam kumpul (WIB)"
              />
            </View>
          </View>
          {errors.date ? <Text style={s.error}>{errors.date}</Text> : null}
          {errors.arrivalTime ? <Text style={s.error}>{errors.arrivalTime}</Text> : null}
        </View>

        {editing ? (
          <Text style={s.note}>Mengubah acara akan memperbarui jadwal dan jam berangkat semua peserta berakun.</Text>
        ) : (
          <View style={s.section}>
            <Text style={s.sectionTitle}>Keberangkatanmu</Text>
            <MemberFields values={values} errors={errors} setValue={setValue} withPrep withHide />
          </View>
        )}

        <Button title={busy ? 'Menyimpan…' : editing ? 'Simpan perubahan' : 'Buat acara'} onPress={save} disabled={busy} />
      </ScrollView>
      <DatePickerSheet
        visible={pickDate}
        value={values.date}
        min={todayJakarta()}
        onPick={(d) => {
          setValue('date', d);
          setPickDate(false);
        }}
        onClose={() => setPickDate(false)}
      />
    </SafeAreaView>
  );
}
