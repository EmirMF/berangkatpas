# Integration Handoff untuk Mobile Developer (PWAM · Tugas 3)

Dokumen ini adalah panduan implementasi sisi **aplikasi mobile (`mobile/`)** untuk mengonsumsi **Layanan Integrasi (`integration-service/`)** yang menggabungkan:

1. **BerangkatPas Core (STB):** `https://tubesenamsks.stei.site`
2. **CuliNear (K02 The Deadliners):** `https://thedeadliners.stei.site/api` — katalog kuliner, hidangan, fasilitas aksesibilitas, jam buka–tutup, ulasan berpersona.
3. **StepSafe (K01):** `https://stepsafe.stei.fun/api` — Walkability Index (0–100), Area Insights (isu trotoar dominan & hambatan disabilitas), cuaca & kualitas udara (AQI).

### URL Layanan Integrasi (Production — Vercel)
- **Base URL (`EXPO_PUBLIC_API_URL`):** `https://berangkatpas-integration.vercel.app`
- **Swagger UI (uji interaktif):** `https://berangkatpas-integration.vercel.app/api/docs/`
- **Kontrak OpenAPI 3.0.3:** `https://berangkatpas-integration.vercel.app/api/openapi.yaml`
- **Health Check (3 upstream):** `https://berangkatpas-integration.vercel.app/api/health?deep=true`

---

## 1. Perubahan Arsitektur (Sesuai Slide 11 — Cukup 1 Base URL!)

Aplikasi mobile **tidak perlu** memanggil CuliNear atau StepSafe secara langsung dan **tidak boleh** menyimpan `X-API-Key` mitra di dalam kode/APK.

Cukup arahkan **`EXPO_PUBLIC_API_URL`** (di `mobile/.env.local`, `mobile/src/config.js`, dan `mobile/eas.json`) ke URL **Layanan Integrasi**:

```env
EXPO_PUBLIC_API_URL=https://berangkatpas-integration.vercel.app
```

```text
Aplikasi Mobile (1 Base URL: https://berangkatpas-integration.vercel.app)
   └──► Layanan Integrasi (integration-service/ di Vercel)
           ├──► /api/v1/*              → Transparent proxy ke STB BerangkatPas
           └──► /api/v1/integration/*  → Orkestrasi STB + CuliNear + StepSafe
```

- **Semua fitur lama tidak berubah:** `/api/v1/auth/*`, `/api/v1/places/*`, `/api/v1/schedules/*`, `/api/v1/reminders/manifest`, `/api/v1/recommendations/:id/feedback`, `/api/v1/history` diteruskan otomatis ke STB beserta header `Authorization: Bearer <token>`.
- **Timeout:** Pertahankan `REQUEST_TIMEOUT_MS = 20000` di `mobile/src/config.js` agar cukup untuk orkestrasi multi-layanan.

---

## 2. Daftar Endpoint Baru untuk Ditambahkan ke `ApiService.js`

Tambahkan metode berikut di `mobile/src/services/ApiService.js` (memakai helper `request()` yang sudah mengirim `Authorization: Bearer <token>`):

```js
// Di dalam createApi() pada mobile/src/services/ApiService.js:
listCulinaryPlaces: (params) =>
  request(`/api/v1/integration/culinary/places${toQuery(params)}`),

getCulinaryPlace: (id, radius = 500) =>
  request(`/api/v1/integration/culinary/places/${encodeURIComponent(id)}${toQuery({ radius })}`),

planCulinaryTrip: (payload) =>
  request('/api/v1/integration/culinary/plan', { method: 'POST', body: payload }),

getAreaContext: ({ lat, lng, radius = 500, mode } = {}) =>
  request(`/api/v1/integration/area-context${toQuery({ lat, lng, radius, mode })}`),

getScheduleDetailEnriched: (id, date, radius = 500) =>
  request(`/api/v1/integration/schedules/${encodeURIComponent(id)}/detail${toQuery({ date, radius })}`),
```

---

## 3. Kontrak Detail Endpoint & Contoh Respons

### 3.1 `GET /api/v1/integration/culinary/places`
Mengambil daftar tempat kuliner terkurasi CuliNear untuk Tab **Jelajah**.

