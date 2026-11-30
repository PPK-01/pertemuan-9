<p align="center">
  <img src="assets/branding/rawuh-animated-logo.svg" alt="Rawuh - Sistem Presensi Praktikum" width="100%">
</p>

<p align="center">
  <a href="https://docs.expo.dev/"><img src="https://img.shields.io/badge/Expo-SDK_57-000020?style=flat-square&logo=expo&logoColor=white" alt="Expo SDK 57" /></a>
  <a href="https://reactnative.dev/"><img src="https://img.shields.io/badge/React_Native-0.86-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React Native 0.86" /></a>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-Strict_Typed-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript Strict" /></a>
  <a href="https://zustand-demo.pmnd.rs/"><img src="https://img.shields.io/badge/State-Zustand_5-443e38?style=flat-square" alt="Zustand 5" /></a>
</p>

---

## Tentang Rawuh

**Rawuh** adalah aplikasi mobile untuk mencatat kehadiran sesi praktikum, dibangun dengan React Native dan Expo SDK 57. Ada tiga peran: **Aslab** (asisten laboratorium) yang mengelola lab, keanggotaan, dan dashboard; **Asprak** (asisten praktikum, nilai peran `asisten` di kode) yang mengelola sesi dan izin di lab tempat ia terdaftar; dan **praktikan** yang melakukan presensi dengan kode sesi 4 digit di dalam radius lab, lalu membayar denda bila terlambat. Data tersinkron realtime lewat Firebase (Authentication dan Cloud Firestore, paket Spark); denda dan pembayaran lewat backend Vercel Functions dan Midtrans Sandbox. Tampilan mengikuti sistem desain "Kartu Mahasiswa" di [DESIGN.md](./DESIGN.md).

Demo dan kriteria penerimaan berjalan di **Android**. Dukungan iOS lewat LiveContainer bersifat **eksperimental**.

---

## Fitur per Sprint

### Sprint 1: Fondasi
- Dua peran dengan alur presensi dasar dan data contoh di memori.
- Sesi praktikum (Dijadwalkan, Dibuka, Ditutup), kode 4 digit, jadwal dan riwayat presensi, rekap kehadiran.

### Sprint 2: Data dan Izin
- Akun Firebase (masuk, daftar, keluar) dan data Firestore realtime dengan *security rules* deny-by-default.
- Pengajuan izin praktikan dengan pemeriksaan berbantuan **model sentimen EDOM lokal** (berjalan di perangkat), keputusan akhir di tangan asisten.
- Kelola kelas praktikum, rekap dengan kelompok izin, penanganan offline dan timeout.

### Sprint 3: Lokasi, Peta, dan Notifikasi
- **Presensi berbasis lokasi:** halaman presensi khusus; presensi hanya berhasil saat sesi Dibuka dan perangkat berada di dalam radius lab, dengan bukti lokasi tersimpan.
- **Kelola lab** (asisten): nama, koordinat ("Pakai lokasi saya" atau ketuk peta), radius; sesi memilih lab.
- **Peta lab** dengan MapLibre dan OpenFreeMap: marker lab, posisi sendiri, panel aktivitas lab realtime (di web diganti daftar lab).
- **Push notification** lewat Expo Push Service: sesi dibuka, jadwal baru, jadwal berubah, keputusan izin, dan perubahan lokasi praktikum.
- Penanganan izin dan kondisi perangkat: izin lokasi ditolak, GPS mati, lokasi palsu, akurasi buruk, offline.
- **Eksperimental (pasca-batas):** iOS lewat LiveContainer dengan notifikasi relay Bark.

### Sprint 4: Aslab, Keanggotaan Lab, Denda, dan Pembayaran
- **Peran Aslab:** akun dibuat lewat seed (tanpa pendaftaran mandiri) dan terikat mata kuliah. Aslab mengelola lab (nama, gedung, lokasi, radius, toleransi keterlambatan `graceMinutes`), menggantikan peran asisten pada pengelolaan lab.
- **Keanggotaan lab:** lab menjadi rombongan praktikum per mata kuliah. Praktikan dan Asprak terdaftar lewat email; praktikan mengikuti sesi di lab tempat ia terdaftar (menggantikan `kelas`). Anggota dapat ditambah satu per satu, dipindah antar lab, atau dimasukkan sekaligus dari **CSV** (lab, praktikan, Asprak) dengan template yang dapat diunduh dan layar review sebelum disimpan.
- **Dashboard Aslab:** jumlah lab dan praktikan, status kegiatan tiap lab, jadwal berlangsung dan akan datang, riwayat kegiatan, dan riwayat keuangan denda dengan filter hari, minggu, dan bulan.
- **Denda keterlambatan:** saat Asprak menutup sesi, backend menandai presensi yang melewati `startAt + graceMinutes` dan membuat satu tagihan Rp5.000 per keterlambatan (idempoten). Izin yang disetujui tidak didenda.
- **Pembayaran Midtrans Sandbox:** praktikan membayar tagihan lewat halaman Snap; status ditentukan dari webhook yang diverifikasi signature, bukan dari browser. Tagihan `pending` dapat dilanjutkan selama order berlaku (60 menit).
- **Notifikasi dan riwayat:** push tagihan baru, pembayaran berhasil, dan pembayaran gagal dari server; riwayat tagihan dan pembayaran tersimpan di Firestore.
- **Finalisasi antarmuka** untuk ketiga peran mengikuti [DESIGN.md](./DESIGN.md).

