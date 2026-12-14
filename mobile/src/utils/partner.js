const num = (v) => (v === null || v === undefined || v === '' ? NaN : Number(v));

export const WALK_LABELS = ['Sangat Layak', 'Layak', 'Cukup', 'Kurang Layak', 'Tidak Layak'];

export function walkabilityTone(label, score) {
  if (label === 'Sangat Layak') return 'success';
  if (label === 'Layak') return 'primary';
  if (label === 'Cukup') return 'warn';
  if (label === 'Kurang Layak' || label === 'Tidak Layak') return 'danger';
  if (typeof score === 'number') {
    if (score >= 80) return 'success';
    if (score >= 60) return 'primary';
    if (score >= 40) return 'warn';
    return 'danger';
  }
  return 'primary';
}

export function sourceDown(sources, key) {
  const entry = sources && sources[key];
  return Boolean(entry && entry.status === 'unavailable');
}

export function normalizeWalkability(value) {
  if (!value || typeof value !== 'object') return null;
  const score = num(value.score);
  if (!Number.isFinite(score)) return null;
  return {
    score: Math.max(0, Math.min(100, Math.round(score))),
    label: typeof value.label === 'string' ? value.label : '',
    verifiedReportCount: Number(value.verifiedReportCount) || 0,
    disabilityBarrierCount: Number(value.disabilityBarrierCount) || 0,
    hasReports: value.hasReports !== false && (Number(value.verifiedReportCount) || 0) > 0,
    noReportsMessage: typeof value.noReportsMessage === 'string' ? value.noReportsMessage : '',
    environment: value.environment && typeof value.environment === 'object' ? value.environment : null,
  };
}

export function normalizeIssues(insights) {
  const list = Array.isArray(insights?.dominantIssues) ? insights.dominantIssues : [];
  return list
    .filter((i) => i && typeof i.label === 'string')
    .slice(0, 3)
    .map((i) => ({ label: i.label, count: Number(i.count) || 0 }));
}

export function normalizeAdvisories(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((a) => a && typeof a.message === 'string' && a.message)
    .map((a) => ({ level: ['danger', 'warn', 'info'].includes(a.level) ? a.level : 'info', code: a.code || a.message, message: a.message }));
}

export function aqiLabel(aqi) {
  const v = num(aqi);
  if (!Number.isFinite(v)) return '';
  if (v <= 20) return 'Baik';
  if (v <= 40) return 'Cukup baik';
  if (v <= 60) return 'Sedang';
  if (v <= 80) return 'Buruk';
  if (v <= 100) return 'Sangat buruk';
  return 'Berbahaya';
}

export function formatRupiah(value) {
  const n = num(value);
  if (!Number.isFinite(n)) return '';
  return `Rp ${Math.round(n).toLocaleString('id-ID')}`;
}

export function validPoint(lat, lng) {
  const la = num(lat);
  const ln = num(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln)) return null;
  if (la < -11 || la > 6 || ln < 95 || ln > 141) return null;
  return { lat: la, lng: ln };
}

