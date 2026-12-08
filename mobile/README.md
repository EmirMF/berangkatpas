# Mobile BerangkatPas

Folder ini disiapkan untuk aplikasi mobile (frontend). Kode aplikasi dapat ditambahkan di sini tanpa memindahkan backend yang sudah ada di root repositori.

## Kontrak backend

- Panduan layar, sesi, dan sinkronisasi pengingat: [FRONTEND_HANDOFF.md](../FRONTEND_HANDOFF.md).
- Kontrak lengkap: [openapi.yaml](../openapi.yaml), tersedia juga melalui Swagger UI di `/api/docs` saat backend berjalan.
- Aplikasi memakai `https://tubesenamsks.stei.site` secara default dan pada profil EAS `preview` dan `production`.
- Untuk mengganti backend saat pengembangan, salin `.env.example` ke `.env.local` di folder `mobile` dan ubah `EXPO_PUBLIC_API_URL`. Nilai dengan akhiran `/api` juga diterima. Backend Docker Compose tersedia di `http://localhost:8080` dari laptop. Ponsel perlu URL yang dapat dijangkaunya, seperti URL HTTPS publik.

Endpoint aplikasi pengguna memakai Bearer JWT. `X-API-Key` hanya untuk integrasi kelompok lain dan tidak boleh ditanam di aplikasi mobile. Aplikasi menjadwalkan notifikasi lokal dari `GET /api/v1/reminders/manifest` serta membuka `navigationUrl` saat pengguna memilih navigasi.
