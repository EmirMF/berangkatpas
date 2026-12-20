import { View, Switch } from 'react-native';
import Text from './Text';
import CustomInput from './CustomInput';
import PlacePicker from './PlacePicker';
import Segmented from './Segmented';
import Stepper from './Stepper';
import { MODE_OPTIONS, MEMBER_NAME_MAX } from '../utils/meetup';
import { useStyles } from '../theme';
import { hairline, softShadow } from '../theme/effects';

export default function MemberFields({ values, errors = {}, setValue, withPrep = false, withHide = false, allowGps = true, originLabel = 'TITIK ASAL' }) {
  const { c, s } = useStyles((c) => ({
    wrap: { gap: 16 },
    group: { gap: 8 },
    label: { fontSize: 13, lineHeight: 20, fontWeight: '700' },
    note: { fontSize: 12, lineHeight: 16, color: c.inkMuted },
    error: { fontSize: 12, lineHeight: 16, color: c.danger },
    card: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, backgroundColor: c.surface, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 12, borderWidth: 1, borderColor: hairline(c), ...softShadow },
    cardTitle: { fontSize: 14, lineHeight: 20, fontWeight: '700' },
    places: { backgroundColor: c.surface, borderRadius: 24, paddingHorizontal: 16, paddingVertical: 4, borderWidth: 1, borderColor: hairline(c), ...softShadow },
  }));

  return (
    <View style={s.wrap}>
      <CustomInput
        label="Nama panggilan"
        icon="person-outline"
        placeholder="Nama yang tampil di grup"
        value={values.displayName}
        onChangeText={(v) => setValue('displayName', v)}
        maxLength={MEMBER_NAME_MAX}
        error={errors.displayName}
      />
      <View style={s.places}>
        <PlacePicker compact tone="primary" label={originLabel} value={values.origin} onChange={(p) => setValue('origin', p)} error={errors.origin} allowGps={allowGps} />
      </View>
      <View style={s.group}>
        <Text style={s.label}>Moda</Text>
        <Segmented options={MODE_OPTIONS} value={values.mode} onChange={(m) => setValue('mode', m)} />
        {errors.mode ? <Text style={s.error}>{errors.mode}</Text> : null}
      </View>
      {withPrep ? (
        <View style={s.group}>
          <View style={s.card}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.cardTitle}>Waktu bersiap</Text>
              <Text style={s.note}>Sebelum berangkat, 0 sampai 120 menit</Text>
            </View>
            <Stepper inline value={String(values.preparationMinutes ?? '0')} onChange={(v) => setValue('preparationMinutes', v)} />
          </View>
          {errors.preparationMinutes ? <Text style={s.error}>{errors.preparationMinutes}</Text> : null}
        </View>
      ) : null}
      {withHide ? (
        <View style={s.card}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.cardTitle}>Sembunyikan lokasi asalku</Text>
            <Text style={s.note}>Peserta lain hanya melihat jam berangkat dan modamu.</Text>
          </View>
          <Switch
            accessibilityLabel="Sembunyikan lokasi asalku"
            value={values.hideOrigin !== false}
            onValueChange={(v) => setValue('hideOrigin', v)}
            trackColor={{ true: c.primary, false: c.border }}
          />
        </View>
      ) : null}
    </View>
  );
}