function toMinutes(clock) {
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(String(clock || '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 24 || mi > 59) return null;
  return (h % 24) * 60 + mi;
}

export function openStatusNow(jamBuka, jamTutup, now = new Date()) {
  const open = toMinutes(jamBuka);
  const close = toMinutes(jamTutup);
  if (open === null || close === null) return { status: 'unknown', minutesUntilClose: null };
  const cur = (now.getUTCHours() * 60 + now.getUTCMinutes() + 420) % 1440;
  const crosses = close <= open;
  const isOpen = crosses ? cur >= open || cur < close : cur >= open && cur < close;
  if (!isOpen) return { status: 'closed', minutesUntilClose: null };
  const until = crosses && cur >= open ? 1440 - cur + close : close - cur;
  return { status: until <= 30 ? 'closing_soon' : 'open', minutesUntilClose: until };
}

export const OPEN_LABEL = { open: 'Buka', closing_soon: 'Segera tutup', closed: 'Tutup', unknown: 'Jam tidak diketahui' };

export function normalizePlace(item) {
  if (!item || typeof item !== 'object' || !item.id || !item.nama) return null;
  return {
    id: String(item.id),
    nama: String(item.nama),
    jenis: typeof item.jenis === 'string' ? item.jenis : '',
    kota: item.kota || '',
    alamat: item.alamat || '',
    lat: item.lat,
    lng: item.lng,
    jamBuka: item.jamBuka || '',
    jamTutup: item.jamTutup || '',
    fasilitasUmum: Array.isArray(item.fasilitasUmum) ? item.fasilitasUmum.filter((x) => typeof x === 'string') : [],
    fasilitasKhusus: Array.isArray(item.fasilitasKhusus) ? item.fasilitasKhusus.filter((x) => typeof x === 'string') : [],
    cerita: item.cerita || '',
    gambar: safeImageUrl(item.gambar),
    distanceMeters: Number.isFinite(Number(item.distanceMeters)) && item.distanceMeters !== null ? Number(item.distanceMeters) : null,
  };
}

export function normalizePlaces(list) {
  return (Array.isArray(list) ? list : []).map(normalizePlace).filter(Boolean);
}

export function distanceLabel(meters) {
  if (!Number.isFinite(meters)) return '';
  if (meters < 1000) return `${Math.round(meters / 10) * 10} m`;
  return `${(meters / 1000).toFixed(1).replace('.', ',')} km`;
}

export const FACILITY_LABEL = {
  kursi_bayi: 'Kursi bayi',
  ruang_menyusui: 'Ruang menyusui',
  area_bermain: 'Area bermain',
  kursi_bersandaran: 'Kursi bersandaran',
  meja_rendah: 'Meja rendah',
  pegangan_tangan: 'Pegangan tangan',
  akses_kursi_roda: 'Ramah kursi roda',
  toilet_luas: 'Toilet luas',
  lift: 'Lift',
  ramp: 'Ramp',
  musala: 'Musala',
  parkir: 'Parkir',
  toilet: 'Toilet',
  wifi: 'Wi-Fi',
  ac: 'AC',
  outdoor: 'Outdoor',
};

export const facilityLabel = (key) => FACILITY_LABEL[key] || String(key).replace(/_/g, ' ');

export function buildLocalPrefill({ place, origin, mode, arrivalTime, date }) {
  const point = validPoint(place?.lat, place?.lng);
  if (!point) return null;
  return {
    title: place.nama,
    origin: origin || null,
    destination: { label: place.nama, ...point },
    arrivalTime,
    date,
    mode,
    repeat: 'once',
  };
}

export function validClock(value) {
  const m = /^([1-9]|[01]\d|2[0-3]):([0-5]\d)$/.exec(String(value || '').trim());
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null;
}

export function safeImageUrl(url) {
  if (typeof url !== 'string') return '';
  const value = url.trim();
  return /^https:\/\/[^\s]+$/i.test(value) ? value : '';
}

export function addressLine(alamat, kota) {
  const a = String(alamat || '').trim();
  const k = String(kota || '').trim();
  if (!a) return k;
  if (!k) return a;
  return a.toLowerCase().includes(k.toLowerCase()) ? a : `${a}, ${k}`;
}

export function arrivalPassed(date, clock, now = new Date()) {
  const m = /^(\d{2}):(\d{2})$/.exec(clock || '');
  if (!m || !/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return false;
  const shifted = new Date(now.getTime() + 7 * 3600_000).toISOString();
  const today = shifted.slice(0, 10);
  if (date !== today) return date < today;
  return Number(m[1]) * 60 + Number(m[2]) <= Number(shifted.slice(11, 13)) * 60 + Number(shifted.slice(14, 16));
}

const normName = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function metersBetween(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function findCulinearMatch(destination, items, { near = 80, sameName = 300 } = {}) {
  const point = validPoint(destination?.lat, destination?.lng);
  if (!point) return null;
  const label = normName(destination?.label);
  let best = null;
  for (const item of Array.isArray(items) ? items : []) {
    const p = validPoint(item?.lat, item?.lng);
    if (!p || !item.id || !item.nama) continue;
    const d = metersBetween(point, p);
    const name = normName(item.nama);
    const namesAlike = Boolean(label) && Boolean(name) && (label.includes(name) || name.includes(label));
    const ok = d <= near || (namesAlike && d <= sameName);
    if (ok && (!best || d < best.distance)) best = { item, distance: d };
  }
  return best ? best.item : null;
}

export function suggestOpeningSlot({ openTime, arrival, date, now = new Date() }) {
  const open = validClock(openTime);
  if (!open) return null;
  let next = date;
  const bump = (d) => {
    const x = new Date(`${d}T00:00:00Z`);
    x.setUTCDate(x.getUTCDate() + 1);
    return x.toISOString().slice(0, 10);
  };
  if (validClock(arrival) && validClock(arrival) > open) next = bump(next);
  if (arrivalPassed(next, open, now)) next = bump(next);
  return { date: next, arrival: open };
}
