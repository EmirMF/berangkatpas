# Frontend Handoff: Fitur Berangkat Bareng (A1)

Dokumen ini adalah panduan implementasi sisi **aplikasi mobile (`mobile/`)** untuk fitur **Berangkat Bareng** (*group meetup departure coordinator*) yang backend-nya telah diimplementasikan di branch `feat/berangkat-bareng` (`/api/v1/meetups/*`).

## 1. Gambaran Fitur & Arsitektur

- **Nilai utama:** Satu titik temu dan satu jam kumpul, tetapi setiap peserta otomatis mendapat **jam berangkat masing-masing** sesuai titik asal, moda transportasi, prakiraan cuaca, dan kalibrasi cadangan pribadinya.
- **Model Hybrid (anti *cold-start*):**
  1. **Peserta berakun** bergabung menggunakan **kode 6 karakter** (mis. `K7M4XP`). Saat host membuat acara atau peserta bergabung via kode, backend **otomatis membuatkan jadwal sekali jalan tertaut** di `/api/v1/schedules` (`myScheduleId`) sehingga peserta langsung mendapat countdown di tab `Jadwal`, notifikasi lokal via `syncReminders(api)`, dan kalibrasi buffer pribadi.
  2. **Peserta manual (tamu)** dapat ditambahkan langsung oleh host (nama, asal, moda) tanpa perlu akun agar fitur langsung bermanfaat meski baru 1 orang yang menginstal aplikasi.
  3. **Bagikan ke chat (WhatsApp/dll.):** Satu tombol memakai `Share.share` dari React Native untuk mengirim ringkasan jam berangkat semua peserta.
- **Privasi titik asal:** Peserta memilih lewat toggle **"Sembunyikan lokasi asalku"** (default **`true` / tersembunyi**). Backend **tidak pernah** mengirim `lat`/`lng` ke anggota lain, dan hanya mengirim `originLabel` jika `hideOrigin === false`.
- **Aturan grup:** Maksimal **10 peserta aktif** per acara (`MAX_MEETUP_MEMBERS = 10`). Hanya host yang bisa mengubah/membatalkan acara dan menambah/menghapus peserta manual. Peserta berakun bisa mengubah data keberangkatan/privasi/status sendiri atau keluar grup.
- **Base URL & Proxy:** Tidak perlu ubah konfigurasi URL atau `integration-service/`. Semua endpoint `/api/v1/meetups/*` memakai `request()` biasa di `ApiService.js` (dengan `Authorization: Bearer <token>`), dan otomatis diteruskan jika mobile mengarah ke `integration-service`.

---

## 2. Tambahan di `mobile/src/services/ApiService.js`

### A. Tambah pesan error ramah di objek `FRIENDLY`

```js
MEETUP_NOT_FOUND: 'Acara Berangkat Bareng tidak ditemukan atau sudah dibatalkan.',
MEETUP_FULL: 'Grup sudah penuh (maksimal 10 peserta).',
ALREADY_JOINED: 'Kamu sudah tergabung di acara ini.',
FORBIDDEN: 'Hanya pembuat acara atau pemilik data yang dapat melakukan aksi ini.',
HOST_CANNOT_LEAVE: 'Pembuat acara tidak bisa keluar sendiri. Gunakan Batalkan acara.',
INVALID_CODE: 'Kode gabung harus 6 karakter.',
```

### B. Tambah metode API di `createApi()`

