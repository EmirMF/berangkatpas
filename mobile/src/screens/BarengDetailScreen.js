import { useCallback, useEffect, useMemo, useState } from 'react';
import { View, ScrollView, Pressable, RefreshControl, Alert, Share } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import Text from '../components/Text';
import Icon from '../components/Icon';
import Card from '../components/Card';
import Banner from '../components/Banner';
import Button from '../components/Button';
import HeroCard from '../components/HeroCard';
import StateView from '../components/StateView';
import Wash from '../components/Wash';
import ScreenHeader from '../components/ScreenHeader';
import MemberFormSheet from '../components/MemberFormSheet';
import { api, friendlyMessage } from '../services/ApiService';
import { syncReminders } from '../services/notificationSync';
import {
  MAX_MEMBERS,
  MODE_ICON,
  MODE_LABEL,
  buildMemberPayload,
  buildShareMessage,
  formatCode,
  groupSummary,
  originLine,
  roleLabel,
  shortDate,
  statusMeta,
} from '../utils/meetup';
import { clockOf, minutesLabel, todayJakarta } from '../utils/time';
import { TAB_SPACE, useStyles } from '../theme';
import { hairline, modeTone, softShadow } from '../theme/effects';

const POLL_MS = 45000;
const GUEST_BLANK = { displayName: '', origin: null, mode: 'walk' };

function StatusPill({ status }) {
  const meta = statusMeta(status);
  const { s } = useStyles((c) => ({
    pill: { alignSelf: 'flex-start', paddingHorizontal: 10, height: 24, borderRadius: 12, justifyContent: 'center' },
    primary: { backgroundColor: c.primaryTint },
    success: { backgroundColor: c.successTint },
    muted: { backgroundColor: c.bg, borderWidth: 1, borderColor: c.border },
    text: { fontSize: 11, fontWeight: '800' },
    textPrimary: { color: c.primaryText },
    textSuccess: { color: c.success },
    textMuted: { color: c.inkMuted },
  }));
  const tone = meta.tone;
  return (
    <View style={[s.pill, s[tone]]}>
      <Text style={[s.text, tone === 'primary' ? s.textPrimary : tone === 'success' ? s.textSuccess : s.textMuted]}>{meta.label}</Text>
    </View>
  );
}

