import { View } from 'react-native';
import Text from './Text';
import Icon from './Icon';
import Card from './Card';
import Banner from './Banner';
import Button from './Button';
import Ring from './Ring';
import { useStyles } from '../theme';
import {
  aqiLabel,
  normalizeAdvisories,
  normalizeIssues,
  normalizeWalkability,
  walkabilityTone,
} from '../utils/partner';

const isNum = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));

export const UNAVAILABLE_TEXT = 'Data kelayakan trotoar (StepSafe) sedang tidak tersedia';

export default function WalkabilityCard({ data, walkMode = true, unavailable = false, loading = false, onRetry }) {
  const { c, s } = useStyles((c) => ({
    head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
    headLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 },
    tile: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    title: { fontSize: 16, lineHeight: 24, fontWeight: '700', flexShrink: 1 },
    source: { fontSize: 11, lineHeight: 16, fontWeight: '700', color: c.inkMuted },
    row: { flexDirection: 'row', alignItems: 'center', gap: 16 },
    score: { fontSize: 28, lineHeight: 32, fontWeight: '800', textAlign: 'center' },
    unit: { fontSize: 11, lineHeight: 14, color: c.inkMuted, textAlign: 'center' },
    side: { flex: 1, gap: 8, minWidth: 0 },
    badge: { alignSelf: 'flex-start', borderRadius: 16, paddingHorizontal: 12, height: 30, justifyContent: 'center' },
    badgeText: { fontSize: 14, fontWeight: '800' },
    body: { fontSize: 13, lineHeight: 19, color: c.inkMuted },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 14 },
    chip: { borderRadius: 13, paddingHorizontal: 10, height: 26, justifyContent: 'center', backgroundColor: c.accentTint },
    chipText: { fontSize: 12, fontWeight: '700', color: c.ink },
    stats: { flexDirection: 'row', gap: 8, marginTop: 12 },
    stat: { flex: 1, backgroundColor: c.bg, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 8 },
    statKey: { fontSize: 11, lineHeight: 14, fontWeight: '700', color: c.inkMuted },
    statVal: { fontSize: 14, lineHeight: 20, fontWeight: '800' },
    advisories: { gap: 8, marginTop: 12 },
    loadingText: { fontSize: 13, lineHeight: 19, color: c.inkMuted },
  }));

  const walk = normalizeWalkability(data?.walkability);
  const issues = normalizeIssues(data?.insights);
  const advisories = normalizeAdvisories(data?.advisories);
  const env = walk?.environment || null;

  if (loading) {
    return (
      <Card>
        <Text style={s.loadingText}>Memuat kondisi di tujuan…</Text>
      </Card>
    );
  }

  if (unavailable || !walk) {
    if (!walkMode) return null;
    return (
      <Banner
        tone="info"
        icon="cloud-off"
        text={UNAVAILABLE_TEXT}
        actionLabel={onRetry ? 'Coba lagi' : undefined}
        onAction={onRetry}
      />
    );
  }

  const tone = walkabilityTone(walk.label, walk.score);
  const palette = {
    success: { bg: c.successTint, fg: c.success },
    primary: { bg: c.primaryTint, fg: c.primaryText },
    warn: { bg: c.accentTint, fg: c.ink },
    danger: { bg: c.dangerTint, fg: c.danger },
  }[tone];
  const ringColor = { success: c.success, primary: c.primary, warn: c.accent, danger: c.danger }[tone];

  const envStats = env
    ? [
        isNum(env.temperatureC) ? ['SUHU', `${Math.round(Number(env.temperatureC))}°C`] : null,
        isNum(env.rainMm) ? ['HUJAN', `${Number(env.rainMm).toLocaleString('id-ID')} mm`] : null,
        isNum(env.europeanAqi)
          ? ['AQI', `${Math.round(Number(env.europeanAqi))}${aqiLabel(env.europeanAqi) ? ` · ${aqiLabel(env.europeanAqi)}` : ''}`]
          : null,
      ].filter(Boolean)
    : [];

  return (
    <Card>
      <View style={s.head}>
        <View style={s.headLeft}>
          <View style={[s.tile, { backgroundColor: walkMode ? c.successTint : c.primaryTint }]}>
            <Icon name={walkMode ? 'directions-walk' : 'eco'} size={18} color={walkMode ? c.success : c.primaryText} />
          </View>
          <Text style={s.title} numberOfLines={1}>{walkMode ? 'Kelayakan trotoar' : 'Kondisi di tujuan'}</Text>
        </View>
        <Text style={s.source}>{walkMode ? 'StepSafe' : 'Open-Meteo'}</Text>
      </View>

      {walkMode ? (
        <>
          <View style={s.row}>
            <Ring size={96} stroke={12} track={palette.bg} segments={[{ value: walk.score, color: ringColor }, { value: 100 - walk.score, color: 'transparent' }]}>
              <View>
                <Text style={s.score}>{walk.score}</Text>
                <Text style={s.unit}>dari 100</Text>
              </View>
            </Ring>
            <View style={s.side}>
              {walk.label ? (
                <View style={[s.badge, { backgroundColor: palette.bg }]} accessibilityLabel={`Kelayakan ${walk.label}`}>
                  <Text style={[s.badgeText, { color: palette.fg }]}>{walk.label}</Text>
                </View>
              ) : null}
              <Text style={s.body}>
                {walk.hasReports
                  ? `${walk.verifiedReportCount} laporan terverifikasi, ${walk.disabilityBarrierCount} di antaranya hambatan disabilitas.`
                  : walk.noReportsMessage || 'Belum ada laporan trotoar di area ini'}
              </Text>
            </View>
          </View>
          {issues.length > 0 ? (
            <View style={s.chips}>
              {issues.map((i) => (
                <View key={i.label} style={s.chip}>
                  <Text style={s.chipText}>{i.count > 0 ? `${i.label} · ${i.count}` : i.label}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </>
      ) : null}

      {envStats.length > 0 ? (
        <View style={s.stats}>
          {envStats.map(([k, v]) => (
            <View key={k} style={s.stat}>
              <Text style={s.statKey}>{k}</Text>
              <Text style={s.statVal}>{v}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {advisories.length > 0 ? (
        <View style={s.advisories}>
          {advisories.map((a) => (
            <Banner key={a.code} tone={a.level} text={a.message} />
          ))}
        </View>
      ) : null}
    </Card>
  );
}