```js
listMeetups: async () => (await request('/api/v1/meetups')).items,
createMeetup: (payload) => request('/api/v1/meetups', { method: 'POST', body: payload }),
getMeetup: (id) => request(`/api/v1/meetups/${encodeURIComponent(id)}`),
updateMeetup: (id, payload) => request(`/api/v1/meetups/${encodeURIComponent(id)}`, { method: 'PUT', body: payload }),
deleteMeetup: (id) => request(`/api/v1/meetups/${encodeURIComponent(id)}`, { method: 'DELETE' }),
joinMeetup: (payload) => request('/api/v1/meetups/join', { method: 'POST', body: payload }),
addMeetupGuest: (meetupId, payload) =>
  request(`/api/v1/meetups/${encodeURIComponent(meetupId)}/guests`, { method: 'POST', body: payload }),
updateMeetupMember: (meetupId, memberId, payload) =>
  request(`/api/v1/meetups/${encodeURIComponent(meetupId)}/members/${encodeURIComponent(memberId)}`, {
    method: 'PATCH',
    body: payload,
  }),
removeMeetupMember: (meetupId, memberId) =>
  request(`/api/v1/meetups/${encodeURIComponent(meetupId)}/members/${encodeURIComponent(memberId)}`, {
    method: 'DELETE',
  }),
```

---

## 3. Kontrak API Backend (`/api/v1/meetups/*`)

Semua endpoint memerlukan `Authorization: Bearer <token>`. Kontrak lengkap juga tersedia di `openapi.yaml` (`/api/docs/`).

### 3.1 `GET /api/v1/meetups`
Daftar acara aktif tempat user menjadi host atau anggota aktif (diurutkan tanggal & jam kumpul terdekat).

**Response `200 OK`:**
```json
{
  "items": [
    {
      "id": "b1f2c3d4-...",
      "code": "K7M4XP",
      "title": "Kumpul di Braga",
      "destination": { "lat": -6.9175, "lng": 107.6096, "label": "Kopi Toko Djawa" },
      "date": "2026-12-25",
      "arrivalTime": "19:00",
      "isHost": true,
      "myMemberId": "m1-...",
      "myScheduleId": "s1-...",
      "myStatus": "planned",
      "myMode": "motorcycle",
      "memberCount": 3,
      "maxMembers": 10,
      "createdAt": "2026-12-20T04:00:00.000Z",
      "updatedAt": "2026-12-20T04:00:00.000Z"
    }
  ]
}
```

### 3.2 `POST /api/v1/meetups`
Membuat acara baru + otomatis membuat jadwal sekali jalan tertaut untuk host.

**Request Body:**
```json
{
  "title": "Kumpul di Braga",
  "destination": { "lat": -6.9175, "lng": 107.6096, "label": "Kopi Toko Djawa" },
  "date": "2026-12-25",
  "arrivalTime": "19:00",
  "displayName": "Andi",
  "origin": { "lat": -6.8915, "lng": 107.6107, "label": "Kampus ITB" },
  "mode": "motorcycle",
  "hideOrigin": true,
  "preparationMinutes": 15
}
```
- `hideOrigin` opsional (default `true`).
- `preparationMinutes` opsional integer `0–120` (default `0`).
- **Response `201 Created`:** mengembalikan objek **`MeetupDetail`** (sama dengan `GET /api/v1/meetups/:id`).
- **Penting:** Panggil `syncReminders(api)` setelah berhasil agar notifikasi lokal jadwal tertaut langsung aktif.

### 3.3 `POST /api/v1/meetups/join`
Gabung ke acara lewat kode 6 karakter + otomatis membuat jadwal sekali jalan tertaut untuk peserta.

**Request Body:**
```json
{
  "code": "K7M4XP",
  "displayName": "Budi",
  "origin": { "lat": -6.8722, "lng": 107.6186, "label": "Dago Atas" },
  "mode": "car",
  "hideOrigin": true,
  "preparationMinutes": 10
}
```
- Backend otomatis menormalisasi kode (huruf kecil, spasi, atau strip seperti `k7m-4xp` tetap diterima).
- **Response `201 Created`:** objek **`MeetupDetail`**.
- **Error:** `400 INVALID_CODE`, `404 MEETUP_NOT_FOUND`, `409 ALREADY_JOINED`, `409 MEETUP_FULL`.
- **Penting:** Panggil `syncReminders(api)` setelah berhasil bergabung.

