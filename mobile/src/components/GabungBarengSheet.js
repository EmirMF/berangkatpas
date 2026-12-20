import { useEffect, useState } from 'react';
import MemberFormSheet from './MemberFormSheet';
import { useAuth } from '../context/AuthContext';
import { api, friendlyMessage } from '../services/ApiService';
import { syncReminders } from '../services/notificationSync';
import { getProfile } from '../services/profileStore';
import { accountKey } from '../utils/account';
import { buildJoinPayload } from '../utils/meetup';

const BLANK = { code: '', displayName: '', origin: null, mode: 'motorcycle', preparationMinutes: '15', hideOrigin: true };

export default function GabungBarengSheet({ visible, onClose, onJoined }) {
  const { user } = useAuth();
  const userKey = accountKey(user);
  const [initial, setInitial] = useState(BLANK);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    setError('');
    setBusy(false);
    let alive = true;
    getProfile(userKey).then((p) => {
      if (alive) setInitial({ ...BLANK, displayName: p.name, mode: p.defaultMode, preparationMinutes: String(p.defaultPrepMinutes) });
    });
    return () => {
      alive = false;
    };
  }, [visible, userKey]);

  const submit = async (values) => {
    setBusy(true);
    setError('');
    try {
      const joined = await api.joinMeetup(buildJoinPayload(values));
      syncReminders(api).catch(() => {});
      setBusy(false);
      onJoined(joined);
    } catch (e) {
      setError(friendlyMessage(e));
      setBusy(false);
    }
  };

  return (
    <MemberFormSheet
      visible={visible}
      title="Gabung berangkat bareng"
      subtitle="Masukkan kode 6 karakter dari pembuat acara."
      submitLabel="Gabung"
      initial={initial}
      withCode
      withPrep
      withHide
      busy={busy}
      error={error}
      onSubmit={submit}
      onClose={onClose}
    />
  );
}