- **Query opsional:** `jenis` (`Tradisional` | `Legendaris` | `Viral`), `fasilitas` (`kursi_bayi`, `ruang_menyusui`, `area_bermain`, `kursi_bersandaran`, `meja_rendah`, `pegangan_tangan`, `akses_kursi_roda`, `toilet_luas`, `lift`, `ramp`, `musala`, `parkir`, `toilet`, `wifi`, `ac`, `outdoor`), `q` (kata kunci nama, panggil hanya saat user submit pencarian!), `lat` & `lng` (mengurutkan terdekat + mengisi `distanceMeters`), `page`, `perPage`.
- **Contoh respons `200 OK`:**
```json
{
  "page": 1,
  "perPage": 30,
  "totalItems": 6,
  "totalPages": 1,
  "degraded": false,
  "items": [
    {
      "id": "a1b2c3d4e5f6g7h",
      "nama": "Warung Nasi Ibu Rasti",
      "jenis": "Tradisional",
      "kota": "Bandung",
      "alamat": "Jl. Ganesha No. 10",
      "lat": -6.893,
      "lng": 107.6115,
      "jamBuka": "07:00",
      "jamTutup": "20:00",
      "fasilitasUmum": ["musala", "parkir", "toilet"],
      "fasilitasKhusus": ["kursi_bayi", "akses_kursi_roda", "ramp"],
      "cerita": "Resep nasi timbel keluarga ini diwariskan lintas generasi.",
      "gambar": "warung",
      "statusKurasi": "disetujui",
      "distanceMeters": 190
    }
  ],
  "sources": { "culinear": { "status": "available", "cached": false } },
  "attributions": ["Data kuliner: CuliNear (K02 The Deadliners)"]
}
```
> **Catatan degradasi:** Jika CuliNear sedang offline dan cache server kosong, respons tetap `200 OK` dengan `degraded: true`, `items: []`, dan `sources.culinear.status === "unavailable"`. Tampilkan banner informatif + fallback cache `AsyncStorage` jika ada.

---

### 3.2 `GET /api/v1/integration/culinary/places/:id?radius=500`
Detail satu tempat makan CuliNear (info + `dishes` + `reviews`) digabung dengan kondisi pejalan kaki StepSafe (`walkability`, `insights`, `advisories`).

- **Contoh respons `200 OK` (ringkas):**
```json
{
  "place": { "id": "a1b2c3d4e5f6g7h", "nama": "Warung Nasi Ibu Rasti", "jamBuka": "07:00", "jamTutup": "20:00", "lat": -6.893, "lng": 107.6115, "..." : "..." },
  "dishes": [
    { "id": "h9g8f7e6", "tempatId": "a1b2c3d4e5f6g7h", "nama": "Nasi Timbel Komplit", "harga": 28000, "gambar": "nasi" }
  ],
  "reviews": [
    { "id": "u1v2w3", "penulis": "Rani", "persona": "balita", "personaLabel": "Anak", "rating": 5, "komentar": "Ada kursi bayi dan toilet luas." }
  ],
  "walkability": {
    "score": 56,
    "label": "Cukup",
    "verifiedReportCount": 2,
    "disabilityBarrierCount": 1,
    "hasReports": true,
    "noReportsMessage": null,
    "environment": { "temperatureC": 24.5, "rainMm": 0, "europeanAqi": 74, "pm25": 42.1, "source": "open-meteo", "isFallback": false }
  },
  "insights": {
    "totalVerifiedReports": 2,
    "disabilityBarrierRatio": 0.5,
    "dominantIssues": [
      { "category": "no_ramp", "label": "Tidak ada ramp akses", "count": 1 },
      { "category": "broken_surface", "label": "Permukaan trotoar rusak", "count": 1 }
    ],
    "walkabilityScore": 56
  },
  "advisories": [
    { "level": "warn", "code": "MODERATE_WALKABILITY_FOR_WALK", "message": "Kelayakan jalan kaki di tujuan cukup terbatas (56/100 · Cukup)..." }
  ],
  "sources": {
    "culinearPlace": { "status": "available", "cached": false },
    "culinearDishes": { "status": "available", "cached": false },
    "culinearReviews": { "status": "available", "cached": false },
    "stepsafeWalkability": { "status": "available", "cached": false },
    "stepsafeInsights": { "status": "available", "cached": false }
  },
  "attributions": [
    "Data kuliner: CuliNear (K02 The Deadliners)",
    "Walkability & trotoar: StepSafe (K01)",
    "Cuaca & AQI: Open-Meteo"
  ]
}
```
> Gunakan field **`personaLabel`** pada `reviews` (server sudah memetakan `balita` → `"Anak"` sesuai ketentuan CuliNear).

---