### 3.4 `GET /api/v1/meetups/:id`
Detail acara beserta daftar peserta aktif yang **sudah diurutkan dari jam berangkat paling awal** (`departAt` ascending). Peserta yang rutenya gagal dihitung diletakkan paling bawah dengan `recommendation: null` dan `recommendationError`.

**Response `200 OK` (`MeetupDetail`):**
```json
{
  "id": "b1f2c3d4-...",
  "code": "K7M4XP",
  "title": "Kumpul di Braga",
  "destination": { "lat": -6.9175, "lng": 107.6096, "label": "Kopi Toko Djawa" },
  "date": "2026-12-25",
  "arrivalTime": "19:00",
  "isHost": true,
  "myMemberId": "m-andi",
  "myScheduleId": "s-andi",
  "memberCount": 3,
  "maxMembers": 10,
  "members": [
    {
      "id": "m-budi",
      "displayName": "Budi",
      "isHost": false,
      "isMe": false,
      "isGuest": false,
      "mode": "car",
      "status": "departed",
      "hideOrigin": true,
      "originHidden": true,
      "originLabel": null,
      "recommendation": {
        "arrivalAt": "2026-12-25T19:00:00+07:00",
        "departAt": "2026-12-25T18:05:00+07:00",
        "prepareAt": "2026-12-25T17:55:00+07:00",
        "preparationMinutes": 10,
        "routeMinutes": 45,
        "weatherMinutes": 0,
        "bufferMinutes": 10,
        "totalMinutes": 55,
        "rainProbability": 20,
        "mode": "car",
        "estimate": null,
        "source": { "route": { "stale": false }, "weather": { "stale": false, "unavailable": false } }
      },
      "recommendationError": null
    },
    {
      "id": "m-sari",
      "displayName": "Sari",
      "isHost": false,
      "isMe": false,
      "isGuest": true,
      "mode": "walk",
      "status": "planned",
      "hideOrigin": false,
      "originHidden": false,
      "originLabel": "Ciumbuleuit",
      "origin": { "lat": -6.881, "lng": 107.604, "label": "Ciumbuleuit" },
      "recommendation": { "departAt": "2026-12-25T18:20:00+07:00", "totalMinutes": 40, "..." : "..." },
      "recommendationError": null
    },
    {
      "id": "m-andi",
      "displayName": "Andi",
      "isHost": true,
      "isMe": true,
      "isGuest": false,
      "mode": "motorcycle",
      "status": "planned",
      "hideOrigin": true,
      "originHidden": false,
      "originLabel": "Kampus ITB",
      "origin": { "lat": -6.8915, "lng": 107.6107, "label": "Kampus ITB" },
      "scheduleId": "s-andi",
      "preparationMinutes": 15,
      "recommendation": { "departAt": "2026-12-25T18:35:00+07:00", "totalMinutes": 25, "..." : "..." },
      "recommendationError": null
    }
  ]
}
```

> **Catatan privasi field `members[]`:**
> - `origin` (`lat`, `lng`) hanya hadir jika `isMe === true` atau (`isGuest === true && meetup.isHost === true`).
> - `originLabel` bernilai `null` dan `originHidden: true` jika anggota lain menyembunyikan asalnya.
> - `scheduleId` dan `preparationMinutes` hanya hadir untuk `isMe === true`.

### 3.5 `PUT /api/v1/meetups/:id` *(Host saja)*
Mengubah `{ title, destination, date, arrivalTime }`. Backend otomatis memperbarui seluruh jadwal sekali jalan tertaut milik semua anggota berakun. Mengembalikan **`MeetupDetail`** terbaru (`200 OK`). Panggil `syncReminders(api)` setelah sukses.

### 3.6 `DELETE /api/v1/meetups/:id` *(Host saja)*
Membatalkan acara & menonaktifkan seluruh jadwal tertaut milik anggota (`204 No Content`). Panggil `syncReminders(api)` setelah sukses.