export default function BarengDetailScreen({ navigation, route }) {
  const { meetupId, title } = route.params;
  const [meetup, setMeetup] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(null);

  const { c, s } = useStyles((c) => ({
    screen: { flex: 1, backgroundColor: c.bg },
    content: { padding: 20, paddingTop: 24, paddingBottom: TAB_SPACE, gap: 16 },
    heroTitle: { fontSize: 24, lineHeight: 30, fontWeight: '800', color: c.onPrimary },
    heroMeta: { fontSize: 14, lineHeight: 20, marginTop: 4, color: c.onPrimary, opacity: 0.92 },
    heroDivider: { height: 1, backgroundColor: 'rgba(255,255,255,0.25)', marginVertical: 14 },
    codeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
    codeCap: { fontSize: 11, lineHeight: 16, fontWeight: '800', color: c.onPrimary, opacity: 0.85, letterSpacing: 0.5 },
    code: { fontSize: 32, lineHeight: 38, fontWeight: '800', letterSpacing: 3, color: c.onPrimary },
    shareBtn: { height: 48, paddingHorizontal: 18, borderRadius: 24, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
    shareText: { fontSize: 14, fontWeight: '800', color: c.primaryText },
    summary: { gap: 10 },
    sumRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    sumTile: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: c.primaryTint },
    sumCap: { fontSize: 11, lineHeight: 16, fontWeight: '700', color: c.inkMuted, letterSpacing: 0.5 },
    sumVal: { fontSize: 14, lineHeight: 20, fontWeight: '700' },
    head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    headTitle: { fontSize: 15, lineHeight: 20, fontWeight: '800' },
    member: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.surface, borderRadius: 24, borderWidth: 1, borderColor: hairline(c), padding: 14, ...softShadow },
    avatar: { width: 44, height: 44, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    name: { flexShrink: 1, fontSize: 15, lineHeight: 20, fontWeight: '800' },
    role: { fontSize: 10, fontWeight: '800', color: c.secondaryText, backgroundColor: c.secondaryTint, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, overflow: 'hidden' },
    meta: { fontSize: 12, lineHeight: 16, color: c.inkMuted },
    time: { fontSize: 22, lineHeight: 28, fontWeight: '800', textAlign: 'right' },
    timeSub: { fontSize: 11, lineHeight: 14, color: c.inkMuted, textAlign: 'right' },
    noTime: { fontSize: 12, lineHeight: 16, color: c.inkMuted, textAlign: 'right', maxWidth: 96 },
    iconBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg },
    actions: { gap: 10 },
  }));

  const summary = useMemo(() => groupSummary(meetup), [meetup]);
  const me = meetup ? meetup.members.find((m) => m.isMe) : null;
  const isToday = meetup ? meetup.date === todayJakarta() : false;

  const fetchMeetup = useCallback(async () => {
    const res = await api.getMeetup(meetupId);
    setMeetup(res);
    setError('');
    return res;
  }, [meetupId]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      await fetchMeetup();
    } catch (e) {
      setError(friendlyMessage(e));
    }
    setLoading(false);
  }, [fetchMeetup]);

  const quietRefresh = useCallback(async () => {
    try {
      await fetchMeetup();
    } catch (e) {
      setActionError(friendlyMessage(e));
    }
  }, [fetchMeetup]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useEffect(() => {
    if (!meetup || !isToday || summary.allArrived) return undefined;
    const timer = setInterval(quietRefresh, POLL_MS);
    return () => clearInterval(timer);
  }, [meetup && meetup.id, isToday, summary.allArrived, quietRefresh]);

  const pull = async () => {
    setRefreshing(true);
    setActionError('');
    await quietRefresh();
    setRefreshing(false);
  };

  const afterChange = async () => {
    syncReminders(api).catch(() => {});
    await quietRefresh();
  };

  const share = async () => {
    try {
      await Share.share({ message: buildShareMessage(meetup) });
    } catch {
      setActionError('Tidak dapat membuka menu bagikan.');
    }
  };

  const guard = async (fn) => {
    setBusy(true);
    setActionError('');
    try {
      await fn();
      return true;
    } catch (e) {
      setActionError(friendlyMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submitSelf = async (values) => {
    const payload = { ...buildMemberPayload(values, { withPrep: true, withHide: true }), status: values.status };
    setSheet((p) => ({ ...p, busy: true, error: '' }));
    try {
      await api.updateMeetupMember(meetup.id, meetup.myMemberId, payload);
      setSheet(null);
      await afterChange();
    } catch (e) {
      setSheet((p) => ({ ...p, busy: false, error: friendlyMessage(e) }));
    }
  };

  const submitGuest = async (values) => {
    setSheet((p) => ({ ...p, busy: true, error: '' }));
    try {
      await api.addMeetupGuest(meetup.id, buildMemberPayload(values));
      setSheet(null);
      await afterChange();
    } catch (e) {
      setSheet((p) => ({ ...p, busy: false, error: friendlyMessage(e) }));
    }
  };

  const submitEditGuest = async (values) => {
    const payload = { ...buildMemberPayload(values), status: values.status };
    setSheet((p) => ({ ...p, busy: true, error: '' }));
    try {
      await api.updateMeetupMember(meetup.id, sheet.memberId, payload);
      setSheet(null);
      await afterChange();
    } catch (e) {
      setSheet((p) => ({ ...p, busy: false, error: friendlyMessage(e) }));
    }
  };

  const openSelf = () => {
    if (!me) return;
    setSheet({
      kind: 'self',
      initial: {
        displayName: me.displayName,
        origin: me.origin || null,
        mode: me.mode,
        hideOrigin: me.hideOrigin,
        preparationMinutes: String(me.preparationMinutes ?? 0),
        status: me.status,
      },
    });
  };

  const openEditGuest = (m) =>
    setSheet({ kind: 'editGuest', memberId: m.id, initial: { displayName: m.displayName, origin: m.origin || null, mode: m.mode, status: m.status } });

  const openGuest = () => setSheet({ kind: 'guest', initial: GUEST_BLANK });

  const removeMember = (m) => {
    Alert.alert('Keluarkan peserta', `${m.displayName} akan dikeluarkan dari acara ini. Lanjutkan?`, [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Keluarkan',
        style: 'destructive',
        onPress: () => guard(async () => {
          await api.removeMeetupMember(meetup.id, m.id);
          await afterChange();
        }),
      },
    ]);
  };

  const leave = () => {
    Alert.alert('Keluar dari grup', 'Jadwal tertaut milikmu akan dinonaktifkan. Lanjutkan?', [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Keluar',
        style: 'destructive',
        onPress: async () => {
          const ok = await guard(async () => {
            await api.removeMeetupMember(meetup.id, meetup.myMemberId);
            syncReminders(api).catch(() => {});
          });
          if (ok) navigation.goBack();
        },
      },
    ]);
  };

  const cancelMeetup = () => {
    Alert.alert('Batalkan acara', 'Acara dan semua jadwal tertaut milik peserta akan dinonaktifkan. Lanjutkan?', [
      { text: 'Kembali', style: 'cancel' },
      {
        text: 'Batalkan acara',
        style: 'destructive',
        onPress: async () => {
          const ok = await guard(async () => {
            await api.deleteMeetup(meetup.id);
            syncReminders(api).catch(() => {});
          });
          if (ok) navigation.goBack();
        },
      },
    ]);
  };

  const openMySchedule = () => {
    if (!meetup.myScheduleId) return;
    navigation.navigate('Detail', {
      scheduleId: meetup.myScheduleId,
      date: meetup.date,
      title: meetup.title,
      meetup,
      schedule: me
        ? { id: meetup.myScheduleId, title: meetup.title, origin: me.origin, destination: meetup.destination, mode: me.mode, arrivalTime: meetup.arrivalTime, date: meetup.date }
        : undefined,
    });
  };

  const renderMember = (m) => {
    const tone = modeTone(c, m.mode);
    const rec = m.recommendation;
    const place = originLine(m);
    const role = roleLabel(m);
    const canRemove = meetup.isHost && !m.isMe;
    const canEdit = meetup.isHost && m.isGuest;
    return (
      <View key={m.id} style={s.member} accessibilityLabel={`Peserta ${m.displayName}`}>
        <View style={[s.avatar, { backgroundColor: tone.bg }]}>
          <Icon name={MODE_ICON[m.mode] || 'person'} size={24} color={tone.fg} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <View style={s.nameRow}>
            <Text style={s.name} numberOfLines={1}>{m.displayName}</Text>
            {role ? <Text style={s.role}>{role}</Text> : null}
          </View>
          <Text style={s.meta} numberOfLines={1}>{[MODE_LABEL[m.mode], place].filter(Boolean).join(' · ')}</Text>
          <StatusPill status={m.status} />
        </View>
        <View style={{ alignItems: 'flex-end', gap: 6 }}>
          {rec && rec.departAt ? (
            <View>
              <Text style={s.time}>{clockOf(rec.departAt)}</Text>
              <Text style={s.timeSub}>
                {minutesLabel(rec.totalMinutes)}{rec.weatherMinutes > 0 ? ` · hujan +${Math.round(rec.weatherMinutes)}` : ''}
              </Text>
            </View>
          ) : (
            <Text style={s.noTime}>Estimasi belum tersedia</Text>
          )}
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {canEdit ? (
              <Pressable accessibilityRole="button" accessibilityLabel={`Ubah ${m.displayName}`} onPress={() => openEditGuest(m)} style={s.iconBtn} disabled={busy}>
                <Icon name="edit" size={18} color={c.primaryText} />
              </Pressable>
            ) : null}
            {canRemove ? (
              <Pressable accessibilityRole="button" accessibilityLabel={`Keluarkan ${m.displayName}`} onPress={() => removeMember(m)} style={s.iconBtn} disabled={busy}>
                <Icon name="close" size={18} color={c.danger} />
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    );
  };

  const full = meetup ? meetup.memberCount >= (meetup.maxMembers || MAX_MEMBERS) : false;

  return (
    <SafeAreaView style={s.screen} edges={['top', 'bottom']}>
      <Wash height={260} />
      <View style={{ paddingHorizontal: 20, paddingTop: 16 }}>
        <ScreenHeader onBack={() => navigation.goBack()} title={title || 'Berangkat bareng'} />
      </View>
      <StateView loading={loading && !meetup} error={!meetup ? error : ''} onRetry={load}>
        {meetup ? (
          <ScrollView
            contentContainerStyle={s.content}
            keyboardShouldPersistTaps="handled"
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} />}
          >
            {actionError ? <Banner tone="danger" icon="error-outline" text={actionError} /> : null}
            {summary.allArrived ? <Banner tone="ok" text="Semua peserta sudah sampai di titik temu." /> : null}

            <HeroCard>
              <Text style={s.heroTitle} numberOfLines={2}>{meetup.title}</Text>
              <Text style={s.heroMeta} numberOfLines={2}>
                {(meetup.destination && meetup.destination.label) || 'Titik temu'}
              </Text>
              <Text style={s.heroMeta}>{shortDate(meetup.date)} · kumpul {meetup.arrivalTime}</Text>
              <View style={s.heroDivider} />
              <View style={s.codeRow}>
                <View>
                  <Text style={s.codeCap}>KODE GABUNG</Text>
                  <Text style={s.code} accessibilityLabel={`Kode gabung ${meetup.code}`}>{formatCode(meetup.code)}</Text>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel="Bagikan ke chat" style={s.shareBtn} onPress={share}>
                  <Icon name="share" size={20} color={c.primaryText} />
                  <Text style={s.shareText}>Bagikan</Text>
                </Pressable>
              </View>
            </HeroCard>

            {summary.first ? (
              <Card>
                <View style={s.summary}>
                  <View style={s.sumRow}>
                    <View style={s.sumTile}>
                      <Icon name="alarm" size={18} color={c.primaryText} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={s.sumCap}>PALING AWAL BERANGKAT</Text>
                      <Text style={s.sumVal} numberOfLines={1}>{summary.first.name} · {clockOf(summary.first.departAt)}</Text>
                    </View>
                  </View>
                  {summary.last && summary.last.name !== summary.first.name ? (
                    <View style={s.sumRow}>
                      <View style={s.sumTile}>
                        <Icon name="swap-horiz" size={18} color={c.primaryText} />
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={s.sumCap}>SELISIH BERANGKAT</Text>
                        <Text style={s.sumVal} numberOfLines={1}>
                          {minutesLabel(summary.spreadMinutes)} · terakhir {summary.last.name} {clockOf(summary.last.departAt)}
                        </Text>
                      </View>
                    </View>
                  ) : null}
                  <View style={s.sumRow}>
                    <View style={s.sumTile}>
                      <Icon name="flag" size={18} color={c.primaryText} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={s.sumCap}>PROGRES</Text>
                      <Text style={s.sumVal}>
                        {summary.counts.arrived} sampai · {summary.counts.departed} di jalan · {summary.counts.planned} belum berangkat
                      </Text>
                    </View>
                  </View>
                </View>
              </Card>
            ) : null}
            {summary.unresolved > 0 ? (
              <Banner text={`${summary.unresolved} peserta belum bisa dihitung estimasinya. Tarik ke bawah untuk menyegarkan.`} />
            ) : null}

            <View style={s.head}>
              <Text style={s.headTitle}>Peserta ({meetup.memberCount}/{meetup.maxMembers || MAX_MEMBERS})</Text>
              <Text style={s.meta}>urut jam berangkat</Text>
            </View>
            {meetup.members.map(renderMember)}

            <View style={s.actions}>
              {me ? <Button title="Ubah keberangkatanku" icon="tune" variant="outline" disabled={busy} onPress={openSelf} /> : null}
              {meetup.myScheduleId ? <Button title="Buka detail jadwalku" icon="event" variant="tint" disabled={busy} onPress={openMySchedule} /> : null}
              {meetup.isHost ? (
                <>
                  <Button title={full ? 'Grup penuh' : 'Tambah teman manual'} icon="person-add" variant="tint" disabled={busy || full} onPress={openGuest} />
                  <Button title="Ubah acara" icon="edit" variant="outline" disabled={busy} onPress={() => navigation.navigate('FormBareng', { meetup })} />
                  <Button title="Batalkan acara" icon="delete-outline" variant="danger" disabled={busy} onPress={cancelMeetup} />
                </>
              ) : (
                <Button title="Keluar dari grup" icon="logout" variant="danger" disabled={busy} onPress={leave} />
              )}
            </View>
          </ScrollView>
        ) : null}
      </StateView>

      <MemberFormSheet
        visible={Boolean(sheet)}
        title={sheet && sheet.kind === 'guest' ? 'Tambah teman manual' : sheet && sheet.kind === 'editGuest' ? 'Ubah peserta' : 'Ubah keberangkatanku'}
        subtitle={sheet && sheet.kind === 'guest' ? 'Teman tanpa akun. Kamu yang mengatur data keberangkatannya.' : undefined}
        submitLabel={sheet && sheet.kind === 'guest' ? 'Tambahkan' : 'Simpan'}
        initial={sheet ? sheet.initial : GUEST_BLANK}
        withPrep={Boolean(sheet && sheet.kind === 'self')}
        withHide={Boolean(sheet && sheet.kind === 'self')}
        withStatus={Boolean(sheet && sheet.kind !== 'guest')}
        busy={Boolean(sheet && sheet.busy)}
        error={sheet && sheet.error ? sheet.error : ''}
        onSubmit={sheet && sheet.kind === 'self' ? submitSelf : sheet && sheet.kind === 'editGuest' ? submitEditGuest : submitGuest}
        onClose={() => setSheet(null)}
      />
    </SafeAreaView>
  );
}
