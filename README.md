# KosSmart AI — Autonomous Co-Living & Boarding House Assistant

Aplikasi manajemen kos berbasis **Multi-Agen AI (Pola Supervisor-Worker)** dengan **3 Lapisan Memori** (*Short-Term Session*, *Long-Term Knowledge Base / RAG*, dan *Relational State DB*).

## Fitur Utama
1. **Portal Calon Penghuni (`/`)**
   - Menampilkan daftar kamar kosong & fasilitas secara *real-time* dari database.
   - **Tenant Inquiry Agent:** Chat 24/7 yang merujuk aturan kos (RAG) & database kamar, serta dapat langsung mencatat jadwal survei.
2. **Simulasi WhatsApp Penghuni (`WA Penghuni`)**
   - Simulasi chat WhatsApp penghuni untuk cek & bayar tagihan QRIS instan serta melampirkan foto kerusakan ke **Maintenance Agent (Vision AI)**.
3. **Dashboard Pemilik Kos (`Dashboard Pemilik`)**
   - Dilindungi layar login (*default demo:* `kossmart2026`).
   - **Property Manager Orchestrator:** KPI *real-time*, grafik tren pendapatan, log aktivitas tim agen, dan **Antrean Persetujuan (*Human-in-the-Loop*)** sebelum pembatasan Smart Lock atau pemanggilan tukang darurat.
   - **Manajemen Kamar & Penghuni:** Check-In (otomatis membuat tagihan perdana), Check-Out, dan kontrol Smart Lock.
   - **Kasir AI (Billing):** Cek jatuh tempo otomatis, pratinjau pengingat WA, dan verifikasi pembayaran QRIS.
   - **Maintenance & Vision AI:** Analisis foto kerusakan, deteksi pola kerusakan berulang, dan penugasan teknisi otomatis.
   - **Aturan Kos (RAG) & Pengaturan AI:** Tambah aturan kos baru tanpa coding serta integrasi **Google Gemini API (`gemini-3.5-flash-lite`)**.
   - **Ekspor Laporan:** Unduh laporan bulanan dalam format **Excel (`.csv`)** dan **PDF**.

## Cara Menjalankan di Komputer Lokal
1. Pastikan **Node.js** (v18+) sudah terpasang.
2. Jalankan server:
   - **Windows:** Klik ganda `Mulai-KosSmart.bat`, atau
   - **Terminal:** `node backend/server.js`
3. Buka browser ke **`http://localhost:3000`**.
4. *(Opsional)* Masukkan Gemini API Key Anda di menu **Dashboard Pemilik → Pengaturan AI** (disimpan lokal di `backend/data/settings.json` yang sudah dikecualikan dari Git).

> **Catatan Dokumentasi:** Lihat [PANDUAN-PEMAKAI.md](PANDUAN-PEMAKAI.md) untuk panduan pengguna dan [SKRIP-DEMO-BOOTCAMP.md](SKRIP-DEMO-BOOTCAMP.md) untuk alur presentasi demo 4 menit.