### 3.7 `POST /api/v1/meetups/:id/guests` *(Host saja)*
Menambah peserta manual tanpa akun (`{ displayName, origin, mode, hideOrigin = false }`). Mengembalikan **`MeetupMember`** (`201 Created`) atau `409 MEETUP_FULL` bila sudah 10 peserta.

### 3.8 `PATCH /api/v1/meetups/:id/members/:memberId`
Mengubah sebagian field anggota (`displayName`, `origin`, `mode`, `hideOrigin`, `preparationMinutes`, `status`).
- **Akses:** Anggota berakun hanya bisa mengubah dirinya sendiri; Host bisa mengubah tamu manual (`isGuest: true`).
- **Nilai `status`:** `'planned' | 'departed' | 'arrived'`.
- Jika `origin`, `mode`, atau `preparationMinutes` berubah pada anggota berakun, jadwal tertaut ikut diperbarui otomatis → panggil `syncReminders(api)`.
- **Response `200 OK`:** objek **`MeetupMember`** terbaru.

### 3.9 `DELETE /api/v1/meetups/:id/members/:memberId`
- Anggota berakun menghapus dirinya sendiri = **Keluar dari grup** (jadwal tertaut ikut dinonaktifkan).
- Host dapat menghapus tamu manual atau mengeluarkan anggota lain.
- Host tidak boleh menghapus dirinya sendiri (`400 HOST_CANNOT_LEAVE`, arahkan ke `DELETE /api/v1/meetups/:id`).
- **Response:** `204 No Content`. Panggil `syncReminders(api)` setelah sukses.

---

## 4. Panduan Implementasi Layar & Komponen di `mobile/`

### A. Utilitas Baru: `mobile/src/utils/meetup.js`
Buat helper murni untuk dipakai ulang antar layar & mudah diuji Jest:
- `normalizeCode(raw)`: `String(raw || '').toUpperCase().replace(/[\s-]+/g, '').trim().slice(0, 6)`.
- `validateMeetupForm(values, { editing })`: validasi `title` (1–80), `destination`, `date` (`YYYY-MM-DD`), `arrivalTime` (`HH:mm`), dan jika `!editing`: `displayName` (1–40), `origin`, `mode`, `preparationMinutes` (0–120).
- `validateMemberForm(values)`: validasi `displayName`, `origin`, `mode` (untuk modal gabung kode / tambah tamu / edit keberangkatan).
- `statusMeta(status)`:
  - `planned` → `{ label: 'Belum berangkat', tone: 'muted' }`
  - `departed` → `{ label: 'Dalam perjalanan', tone: 'primary' }`
  - `arrived` → `{ label: 'Sudah sampai', tone: 'success' }`
- `buildShareMessage(meetup)`: menyusun pesan siap kirim ke WhatsApp/chat. **Wajib menghormati privasi** (`!m.hideOrigin && m.originLabel`):
  ```text
  Berangkat Bareng: Kumpul di Braga
  Tujuan: Kopi Toko Djawa · 25 Des · Tiba 19:00
  Kode gabung di BerangkatPas: K7M4XP

  Jadwal berangkat:
  • Budi (Mobil) — berangkat 18:05 (55 mnt)
  • Sari (Jalan · Ciumbuleuit) — berangkat 18:20 (40 mnt)
  • Andi (Motor) — berangkat 18:35 (25 mnt)
  ```
  *(Jika `m.recommendation === null`, tulis `belum bisa dihitung`.)*

---

### B. Navigasi: `mobile/src/navigation/AppNavigator.js`
- **Jangan menambah tab baru** di `FloatingTabBar` (tetap 4 tab: `Jadwal`, `Jelajah`, `Riwayat`, `Profil`).
- Tambahkan 2 Stack Screen baru di `Stack.Navigator` (saat `status === 'signedIn'`):
  ```jsx
  <Stack.Screen name="FormBareng" component={FormBarengScreen} />
  <Stack.Screen name="BarengDetail" component={BarengDetailScreen} />
  ```

---

