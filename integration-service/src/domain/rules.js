import { validTime } from '../shared.js';

export const ISSUE_LABELS = {
  broken_surface: 'Permukaan trotoar rusak',
  blocked_path: 'Jalur pejalan kaki terhalang',
  no_ramp: 'Tidak ada ramp akses',
  no_tactile_paving: 'Tanpa jalur pemandu tunanetra',
  poor_lighting: 'Penerangan minim',
  flooding: 'Genangan atau banjir',
  good_condition: 'Kondisi trotoar baik',
};

export const PERSONA_LABELS = {
  umum: 'Umum',
  balita: 'Anak',
  anak: 'Anak',
  lansia: 'Lansia',
  disabilitas: 'Disabilitas',
};

export const FACILITY_LABELS = {
  musala: 'Musala',
  parkir: 'Parkir',
  toilet: 'Toilet',
  wifi: 'Wi-Fi',
  ac: 'AC',
  outdoor: 'Outdoor',
  kursi_bayi: 'Kursi bayi',
  ruang_menyusui: 'Ruang menyusui',
  area_bermain: 'Area bermain',
  kursi_bersandaran: 'Kursi bersandaran',
  meja_rendah: 'Meja rendah',
  pegangan_tangan: 'Pegangan tangan',
  akses_kursi_roda: 'Akses kursi roda',
  toilet_luas: 'Toilet luas',
  lift: 'Lift',
  ramp: 'Ramp',
};

export function labelPersona(persona) {
  const key = String(persona || 'umum').toLowerCase();
  return PERSONA_LABELS[key] || persona || 'Umum';
}

export function labelIssue(category) {
  return ISSUE_LABELS[category] || category;
}

export function haversineMeters(a, b) {
  if (!a || !b || !Number.isFinite(a.lat) || !Number.isFinite(a.lng) || !Number.isFinite(b.lat) || !Number.isFinite(b.lng)) {
    return null;
  }
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6_371_000;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(h))));
}

function toMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function evaluateOpeningHours(arrivalTime, jamBuka, jamTutup) {
  if (!validTime(arrivalTime) || !validTime(jamBuka) || !validTime(jamTutup)) {
    return {
      status: 'unknown',
      jamBuka: jamBuka || null,
      jamTutup: jamTutup || null,
      minutesUntilClose: null,
      message: 'Jam operasional tempat belum tersedia.',
    };
  }

  const arrival = toMinutes(arrivalTime);
  const open = toMinutes(jamBuka);
  const close = toMinutes(jamTutup);

  let isOpen = false;
  let minutesUntilClose = null;

  if (open === close) {
    isOpen = true;
    minutesUntilClose = 24 * 60;
  } else if (open < close) {
    isOpen = arrival >= open && arrival < close;
    if (isOpen) minutesUntilClose = close - arrival;
  } else {
    // Overnight operating hours (e.g., 18:00 - 02:00)
    isOpen = arrival >= open || arrival < close;
    if (isOpen) {
      minutesUntilClose = arrival >= open ? 24 * 60 - arrival + close : close - arrival;
    }
  }

  if (!isOpen) {
    return {
      status: 'closed',
      jamBuka,
      jamTutup,
      minutesUntilClose: 0,
      message: `Tempat diperkirakan tutup saat tiba pukul ${arrivalTime} (jam buka ${jamBuka}–${jamTutup}).`,
    };
  }

  if (minutesUntilClose !== null && minutesUntilClose <= 30) {
    return {
      status: 'closing_soon',
      jamBuka,
      jamTutup,
      minutesUntilClose,
      message: `Mepet jam tutup: hanya tersisa ${minutesUntilClose} menit sebelum tutup pukul ${jamTutup}.`,
    };
  }

  return {
    status: 'open',
    jamBuka,
    jamTutup,
    minutesUntilClose,
    message: `Tempat buka saat tiba pukul ${arrivalTime} (operasional ${jamBuka}–${jamTutup}).`,
  };
}