Rincian teknis (model data, API, status, kepemilikan file) ada di [docs/KONTRAK-SPRINT4.md](./docs/KONTRAK-SPRINT4.md); backend di [server/README.md](./server/README.md).

Daftar kebutuhan, status akhir, dan utang teknis ada di [docs/SRS.md](./docs/SRS.md) (v4.1).

---

## Memulai

Aplikasi memakai modul native, jadi **tidak dapat dijalankan di Expo Go**; gunakan *development build* Android.

```bash
npm ci
cp .env.example .env     # isi EXPO_PUBLIC_FIREBASE_* dan EXPO_PUBLIC_API_BASE_URL (nilai dari PM / pemegang akun Firebase)
npx expo start
```

Langkah lengkap (prasyarat, development build vs preview, masalah jaringan, notifikasi uji, rules, seed data) ada di **[docs/README.md](./docs/README.md)**.

Perintah pemeriksaan kualitas:

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # expo lint
```

---

## Struktur Direktori

```text
rawuh/
├── assets/                   # Aset visual dan logo (branding/)
├── scripts/                  # Seed data Firebase, uji rules (rules-test/), setup EAS secrets, build iOS (eksperimental)
├── server/                   # Backend Vercel Functions: denda, pembayaran Midtrans, webhook (lihat server/README.md)
├── src/
│   ├── app/                  # Expo Router: (auth)/, aslab/, asisten/ (Asprak), praktikan/ dan _layout.tsx
│   ├── components/           # Komponen UI berbasis props (ui/, izin/, location/, session/)
│   ├── config/               # Konfigurasi runtime dan environment
│   ├── constants/            # Konstanta lokasi (radius, akurasi, timeout)
│   ├── data/                 # Data dummy untuk mode tanpa Firebase
│   ├── features/             # Modul per fitur: asisten, aslab, bulk, auth, lab, praktikan, presensi
│   ├── services/             # Lapisan data: Firestore, lokasi, notifikasi, push, AI lokal
│   ├── store/                # State global Zustand dan sinkronisasi realtime
│   ├── theme/                # Token desain (warna, tipografi, spasi)
│   ├── types/                # Tipe domain
│   └── utils/                # Utilitas umum
├── docs/                     # SRS, panduan setup, ADR, arsip SRS versi lama
├── firestore.rules           # Aturan keamanan Cloud Firestore
├── firestore.indexes.json    # Definisi index Firestore
├── eas.json                  # Profil build EAS (development, preview, sideload, production)
├── DESIGN.md                 # Sistem desain dan pola antarmuka
├── GLOSSARY.md               # Istilah proyek
└── IOS_LIVECONTAINER_GUIDE.md # Panduan iOS eksperimental (LiveContainer dan Bark)
```

---

## Dokumen Penting

| Dokumen | Isi |
| :--- | :--- |
| [docs/SRS.md](./docs/SRS.md) | Kebutuhan perangkat lunak Sprint 4 (v4.1): lingkup, model data, kebutuhan, rules, status akhir, utang teknis |
| [docs/KONTRAK-SPRINT4.md](./docs/KONTRAK-SPRINT4.md) | Kontrak teknis Sprint 4: model data, API, status pembayaran, notifikasi, kepemilikan file |
| [server/README.md](./server/README.md) | Backend denda dan pembayaran (Vercel Functions, Midtrans Sandbox): endpoint, environment, uji lokal |
| [docs/README.md](./docs/README.md) | Panduan setup proyek dan pengujian rules |
| [DESIGN.md](./DESIGN.md) | Sistem desain, komponen, dan pola lokasi, peta, izin perangkat |
| [IOS_LIVECONTAINER_GUIDE.md](./IOS_LIVECONTAINER_GUIDE.md) | Pemasangan iOS lewat LiveContainer dan notifikasi Bark (eksperimental) |
| [docs/arsip/](./docs/arsip/) | SRS Sprint 1, 2, dan 3 |