### C. Modifikasi Ringan: `mobile/src/screens/JadwalScreen.js`
1. **Muat daftar meetup non-blocking** di `load()`:
   - Panggil `api.listMeetups().then(setMeetups).catch(() => {})` agar jika server/jaringan gagal, tab `Jadwal` tetap tampil normal.
   - Buat lookup `meetupByScheduleId = new Map(meetups.filter((m) => m.myScheduleId).map((m) => [m.myScheduleId, m]))`.
2. **Strip / Kartu "Berangkat bareng"** (taruh di bawah `HeroCard` atau sebelum daftar `Jadwal lainnya`):
   - Header dengan judul **"Berangkat bareng"** dan 2 tombol kecil:
     - **Buat** → `navigation.navigate('FormBareng', {})`
     - **Gabung** → buka modal `GabungBarengSheet`
   - Jika `meetups.length > 0`, tampilkan daftar ringkas acara aktif (judul, `formatDate(m.date) · tiba ${m.arrivalTime}`, jumlah peserta `${m.memberCount} orang`, kode `m.code`), ketuk → `navigation.navigate('BarengDetail', { meetupId: m.id, title: m.title })`.
   - Jika kosong, tampilkan 1 kalimat ajakan singkat (*"Satu titik temu, tiap orang dapat jam berangkat sendiri."*).
3. **Badge "Bareng" di baris jadwal tertaut:**
   - Pada `renderRow(sc, i)`, cek `const linkedMeetup = meetupByScheduleId.get(sc.id)`. Bila ada, tampilkan pill/label kecil `"Bareng"` dan kirim `meetup: linkedMeetup` di `navigation.navigate('Detail', { ..., meetup: linkedMeetup })`.
4. **Sinkronisasi status otomatis (penting!):**
   - Di `startTrip(sc, next)`: setelah `saveTrip(t)`, cek `const m = meetupByScheduleId.get(sc.id)`. Jika ada, jalankan best-effort:
     ```js
     api.updateMeetupMember(m.id, m.myMemberId, { status: 'departed' }).catch(() => {});
     ```
   - Di `finishTrip(sc, next)`: setelah `api.sendFeedback(...)` sukses, cek `const m = meetupByScheduleId.get(sc.id)`. Jika ada, jalankan best-effort:
     ```js
     api.updateMeetupMember(m.id, m.myMemberId, { status: 'arrived' }).catch(() => {});
     ```

---

### D. Modifikasi Ringan: `mobile/src/screens/DetailScreen.js`
- Baca `const meetup = route.params?.meetup || null;`.
- Bila `meetup` ada, tampilkan satu kartu/tombol pintas (gaya mirip kartu `ADA DI CULINEAR` yang sudah ada di baris 301–317 `DetailScreen.js`):
  - Caption: `BERANGKAT BARENG · KODE ${meetup.code}`
  - Judul: `${meetup.memberCount} peserta · Lihat papan grup`
  - `onPress`: `navigation.navigate('BarengDetail', { meetupId: meetup.id, title: meetup.title })`.

---

### E. Modifikasi Ringan: `mobile/src/screens/KulinerDetailScreen.js`
- Di dalam `HeroCard` ("Mau ke sini? Cek jam berangkatnya", sekitar baris 181–193), tepat di bawah tombol **"Cek jam berangkat"**, tambahkan 1 tombol pintas:
  ```jsx
  <Button
    title="Ajak berangkat bareng"
    icon="groups"
    variant="tint"
    disabled={!canCheck}
    onPress={() =>
      navigation.navigate('FormBareng', {
        prefill: {
          title: `Makan di ${place.nama}`.slice(0, 80),
          destination: { lat: place.lat, lng: place.lng, label: place.nama },
          date,
          arrivalTime: clock,
          mode,
          origin,
        },
      })
    }
  />
  ```

---