export function buildWalkabilityAdvisory({ mode = null, walkability = null, insights = null } = {}) {
  const advisories = [];
  if (!walkability && !insights) return advisories;

  const score = walkability?.score ?? insights?.walkabilityScore ?? null;
  const label = walkability?.label ?? null;
  const reportCount = walkability?.verifiedReportCount ?? insights?.totalVerifiedReports ?? 0;
  const barrierCount = walkability?.disabilityBarrierCount ?? 0;
  const dominantIssues = insights?.dominantIssues || [];
  const env = walkability?.environment || insights?.environment || null;

  if (reportCount === 0) {
    advisories.push({
      level: 'info',
      code: 'NO_SIDEWALK_REPORTS',
      message: 'Belum ada laporan trotoar di area ini. Skor hanya mencerminkan kondisi cuaca dan kualitas udara.',
    });
  }

  if (score !== null) {
    if (mode === 'walk' && score < 40) {
      advisories.push({
        level: 'danger',
        code: 'LOW_WALKABILITY_FOR_WALK',
        message: `Kelayakan jalan kaki di tujuan tergolong rendah (${score}/100 · ${label || 'Kurang Layak'}). Pertimbangkan beralih ke motor atau mobil.`,
      });
    } else if (mode === 'walk' && score < 60) {
      advisories.push({
        level: 'warn',
        code: 'MODERATE_WALKABILITY_FOR_WALK',
        message: `Kelayakan jalan kaki di tujuan cukup terbatas (${score}/100 · ${label || 'Cukup'}). Sisihkan kewaspadaan ekstra di sekitar lokasi.`,
      });
    } else if (score < 40) {
      advisories.push({
        level: 'warn',
        code: 'LOW_AREA_WALKABILITY',
        message: `Kondisi trotoar di sekitar tujuan kurang layak (${score}/100). Perhatikan akses berjalan dari titik parkir.`,
      });
    }
  }

  const severeIssues = dominantIssues.filter((item) =>
    ['flooding', 'blocked_path', 'broken_surface', 'no_ramp'].includes(item.category)
  );
  if (severeIssues.length > 0) {
    const names = severeIssues.slice(0, 2).map((i) => `${labelIssue(i.category)} (${i.count})`).join(', ');
    advisories.push({
      level: severeIssues.some((i) => i.category === 'flooding') ? 'danger' : 'warn',
      code: 'DOMINANT_SIDEWALK_ISSUES',
      message: `Isu trotoar terverifikasi di sekitar lokasi: ${names}.`,
    });
  }

  if (barrierCount > 0) {
    advisories.push({
      level: 'warn',
      code: 'DISABILITY_BARRIER_PRESENT',
      message: `Terdapat ${barrierCount} laporan hambatan akses disabilitas/kursi roda di sekitar area ini.`,
    });
  }

  if (env && Number.isFinite(env.europeanAqi)) {
    if (env.europeanAqi >= 80) {
      advisories.push({
        level: 'warn',
        code: 'POOR_AIR_QUALITY',
        message: `Kualitas udara kurang baik (European AQI ${env.europeanAqi}). Disarankan memakai masker saat di luar ruangan.`,
      });
    } else if (env.europeanAqi >= 50) {
      advisories.push({
        level: 'info',
        code: 'MODERATE_AIR_QUALITY',
        message: `Kualitas udara sedang (European AQI ${env.europeanAqi}).`,
      });
    }
  }

  return advisories;
}

export function rankNearbyPlaces(places, target, { maxDistanceMeters = 3000, limit = 3 } = {}) {
  if (!Array.isArray(places) || !target) return [];
  const enriched = places
    .map((place) => {
      const distanceMeters = haversineMeters(target, { lat: place.lat, lng: place.lng });
      return distanceMeters === null ? null : { ...place, distanceMeters };
    })
    .filter(Boolean)
    .sort((a, b) => a.distanceMeters - b.distanceMeters);

  const within = maxDistanceMeters === null
    ? enriched
    : enriched.filter((p) => p.distanceMeters <= maxDistanceMeters);

  return within.slice(0, limit);
}
