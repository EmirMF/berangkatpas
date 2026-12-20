import { useEffect, useState } from 'react';
import { Animated, Modal, View, Pressable, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import Text from './Text';
import Button from './Button';
import Banner from './Banner';
import Chip from './Chip';
import CustomInput from './CustomInput';
import MemberFields from './MemberFields';
import { CODE_LENGTH, STATUS_OPTIONS, isValidCode, statusMeta, validateMemberForm } from '../utils/meetup';
import useSwipeDownClose from '../hooks/useSwipeDownClose';
import { useStyles } from '../theme';

export default function MemberFormSheet({
  visible,
  title,
  subtitle,
  submitLabel = 'Simpan',
  initial,
  withCode = false,
  withPrep = false,
  withHide = false,
  withStatus = false,
  busy = false,
  error = '',
  onSubmit,
  onClose,
}) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (visible) {
      setValues(initial);
      setErrors({});
    }
  }, [visible, initial]);

  const { c, s } = useStyles((c) => ({
    backdrop: { flex: 1, backgroundColor: 'rgba(11,27,43,0.45)', justifyContent: 'flex-end' },
    sheet: { backgroundColor: c.surface, borderTopLeftRadius: 32, borderTopRightRadius: 32, paddingTop: 12, maxHeight: '92%' },
    grabZone: { alignItems: 'center', paddingBottom: 12, paddingTop: 4 },
    grab: { width: 44, height: 5, borderRadius: 3, backgroundColor: c.border },
    body: { paddingHorizontal: 20, paddingBottom: 32, gap: 16 },
    title: { fontSize: 22, lineHeight: 28, fontWeight: '800' },
    sub: { fontSize: 13, lineHeight: 20, color: c.inkMuted },
    row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
    label: { fontSize: 13, lineHeight: 20, fontWeight: '700' },
    code: { fontSize: 22, letterSpacing: 4, fontWeight: '800' },
  }));

  const { translateY, panHandlers } = useSwipeDownClose(visible, onClose);

  const setValue = (field, value) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: null }));
  };

  const submit = () => {
    const found = validateMemberForm(values, { withPrep });
    if (withCode && !isValidCode(values.code)) found.code = `Kode gabung ${CODE_LENGTH} karakter`;
    const clean = Object.fromEntries(Object.entries(found).filter(([, v]) => v));
    setErrors(clean);
    if (Object.keys(clean).length === 0) onSubmit(values);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Pressable style={s.backdrop} onPress={onClose} accessibilityLabel="Tutup">
          <Animated.View style={{ transform: [{ translateY }] }}>
          <Pressable style={s.sheet} onPress={() => {}}>
            <View style={s.grabZone} accessibilityLabel="Geser ke bawah untuk menutup" {...panHandlers}>
              <View style={s.grab} />
            </View>
            <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
              <View>
                <Text style={s.title}>{title}</Text>
                {subtitle ? <Text style={s.sub}>{subtitle}</Text> : null}
              </View>
              {error ? <Banner tone="danger" icon="error-outline" text={error} /> : null}
              {withCode ? (
                <CustomInput
                  label="Kode gabung"
                  icon="vpn-key"
                  placeholder="K7M 4XP"
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={10}
                  value={values.code}
                  onChangeText={(v) => setValue('code', v.toUpperCase())}
                  error={errors.code}
                />
              ) : null}
              <MemberFields values={values} errors={errors} setValue={setValue} withPrep={withPrep} withHide={withHide} />
              {withStatus ? (
                <View style={{ gap: 8 }}>
                  <Text style={s.label}>Status</Text>
                  <View style={s.row}>
                    {STATUS_OPTIONS.map((key) => (
                      <Chip key={key} soft label={statusMeta(key).label} selected={values.status === key} onPress={() => setValue('status', key)} />
                    ))}
                  </View>
                </View>
              ) : null}
              <Button title={busy ? 'Menyimpan…' : submitLabel} disabled={busy} onPress={submit} />
              <Pressable onPress={onClose} accessibilityRole="button" style={{ alignSelf: 'center', padding: 8 }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: c.primaryText }}>Batal</Text>
              </Pressable>
            </ScrollView>
          </Pressable>
          </Animated.View>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