### F. Layar Baru: `mobile/src/screens/FormBarengScreen.js`
Mendukung 2 mode: **Buat baru** (`!editing`) dan **Ubah acara** (`editing = route.params?.meetup`, khusus host).
- Prefill otomatis:
  - `route.params?.prefill` (dari `KulinerDetailScreen`) mengisi `title`, `destination`, `date`, `arrivalTime`, `mode`, `origin`.
  - Dari `getProfile(accountKey(user))` mengisi default `displayName` (`p.name`), `mode` (`p.defaultMode` jika belum di-prefill), dan `preparationMinutes` (`p.defaultPrepMinutes`).
- Bagian form:
  1. **Detail acara:** Nama acara (`TextInput` max 80), Titik temu (`PlacePicker`), Tanggal (`YYYY-MM-DD`, bisa reuse `DatePickerSheet`), Jam kumpul (`HH:mm`).
  2. **Keberangkatanmu *(hanya saat buat baru)*:** Nama panggilan (max 40), Titik asal (`PlacePicker` dengan `allowGps`), Moda (`Segmented`), Waktu bersiap (`Stepper`), dan `Switch` **"Sembunyikan lokasi asalku dari peserta lain"** (default `true`).
- Submit:
  - Buat baru → `api.createMeetup(payload)` → `syncReminders(api).catch(() => {})` → `navigation.replace('BarengDetail', { meetupId: created.id, title: created.title })`.
  - Ubah → `api.updateMeetup(editing.id, { title, destination, date, arrivalTime })` → `syncReminders(api).catch(() => {})` → `navigation.goBack()`.

---

### G. Komponen Baru: `mobile/src/components/GabungBarengSheet.js`
Modal / bottom sheet yang dibuka dari tombol **Gabung** di `JadwalScreen`:
- Input kode 6 karakter (`autoCapitalize="characters"`, `maxLength={7}` supaya strip masih bisa diketik lalu dinormalisasi).
- Nama panggilan (prefill dari `profileStore`), Titik asal (`PlacePicker` + `allowGps`), Moda (`Segmented`), Waktu bersiap (`Stepper`), dan `Switch` **"Sembunyikan lokasi asalku"** (default `true`).
- Submit → `api.joinMeetup(...)` → `syncReminders(api).catch(() => {})` → tutup modal → `navigation.navigate('BarengDetail', { meetupId: res.id, title: res.title })`.
- Tampilkan `Banner tone="danger"` jika kode tidak ditemukan (`404`), grup penuh (`409 MEETUP_FULL`), atau sudah tergabung (`409 ALREADY_JOINED`).

---

### H. Layar Baru: `mobile/src/screens/BarengDetailScreen.js`
Layar papan **Berangkat Bareng** (`route.params.meetupId`):
1. **HeroCard (ringkasan acara & kode):**
   - Nama acara, tujuan (`destination.label`), tanggal (`formatDate(meetup.date)`), jam kumpul (`tiba ${meetup.arrivalTime}`).
   - Pill **Kode Gabung** besar (`meetup.code`) + tombol **Bagikan ke chat** (`Share.share({ message: buildShareMessage(meetup) })`).
2. **Daftar Peserta (`meetup.members`, sudah terurut paling awal berangkat dari backend):**
   - Header: `Peserta (${meetup.memberCount}/${meetup.maxMembers})` + pull-to-refresh (`RefreshControl`) untuk menyegarkan status & estimasi terbaru.
   - Setiap baris/kartu peserta menampilkan:
     - Nama + badge peran (`Kamu`, `Host`, atau `Manual`).
     - Ikon & label moda (`Jalan` / `Motor` / `Mobil`), plus `originLabel` bila `!m.originHidden && m.originLabel` (jika `m.originHidden`, jangan tampilkan teks lokasi asal — cukup tampilkan moda atau keterangan halus *"Lokasi asal disembunyikan"*).
     - Jam berangkat besar (`clockOf(m.recommendation.departAt)`) + durasi (`minutesLabel(m.recommendation.totalMinutes)`) + indikator hujan jika `m.recommendation.weatherMinutes > 0`.
     - Jika `m.recommendation === null`, tampilkan *"Estimasi belum tersedia"* tanpa crash.
     - Pill status (`Belum berangkat` / `Dalam perjalanan` / `Sudah sampai`).
     - Tombol hapus (ikon `close`/`delete-outline`) pada peserta lain/tamu khusus bila `meetup.isHost && !m.isMe`.
