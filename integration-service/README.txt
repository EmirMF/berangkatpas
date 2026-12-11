================================================================================
BERANGKATPAS INTEGRATION SERVICE — TUGAS 3 (II3160 TST x II3140 PWAM)
================================================================================

Kelompok   : Emir Muhammad Firassiyan (18224066) & Ghaisan Nufail (18224090)
Proyek     : BerangkatPas — Sistem Penentuan Jam Berangkat Adaptif
Repositori : https://github.com/EmirMF/berangkatpas
URL Aktif  : https://berangkatpas-integration.vercel.app
Swagger UI : https://berangkatpas-integration.vercel.app/api/docs/
OpenAPI    : https://berangkatpas-integration.vercel.app/api/openapi.yaml
Mitra API  :
  1. CuliNear (K02 The Deadliners — Tiara Clianta Andiwi & Salsabila Shofiyah)
     Base URL   : https://thedeadliners.stei.site/api
     Endpoint   : GET /api/partner/tempat, /api/partner/tempat/{id},
                  GET /api/partner/hidangan, GET /api/partner/ulasan, GET /api/health
     Format     : JSON (X-API-Key di .env server; rate limit 10 req/dtk, burst 20)
     Kontak     : github.com/SalsabilaShofiyah/culinear
  2. StepSafe (K01 — Evan Nathanael Tanuri & Satria Guna Darma)
     Base URL   : https://stepsafe.stei.fun/api
     Endpoint   : GET /api/walkability, GET /api/insights, GET /api/reports,
                  GET /api/health
     Format     : JSON (X-API-Key di .env server; rate limit 10 req/dtk, burst 20, HTTP 429)
     Kontak     : github.com/evantanuri/StepSafe