### 3.3 `POST /api/v1/integration/culinary/plan` (Orkestrasi 3 Layanan)
Digunakan di layar detail kuliner saat pengguna memilih titik asal, tanggal, target jam tiba, dan moda untuk langsung melihat:
1. Jam berangkat dari **BerangkatPas** (`departure`)
2. Status buka/tutup tempat makan **CuliNear** (`openStatus`: `open` | `closing_soon` | `closed` | `unknown`)
3. Walkability & peringatan akses **StepSafe** (`walkability`, `insights`, `advisories`)
4. Objek **`schedulePrefill`** yang siap dilempar langsung ke `FormJadwalScreen`!

- **Request Body:**
```json
{
  "placeId": "a1b2c3d4e5f6g7h",
  "origin": { "lat": -6.8915, "lng": 107.6107, "label": "Kampus ITB Ganesha" },
  "date": "2026-12-10",
  "arrivalTime": "12:00",
  "mode": "walk",
  "radius": 500
}
```
- **Response `200 OK` (field penting):**
  - `openStatus`: `{ status: "open"|"closing_soon"|"closed"|"unknown", jamBuka, jamTutup, minutesUntilClose, message }`
  - `departure`: `{ arrivalAt, departAt, totalMinutes, routeMinutes, weatherMinutes, bufferMinutes, estimate, sourceStatus }` (atau `null` bila STB/OSRM sedang 503)
  - `walkability`, `insights`, `advisories`
  - `schedulePrefill`: `{ title, origin, destination, arrivalTime, date, mode, repeat: "once" }`

---

### 3.4 `GET /api/v1/integration/area-context?lat=...&lng=...&radius=500&mode=...`
Cocok untuk **`DetailScreen`** jadwal harian jika ingin memuat konteks mitra secara terpisah (non-blocking) setelah rekomendasi inti BerangkatPas tampil.

- Mengembalikan `{ location, walkability, insights, advisories, nearbyCulinary: [...max 3 tempat terdekat], sources, attributions }`.
- **Alternatif 1-panggilan:** Tersedia juga **`GET /api/v1/integration/schedules/:id/detail?date=YYYY-MM-DD`** (wajib Bearer JWT) yang mengembalikan `{ schedule, recommendation, modeComparison, areaContext, sources, attributions }` sekaligus dalam satu request.

---

## 4. Panduan Implementasi Layar & Komponen di `mobile/`

### A. Navigasi (`AppNavigator.js` & `FloatingTabBar.js`)
- Tambah tab **`Jelajah`** di `Tabs` (urutan: `Jadwal`, `Jelajah`, `Riwayat`, `Profil`) dengan ikon MaterialIcons `'explore'` atau `'restaurant'`.
- Tambah stack screen **`KulinerDetail`** pada `Stack.Navigator`.

### B. Komponen Reusable `src/components/WalkabilityCard.js`
Dipakai di **`DetailScreen`** dan **`KulinerDetailScreen`**:
- Header: Skor `walkability.score` (0–100) + badge warna berdasarkan `label`:
  - `Sangat Layak` (80–100): `c.success` / `c.successTint`
  - `Layak` (60–79): `c.primaryText` / `c.primaryTint`
  - `Cukup` (40–59): `c.accent` / `c.accentTint`
  - `Kurang Layak` / `Tidak Layak` (0–39): `c.danger` / `c.dangerTint`
- Jika `walkability.hasReports === false` (`verifiedReportCount === 0`), tampilkan keterangan `walkability.noReportsMessage` (`"Belum ada laporan trotoar di area ini"`).
- Tampilkan chip isu dominan dari `insights.dominantIssues` (pakai `item.label` + `item.count`), jumlah hambatan disabilitas (`disabilityBarrierCount`), serta ringkasan suhu & European AQI (`environment.temperatureC`, `environment.europeanAqi`).
- Render daftar `advisories` memakai komponen `Banner` (mapping `level`: `danger` → `danger`, `warn` → `warn`, `info` → `info`).
- **Fallback saat StepSafe mati (`walkability === null`):** tampilkan `Banner` info ringan *"Data kelayakan trotoar (StepSafe) sedang tidak tersedia"* — jangan memblokir layar!

### C. Tab `JelajahScreen.js`
- Chip filter kategori (`Semua`, `Tradisional`, `Legendaris`, `Viral`) + filter fasilitas aksesibilitas (`kursi_bayi`, `ramp`, `akses_kursi_roda`, `parkir`, `musala`).
- Kolom cari nama tempat (panggil API hanya saat klik tombol **Cari** / `onSubmitEditing`, bukan setiap ketikan!).
- Daftar `Card` tempat makan: nama, badge kategori, jam buka–tutup (`jamBuka–jamTutup`), jarak (`distanceMeters`), chip fasilitas khusus, tap → `navigation.navigate('KulinerDetail', { placeId: item.id, title: item.nama })`.
- Simpan hasil terakhir ke `AsyncStorage` (mis. key `'bp.jelajah.cache.v1'`) sebagai cadangan jika `degraded: true` atau koneksi offline.

