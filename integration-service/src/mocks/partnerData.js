import { labelIssue, labelPersona } from '../domain/rules.js';

const MOCK_PLACES = [
  {
    id: 'aakbke0d27xoyqr',
    nama: 'Rooftop Es Krim Senja',
    jenis: 'Viral',
    kota: 'Bandung',
    alamat: 'Jl. Gelap Nyawang No. 12, Coblong, Bandung',
    lat: -6.8892,
    lng: 107.6135,
    jamBuka: '11:00',
    jamTutup: '23:00',
    fasilitasUmum: ['parkir', 'wifi', 'toilet', 'outdoor'],
    fasilitasKhusus: ['akses_kursi_roda', 'ramp', 'lift'],
    cerita: 'Kedai es krim artisan dengan area rooftop santai dekat kampus ITB Ganesha.',
    gambar: 'eskrim',
    statusKurasi: 'disetujui',
  },
  {
    id: 'gyz8ktr5yyg266x',
    nama: 'Soto Kudus Pak Anam',
    jenis: 'Tradisional',
    kota: 'Bandung',
    alamat: 'Jl. Ir. H. Juanda No. 88, Dago, Bandung',
    lat: -6.9012,
    lng: 107.6138,
    jamBuka: '06:30',
    jamTutup: '15:00',
    fasilitasUmum: ['musala', 'parkir', 'toilet'],
    fasilitasKhusus: ['kursi_bayi', 'kursi_bersandaran', 'meja_rendah'],
    cerita: 'Soto kuah bening gurih yang cocok untuk sarapan keluarga sejak 1998.',
    gambar: 'soto',
    statusKurasi: 'disetujui',
  },
  {
    id: 'mock_warung_ibu_rasti',
    nama: 'Warung Nasi Ibu Rasti',
    jenis: 'Tradisional',
    kota: 'Bandung',
    alamat: 'Jl. Diponegoro No. 24, Citarum, Bandung',
    lat: -6.9035,
    lng: 107.6192,
    jamBuka: '07:00',
    jamTutup: '20:00',
    fasilitasUmum: ['musala', 'parkir', 'toilet'],
    fasilitasKhusus: ['kursi_bayi', 'akses_kursi_roda', 'toilet_luas'],
    cerita: 'Resep nasi timbel keluarga yang diwariskan lintas generasi di sekitar Gedung Sate.',
    gambar: 'warung',
    statusKurasi: 'disetujui',
  },
  {
    id: 'mock_kopi_legenda_braga',
    nama: 'Warung Kopi Legenda Braga',
    jenis: 'Legendaris',
    kota: 'Bandung',
    alamat: 'Jl. Braga No. 45, Sumur Bandung',
    lat: -6.9175,
    lng: 107.6095,
    jamBuka: '06:30',
    jamTutup: '21:00',
    fasilitasUmum: ['toilet', 'wifi', 'ac'],
    fasilitasKhusus: ['kursi_bersandaran', 'pegangan_tangan', 'ramp'],
    cerita: 'Kedai kopi klasik bernuansa tempo dulu dengan roti bakar srikaya andalan.',
    gambar: 'kopi',
    statusKurasi: 'disetujui',
  },
  {
    id: 'mock_bakmi_dipatiukur',
    nama: 'Bakmi & Bakso Dipatiukur',
    jenis: 'Legendaris',
    kota: 'Bandung',
    alamat: 'Jl. Dipati Ukur No. 52, Lebakgede, Bandung',
    lat: -6.8942,
    lng: 107.6174,
    jamBuka: '09:00',
    jamTutup: '21:30',
    fasilitasUmum: ['parkir', 'toilet', 'musala'],
    fasilitasKhusus: ['kursi_bayi', 'area_bermain', 'meja_rendah'],
    cerita: 'Bakmi yamin manis gurih favorit mahasiswa dan keluarga di kawasan Dipatiukur.',
    gambar: 'mie',
    statusKurasi: 'disetujui',
  },
  {
    id: 'mock_sate_cihampelas',
    nama: 'Sate & Gulai Malam Cihampelas',
    jenis: 'Viral',
    kota: 'Bandung',
    alamat: 'Jl. Cihampelas No. 114, Bandung',
    lat: -6.8938,
    lng: 107.6042,
    jamBuka: '17:00',
    jamTutup: '01:00',
    fasilitasUmum: ['parkir', 'outdoor', 'toilet'],
    fasilitasKhusus: ['ruang_menyusui', 'kursi_bayi', 'toilet_luas'],
    cerita: 'Sate maranggi dan gulai hangat untuk makan malam hingga larut.',
    gambar: 'sate',
    statusKurasi: 'disetujui',
  },
];

