# BerangkatPas Mobile

Aplikasi Android BerangkatPas (Expo SDK 58, React Native 0.88). Aplikasi menghitung jam berangkat agar tiba tepat waktu, menjelaskan alasannya, membandingkan moda, dan menambahkan tempat makan CuliNear serta konteks walkability StepSafe melalui layanan integrasi.

Gambaran proyek, kontrak API, dan layanan integrasi ada di [README utama](../README.md).

Panduan fitur Berangkat Bareng (papan grup, kode gabung, privasi asal): [BERANGKAT_BARENG_FRONTEND_HANDOFF.md](../BERANGKAT_BARENG_FRONTEND_HANDOFF.md).

## Menjalankan

Syarat: Node.js 24+ dan Expo Go atau emulator Android.

```sh
npm ci
cp .env.example .env.local
npx expo start
```

| Variabel | Bawaan |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | `https://tubesenamsks.stei.site` |
| `EXPO_PUBLIC_INTEGRATION_URL` | `https://berangkatpas-integration.vercel.app` |

`.env.local` tidak boleh di-commit. Nilai `EXPO_PUBLIC_API_URL` dengan akhiran `/api` juga diterima. Ponsel perlu alamat backend yang dapat dijangkaunya, misalnya URL HTTPS publik.

## Build APK

```sh
npm install -g eas-cli
eas login
eas build --platform android --profile preview
```

Profil `preview` dan `production` pada `eas.json` sudah memuat kedua URL HTTPS.

## Pengujian

```sh
npm test
```

Jest (jest-expo) menjalankan 25 berkas uji dengan 267 kasus: klien API, sesi, validasi, logika perjalanan dan notifikasi, util waktu dan mitra, pemilih tempat dan peta, serta layar-layar utama.

## Struktur

| Folder | Isi |
| --- | --- |
| `src/screens` | dua belas layar |
| `src/components` | komponen bersama (tombol, kartu, spanduk, pemilih tempat, tanggal, dan peta) |
| `src/services` | `ApiService` (klien inti dan integrasi), penyimpanan token, cache, pengingat |
| `src/context` | `AuthContext` (sesi) |
| `src/navigation` | stack dan tab mengambang |
| `src/utils` | validasi, waktu, logika mitra |
| `__tests__` | uji Jest |

## Catatan keamanan

`X-API-Key` hanya untuk integrasi kelompok lain dan tidak boleh ditanam di aplikasi. Token pengguna disimpan di `expo-secure-store`. Kunci mitra CuliNear dan StepSafe hanya ada di server layanan integrasi.

## Kontrak backend

- Kontrak layanan integrasi: [integration-service/openapi.yaml](../integration-service/openapi.yaml)
- Kontrak: [openapi.yaml](../openapi.yaml)