3. **Aksi di bagian bawah layar:**
   - **Ubah keberangkatanku:** buka modal ringkas untuk mengubah `origin`, `mode`, `hideOrigin`, `preparationMinutes`, dan `status` milik diri sendiri (`api.updateMeetupMember`).
   - **Buka detail jadwalku:** jika `meetup.myScheduleId` ada, navigasi ke `Detail` (`{ scheduleId: meetup.myScheduleId, date: meetup.date, title: meetup.title, meetup }`) agar pengguna bisa melihat `WalkabilityCard`, ring breakdown, dan navigasi peta.
   - **Tambah teman manual *(khusus host, bila `memberCount < maxMembers`)*:** modal ringkas isi nama, asal (`PlacePicker`), dan moda → `api.addMeetupGuest`.
   - **Host:** tombol **Ubah acara** (`navigation.navigate('FormBareng', { meetup })`) & **Batalkan acara** (`Alert.alert` konfirmasi → `api.deleteMeetup` → `syncReminders` → `navigation.goBack()`).
   - **Peserta non-host:** tombol **Keluar dari grup** (`Alert.alert` konfirmasi → `api.removeMeetupMember(meetup.id, meetup.myMemberId)` → `syncReminders` → `navigation.goBack()`).

---

## 5. Checklist Pengujian Frontend

### Unit & Component Test (Jest di `mobile/`)
- [ ] `ApiService.test.js`: uji pemanggilan seluruh metode baru `listMeetups`, `createMeetup`, `joinMeetup`, `getMeetup`, `updateMeetup`, `deleteMeetup`, `addMeetupGuest`, `updateMeetupMember`, `removeMeetupMember`, dan mapping `friendlyMessage` untuk `MEETUP_FULL` / `MEETUP_NOT_FOUND` / `ALREADY_JOINED`.
- [ ] `meetup.test.js`: uji `normalizeCode`, validasi form, dan `buildShareMessage` (pastikan label asal peserta yang `originHidden: true` tidak ikut masuk teks share).
- [ ] `BarengDetailScreen.test.js`: uji urutan peserta, tampilan privasi asal, tombol tambah tamu hanya muncul untuk host, tombol keluar hanya untuk non-host, dan fallback saat `recommendation === null`.
- [ ] `JadwalScreen.test.js` & `KulinerDetailScreen.test.js`: uji render strip Berangkat Bareng, sinkronisasi `updateMeetupMember` saat `Mulai berangkat`/`Sudah sampai`, dan navigasi prefill dari tombol "Ajak berangkat bareng".

### Pengujian Manual End-to-End
- [ ] **Mode 1 pengguna + teman manual:** Buat acara → cek jadwal tertaut muncul di tab `Jadwal` → tambah 2 teman manual → pastikan urutan paling awal di atas → klik Bagikan ke chat.
- [ ] **Mode multi-akun + privasi:** Login akun ke-2 → gabung pakai kode 6 karakter → cek default toggle sembunyikan asal aktif → pastikan di layar Host asal akun ke-2 tidak muncul → matikan toggle di akun ke-2 → pastikan label asal muncul di layar Host.
- [ ] **Sinkronisasi status & perubahan host:** Akun ke-2 klik **Mulai berangkat** di tab `Jadwal` → pull-to-refresh di layar Host → status berubah menjadi *Dalam perjalanan*. Host ubah jam kumpul → cek jadwal tertaut di tab `Jadwal` akun ke-2 ikut berubah jamnya.
- [ ] **Pintasan CuliNear:** Dari tab `Jelajah` → buka detail tempat makan → klik **"Ajak berangkat bareng"** → cek tujuan, tanggal, dan jam kumpul sudah terisi otomatis di `FormBareng`.