--------------------------------------------------------------------------------
1. ARSITEKTUR LAYANAN GABUNGAN (SESUAI SLIDE 11)
--------------------------------------------------------------------------------
Aplikasi Mobile (React Native / Expo)
        |
        +---> STB BerangkatPas (core: https://tubesenamsks.stei.site)
        |
        v  (endpoint integrasi — HTTPS)
Layanan Integrasi (https://berangkatpas-integration.vercel.app — di luar STB)
   |                |                         |
   v                v (X-API-Key di .env)     v (X-API-Key di .env)
STB BerangkatPas   CuliNear API (K02)        StepSafe API (K01)
(Docker Core)      Katalog kuliner & ulasan  Walkability, isu trotoar & AQI

Prinsip arsitektur:
- STB tetap murni menjalankan microservice inti BerangkatPas (tidak dibebani
  layanan integrasi).
- Seluruh X-API-Key mitra disimpan HANYA di environment variables server
  integration-service, tidak pernah masuk aplikasi mobile atau GitHub.
- Transparent proxy /api/v1/* ke STB tetap tersedia untuk mode 1 Base URL;
  pada konfigurasi aplikasi mobile saat ini, fitur core diarahkan langsung ke
  https://tubesenamsks.stei.site dan fitur integrasi ke
  https://berangkatpas-integration.vercel.app.
- Menggunakan Promise.allSettled, timeout ketat (CuliNear 8s, StepSafe 6s,
  BerangkatPas 10s), cache TTL 10–12 menit + fallback stale cache, serta
  partner mock fallback opsional (ENABLE_PARTNER_MOCK_FALLBACK=true; menandai
  sumber dengan status "mock", mock: true, dan fallbackReason) agar gangguan
  salah satu API mitra tidak membuat layanan/aplikasi crash.

--------------------------------------------------------------------------------
2. DAFTAR ENDPOINT LAYANAN INTEGRASI
--------------------------------------------------------------------------------
- GET  /api/health[?deep=true]
       Status layanan integrasi (tambahkan ?deep=true untuk cek 3 upstream).
- GET  /api/docs/  &  GET /api/openapi.yaml
       Dokumentasi Swagger UI & kontrak OpenAPI 3.0.3.
- GET  /api/v1/integration/culinary/places
       Katalog kuliner CuliNear (query: jenis, fasilitas, kota, q, lat, lng,
       page, perPage).
- GET  /api/v1/integration/culinary/places/:id
       Detail tempat makan + hidangan + ulasan berpersona (CuliNear) digabung
       dengan Walkability Index & Area Insights (StepSafe).
- POST /api/v1/integration/culinary/plan
       Orkestrasi 3 layanan sekaligus: CuliNear (jam buka & koordinat) +
       BerangkatPas STB (rekomendasi jam berangkat) + StepSafe (walkability &
       isu trotoar) + evaluasi buka/tutup & schedulePrefill.
- GET  /api/v1/integration/area-context?lat=...&lng=...&radius=500&mode=walk
       Kondisi walkability/AQI (StepSafe) + 3 kuliner terdekat (CuliNear).
- GET  /api/v1/integration/schedules/:id/detail?date=YYYY-MM-DD  (Bearer JWT)
       Detail jadwal BerangkatPas STB diperkaya StepSafe + kuliner terdekat.
- ALL  /api/v1/* (selain /api/v1/integration/*)
       Transparent proxy ke BerangkatPas Core di STB.

--------------------------------------------------------------------------------
3. CARA MENJALANKAN LOKAL
--------------------------------------------------------------------------------
Syarat: Node.js >= 20 (disarankan Node.js 24).

  cd integration-service
  cp .env.example .env      # isi BERANGKATPAS_API_KEY, CULINEAR_API_KEY, STEPSAFE_API_KEY
  npm install
  npm test
  npm start                 # berjalan di http://localhost:4000

Uji cepat:
  curl "http://localhost:4000/api/health?deep=true"
  curl "http://localhost:4000/api/v1/integration/area-context?lat=-6.8915&lng=107.6107&radius=500&mode=walk"

--------------------------------------------------------------------------------
4. PANDUAN DEPLOYMENT
--------------------------------------------------------------------------------
A. Deploy ke Vercel (Serverless Functions):
   1. Import repo GitHub ke Vercel dan atur Root Directory ke: integration-service
   2. Vercel otomatis mendeteksi Express pada src/app.js dan membaca vercel.json.
   3. Tambahkan Environment Variables di dashboard Vercel sesuai .env.example:
      - BERANGKATPAS_BASE_URL=https://tubesenamsks.stei.site
      - BERANGKATPAS_API_KEY=<kunci-mitra-berangkatpas>
      - CULINEAR_BASE_URL=https://thedeadliners.stei.site/api
      - CULINEAR_API_KEY=<kunci-mitra-culinear>
      - STEPSAFE_BASE_URL=https://stepsafe.stei.fun/api
      - STEPSAFE_API_KEY=<kunci-mitra-stepsafe>
      - CORS_ORIGIN=*
      - REQUIRE_USER_AUTH=false
      - ENABLE_PARTNER_MOCK_FALLBACK=true
   4. Deploy dan verifikasi https://berangkatpas-integration.vercel.app/api/health?deep=true

B. Deploy ke VPS (Docker Compose):
   1. Salin folder integration-service/ ke VPS (di luar STB).
   2. Buat file .env dari .env.example dan isi seluruh API key.
   3. Jalankan: docker compose up --build -d
   4. Pasang reverse proxy HTTPS (Nginx/Caddy/Cloudflare Tunnel) ke port 4000
      dengan domain pilihan Anda.

--------------------------------------------------------------------------------
5. CONTOH REQUEST ORKESTRASI 3 LAYANAN
--------------------------------------------------------------------------------
curl -X POST "https://berangkatpas-integration.vercel.app/api/v1/integration/culinary/plan" \
  -H "Content-Type: application/json" \
  -d '{
    "placeId": "aakbke0d27xoyqr",
    "origin": { "lat": -6.8915, "lng": 107.6107, "label": "Kampus ITB Ganesha" },
    "date": "2026-12-10",
    "arrivalTime": "12:00",
    "mode": "walk"
  }'

--------------------------------------------------------------------------------
6. ATRIBUSI DATA
--------------------------------------------------------------------------------
- Data kuliner       : CuliNear (K02 The Deadliners)
- Walkability/trotoar: StepSafe (K01)
- Cuaca & AQI        : Open-Meteo
- Rute & Peta        : OSRM dan (c) OpenStreetMap contributors