const MOCK_DISHES = {
  aakbke0d27xoyqr: [
    { id: 'md1', tempatId: 'aakbke0d27xoyqr', nama: 'Gelato Matcha Uji', harga: 32000, gambar: 'eskrim' },
    { id: 'md2', tempatId: 'aakbke0d27xoyqr', nama: 'Affogato Espresso', harga: 35000, gambar: 'kopi' },
    { id: 'md3', tempatId: 'aakbke0d27xoyqr', nama: 'Waffle Berry Sundae', harga: 42000, gambar: 'eskrim' },
  ],
  gyz8ktr5yyg266x: [
    { id: 'md4', tempatId: 'gyz8ktr5yyg266x', nama: 'Soto Kudus Ayam Kampung', harga: 26000, gambar: 'soto' },
    { id: 'md5', tempatId: 'gyz8ktr5yyg266x', nama: 'Garang Asem Ayam', harga: 32000, gambar: 'soto' },
    { id: 'md6', tempatId: 'gyz8ktr5yyg266x', nama: 'Sate Telur Puyuh', harga: 7000, gambar: 'sate' },
  ],
  mock_warung_ibu_rasti: [
    { id: 'md7', tempatId: 'mock_warung_ibu_rasti', nama: 'Nasi Timbel Komplit', harga: 28000, gambar: 'nasi' },
    { id: 'md8', tempatId: 'mock_warung_ibu_rasti', nama: 'Ayam Goreng Serundeng', harga: 24000, gambar: 'nasi' },
    { id: 'md9', tempatId: 'mock_warung_ibu_rasti', nama: 'Sayur Asem Sunda', harga: 12000, gambar: 'soto' },
  ],
  mock_kopi_legenda_braga: [
    { id: 'md10', tempatId: 'mock_kopi_legenda_braga', nama: 'Kopi Susu Klasik', harga: 22000, gambar: 'kopi' },
    { id: 'md11', tempatId: 'mock_kopi_legenda_braga', nama: 'Roti Bakar Srikaya', harga: 20000, gambar: 'roti' },
  ],
  mock_bakmi_dipatiukur: [
    { id: 'md12', tempatId: 'mock_bakmi_dipatiukur', nama: 'Yamin Manis Bakso Spesial', harga: 27000, gambar: 'mie' },
    { id: 'md13', tempatId: 'mock_bakmi_dipatiukur', nama: 'Pangsit Kuah Rebus', harga: 18000, gambar: 'mie' },
  ],
  mock_sate_cihampelas: [
    { id: 'md14', tempatId: 'mock_sate_cihampelas', nama: 'Sate Maranggi 10 Tusuk', harga: 38000, gambar: 'sate' },
    { id: 'md15', tempatId: 'mock_sate_cihampelas', nama: 'Gulai Sapi Hangat', harga: 34000, gambar: 'soto' },
  ],
};

function makeReview(id, tempatId, penulis, persona, rating, komentar) {
  return {
    id,
    tempatId,
    penulis,
    persona,
    personaLabel: labelPersona(persona),
    rating,
    komentar,
    created: '2026-12-01T10:00:00.000Z',
  };
}

