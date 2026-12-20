import { arrivalPassed, validClock } from './partner';
import { formatDate } from './time';

export const MEETUP_TITLE_MAX = 80;
export const MEMBER_NAME_MAX = 40;
export const MAX_MEMBERS = 10;
export const CODE_LENGTH = 6;

const MODES = ['walk', 'motorcycle', 'car'];

export const MODE_LABEL = { walk: 'Jalan', motorcycle: 'Motor', car: 'Mobil' };
export const MODE_ICON = { walk: 'directions-walk', motorcycle: 'two-wheeler', car: 'directions-car' };
export const MODE_OPTIONS = [
  { key: 'walk', label: 'Jalan', icon: 'directions-walk' },
  { key: 'motorcycle', label: 'Motor', icon: 'two-wheeler' },
  { key: 'car', label: 'Mobil', icon: 'directions-car' },
];
export const STATUS_OPTIONS = ['planned', 'departed', 'arrived'];

export function normalizeCode(raw) {
  return String(raw || '').toUpperCase().replace(/[\s-]+/g, '').trim();
}

export function isValidCode(raw) {
  return /^[A-Z0-9]{6}$/.test(normalizeCode(raw));
}

export function formatCode(raw) {
  const code = normalizeCode(raw);
  return code.length === CODE_LENGTH ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}

export function normalizeClock(value) {
  return validClock(value);
}

function isRealDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function validPlace(p) {
  return Boolean(p) && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng));
}

function cleanPlace(p) {
  const label = String(p.label || '').trim();
  return { lat: Number(p.lat), lng: Number(p.lng), ...(label ? { label: label.slice(0, 120) } : {}) };
}

function prepValue(value) {
  const raw = String(value ?? '').trim();
  return raw === '' ? 0 : raw;
}

export function validateMemberForm(values, { withPrep = false } = {}) {
  const errors = {};
  const name = String(values.displayName || '').trim();
  if (!name) errors.displayName = 'Nama panggilan wajib diisi';
  else if (name.length > MEMBER_NAME_MAX) errors.displayName = `Nama panggilan maksimal ${MEMBER_NAME_MAX} karakter`;
  if (!validPlace(values.origin)) errors.origin = 'Pilih titik asal';
  if (!MODES.includes(values.mode)) errors.mode = 'Pilih moda perjalanan';
  if (withPrep) {
    const prep = prepValue(values.preparationMinutes);
    if (!/^\d+$/.test(String(prep)) || Number(prep) > 120) errors.preparationMinutes = 'Isi angka 0–120';
  }
  return errors;
}

export function validateMeetupForm(values, { editing = false, now = new Date() } = {}) {
  const errors = {};
  const title = String(values.title || '').trim();
  if (!title) errors.title = 'Nama acara wajib diisi';
  else if (title.length > MEETUP_TITLE_MAX) errors.title = `Nama acara maksimal ${MEETUP_TITLE_MAX} karakter`;
  if (!validPlace(values.destination)) errors.destination = 'Pilih titik temu';
  if (!isRealDate(values.date)) errors.date = 'Pilih tanggal acara';
  const clock = normalizeClock(values.arrivalTime);
  if (!clock) errors.arrivalTime = 'Format jam HH:mm, contoh 19:30';
  else if (isRealDate(values.date) && arrivalPassed(values.date, clock, now)) {
    errors.arrivalTime = 'Jam kumpul itu sudah lewat. Pilih hari ini atau sesudahnya, atau jam yang lebih akhir.';
  }
  if (!editing) Object.assign(errors, validateMemberForm(values, { withPrep: true }));
  return errors;
}

export function buildMemberPayload(values, { withPrep = false, withHide = false } = {}) {
  return {
    displayName: String(values.displayName || '').trim(),
    origin: cleanPlace(values.origin),
    mode: values.mode,
    ...(withHide ? { hideOrigin: values.hideOrigin !== false } : {}),
    ...(withPrep ? { preparationMinutes: Number(prepValue(values.preparationMinutes)) } : {}),
  };
}

export function buildMeetupPayload(values, { editing = false } = {}) {
  const core = {
    title: String(values.title || '').trim(),
    destination: cleanPlace(values.destination),
    date: values.date,
    arrivalTime: normalizeClock(values.arrivalTime),
  };
  if (editing) return core;
  return { ...core, ...buildMemberPayload(values, { withPrep: true, withHide: true }) };
}

export function buildJoinPayload(values) {
  return { code: normalizeCode(values.code), ...buildMemberPayload(values, { withPrep: true, withHide: true }) };
}

export function statusMeta(status) {
  if (status === 'departed') return { label: 'Dalam perjalanan', tone: 'primary' };
  if (status === 'arrived') return { label: 'Sudah sampai', tone: 'success' };
  return { label: 'Belum berangkat', tone: 'muted' };
}

export function roleLabel(member) {
  if (member.isMe) return 'Kamu';
  if (member.isHost) return 'Host';
  if (member.isGuest) return 'Manual';
  return '';
}

export function originLine(member) {
  if (member.originHidden) return 'Lokasi asal disembunyikan';
  return member.originLabel || '';
}

export function sharesOrigin(member) {
  return !member.hideOrigin && !member.originHidden && Boolean(member.originLabel);
}

export function shortDate(dateStr) {
  const full = formatDate(dateStr);
  if (full === '-') return '-';
  return full.replace(/^[^,]+, /, '').replace(/ \d{4}$/, '');
}

function ms(iso) {
  if (typeof iso !== 'string' || !iso) return null;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? null : t;
}

export function groupSummary(meetup) {
  const members = Array.isArray(meetup && meetup.members) ? meetup.members : [];
  const counts = { planned: 0, departed: 0, arrived: 0 };
  members.forEach((m) => {
    if (counts[m.status] !== undefined) counts[m.status] += 1;
  });
  const timed = members
    .map((m) => ({ name: m.displayName, departAt: m.recommendation && m.recommendation.departAt, t: ms(m.recommendation && m.recommendation.departAt) }))
    .filter((m) => m.t !== null)
    .sort((a, b) => a.t - b.t);
  const first = timed[0] || null;
  const last = timed[timed.length - 1] || null;
  return {
    total: members.length,
    counts,
    first: first && { name: first.name, departAt: first.departAt },
    last: last && { name: last.name, departAt: last.departAt },
    spreadMinutes: first && last ? Math.round((last.t - first.t) / 60000) : 0,
    unresolved: members.length - timed.length,
    allArrived: members.length > 0 && counts.arrived === members.length,
  };
}

export function shortPlaceLabel(label) {
  const parts = String(label || '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.slice(0, 2).join(', ');
}

export function buildShareMessage(meetup) {
  const dest = shortPlaceLabel(meetup.destination && meetup.destination.label) || 'Titik temu';
  return [
    `Berangkat Bareng: ${meetup.title}`,
    `Tujuan: ${dest} · ${shortDate(meetup.date)} · Tiba ${meetup.arrivalTime}`,
    `Kode gabung di BerangkatPas: ${normalizeCode(meetup.code)}`,
  ].join('\n');
}