### D. Layar `KulinerDetailScreen.js`
- Memanggil `api.getCulinaryPlace(placeId)`.
- Bagian 1: Info tempat (kategori, jam buka–tutup, alamat, cerita, chip fasilitas umum & khusus).
- Bagian 2: **Card "Cek Jam Berangkat & Jadwalkan"** → form ringkas (asal dari GPS / `PlacePicker`, jam tiba default `12:00`, moda `Segmented`), tombol **"Hitung jam berangkat"** memanggil `api.planCulinaryTrip(...)` → menampilkan jam berangkat BerangkatPas, badge `openStatus` (`Buka` / `Mepet tutup` / `Tutup`), dan tombol **"Jadwalkan perjalanan ke sini"** yang memanggil:
  ```js
  navigation.navigate('FormJadwal', { prefill: plan.schedulePrefill });
  ```
- Bagian 3: **`WalkabilityCard`** (StepSafe).
- Bagian 4: **Daftar Hidangan** (`dishes`, format harga `Rp 28.000`).
- Bagian 5: **Ulasan Berpersona** (`reviews`, badge `personaLabel` + rating bintang + komentar).

### E. Penyesuaian `FormJadwalScreen.js`
- Cek `const prefill = route.params?.prefill || null;`
- Bila `!editing && prefill`, gunakan nilai `prefill` (`title`, `origin`, `destination`, `arrivalTime`, `date`, `mode`, `repeat: 'once'`) sebagai nilai awal `useForm(...)`, dan jangan timpa `mode` dari `getProfile()` jika `prefill.mode` sudah diset.

### F. Penyesuaian `DetailScreen.js`
- Setelah `load()` mendapat `rec` (dan koordinat tujuan dari `schedule?.destination`), panggil `api.getAreaContext({ lat, lng, radius: 500, mode: rec.mode })` secara terpisah di `try/catch` (atau gunakan `api.getScheduleDetailEnriched(scheduleId, date)`).
- Tampilkan **`WalkabilityCard`** di bawah kartu *"Bandingkan moda"*.
- Tampilkan **Card "Kuliner Terdekat di Sekitar Tujuan"** dari `areaContext.nearbyCulinary` (jika array kosong atau `sources.culinear.status === 'unavailable'`, tampilkan keterangan singkat tanpa crash). Ketuk item → `navigation.navigate('KulinerDetail', { placeId: item.id, title: item.nama })`.

### G. Atribusi di `ProfilScreen.js` (`CREDITS`)
Tambahkan dua baris atribusi wajib berikut di `CREDITS` pada `mobile/src/screens/ProfilScreen.js`:
```js
{ icon: 'restaurant', name: 'Data kuliner: CuliNear (K02 The Deadliners)', url: 'https://github.com/SalsabilaShofiyah/culinear' },
{ icon: 'directions-walk', name: 'Walkability & trotoar: StepSafe (K01)', url: 'https://github.com/evantanuri/StepSafe' },
```
*(Atribusi Open-Meteo dan OSRM/OpenStreetMap sudah ada; lengkapi label Open-Meteo menjadi `Prakiraan cuaca & AQI: Open-Meteo`.)*

---

## 5. Checklist Ketahanan Gangguan & Pengujian PWAM (Slide 22)

Pastikan pengujian di `mobile/` (Jest + tabel uji fungsional) memverifikasi:
1. **API CuliNear mati (`sources.culinear.status === 'unavailable'`):** Tab Jelajah menampilkan data cache `AsyncStorage` atau pesan kosong ramah + tombol "Coba lagi"; `DetailScreen` jadwal tetap tampil normal.
2. **API StepSafe mati (`sources.stepsafeWalkability.status === 'unavailable'`):** `WalkabilityCard` menampilkan banner info fallback tanpa crash; `KulinerDetail` & `DetailScreen` tetap berfungsi penuh.
3. **Layanan Integrasi offline / timeout:** Layar tidak crash, menampilkan `StateView` error dengan tombol retry (dan cache lokal bila tersedia).
4. **Tidak ada `X-API-Key` di folder `mobile/`** (verifikasi dengan pencarian string `X-API-Key` / `stepsafe_key_` / `bp_`).
5. **Uji APK Release (`eas.json`):** Pastikan `EXPO_PUBLIC_API_URL` di profil `preview` dan `production` mengarah ke URL HTTPS Layanan Integrasi yang aktif sebelum build APK.