const MOCK_REVIEWS = {
  aakbke0d27xoyqr: [
    makeReview('mr1', 'aakbke0d27xoyqr', 'Rani', 'disabilitas', 5, 'Ada lift dan ramp landai menuju lantai atas, nyaman untuk kursi roda.'),
    makeReview('mr2', 'aakbke0d27xoyqr', 'Budi', 'umum', 5, 'Suasana sore enak dan dekat dari ITB Ganesha.'),
  ],
  gyz8ktr5yyg266x: [
    makeReview('mr3', 'gyz8ktr5yyg266x', 'Ibu Sari', 'lansia', 5, 'Kursi bersandaran nyaman dan tidak perlu naik tangga.'),
    makeReview('mr4', 'gyz8ktr5yyg266x', 'Dina', 'balita', 4, 'Tersedia kursi bayi dan kuah soto tidak pedas.'),
  ],
  mock_warung_ibu_rasti: [
    makeReview('mr5', 'mock_warung_ibu_rasti', 'Rani', 'disabilitas', 4, 'Pintu masuk lebar dan toilet luas, meja agak tinggi.'),
    makeReview('mr6', 'mock_warung_ibu_rasti', 'Fajar', 'balita', 5, 'Staf sigap menyiapkan kursi bayi untuk anak.'),
  ],
  mock_kopi_legenda_braga: [
    makeReview('mr7', 'mock_kopi_legenda_braga', 'Pak Hendra', 'lansia', 5, 'Ada pegangan tangan di pintu masuk dan ruangan ber-AC sejuk.'),
  ],
  mock_bakmi_dipatiukur: [
    makeReview('mr8', 'mock_bakmi_dipatiukur', 'Nadia', 'balita', 5, 'Area bermain kecilnya membantu anak betah menunggu makanan.'),
  ],
  mock_sate_cihampelas: [
    makeReview('mr9', 'mock_sate_cihampelas', 'Maya', 'balita', 4, 'Ada ruang menyusui bersih dan parkir cukup luas.'),
  ],
};

export function mockListPlaces({ jenis, fasilitas, kota, q, page = 1, perPage = 30 } = {}) {
  let items = [...MOCK_PLACES];
  if (jenis) items = items.filter((p) => p.jenis === jenis);
  if (kota) items = items.filter((p) => (p.kota || '').toLowerCase() === String(kota).toLowerCase());
  if (fasilitas) {
    const f = String(fasilitas).trim().toLowerCase();
    items = items.filter((p) => p.fasilitasUmum.includes(f) || p.fasilitasKhusus.includes(f));
  }
  if (q) {
    const term = String(q).trim().toLowerCase();
    items = items.filter((p) => p.nama.toLowerCase().includes(term) || p.alamat.toLowerCase().includes(term));
  }
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / perPage));
  const start = (page - 1) * perPage;
  return {
    page,
    perPage,
    totalItems,
    totalPages,
    items: items.slice(start, start + perPage),
  };
}

export function mockGetPlaceById(id) {
  return MOCK_PLACES.find((p) => p.id === id) || null;
}

export function mockListDishes(placeId) {
  return MOCK_DISHES[placeId] || [];
}

export function mockListReviews(placeId) {
  return MOCK_REVIEWS[placeId] || [];
}

const MOCK_ENV = {
  temperatureC: 25.4,
  rainMm: 0,
  europeanAqi: 62,
  pm25: 24.8,
  source: 'open-meteo',
  isFallback: false,
};

export function mockGetWalkability({ lat, lng, radius = 500 }) {
  return {
    lat: Number(lat),
    lng: Number(lng),
    radiusM: Number(radius),
    score: 64,
    label: 'Layak',
    verifiedReportCount: 2,
    disabilityBarrierCount: 1,
    hasReports: true,
    noReportsMessage: null,
    environment: { ...MOCK_ENV },
  };
}

export function mockGetInsights({ lat, lng, radius = 500 }) {
  return {
    lat: Number(lat),
    lng: Number(lng),
    radiusM: Number(radius),
    totalVerifiedReports: 2,
    disabilityBarrierRatio: 0.5,
    dominantIssues: [
      { category: 'no_ramp', label: labelIssue('no_ramp'), count: 1 },
      { category: 'broken_surface', label: labelIssue('broken_surface'), count: 1 },
    ],
    walkabilityScore: 64,
    environment: { ...MOCK_ENV },
  };
}

export function mockGetVerifiedReports({ lat, lng }) {
  return [
    {
      id: 'mock_rep_1',
      lat: Number(lat),
      lng: Number(lng),
      category: 'no_ramp',
      categoryLabel: labelIssue('no_ramp'),
      severity: 3,
      isDisabilityBarrier: true,
      description: 'Trotoar belum dilengkapi ramp landai di ujung persimpangan.',
      status: 'verified',
    },
  ];
}
