# Panduan Pakai KosSmart AI (Untuk Non-Programmer)

Selamat! Aplikasi **KosSmart AI** (Frontend + Backend + 4 Agen AI + Database lokal) sudah siap digunakan di komputer Anda.

---

## 1. Cara Menyalakan Aplikasi Kapan Saja
1. Buka folder `kossmart-ai`.
2. **Klik ganda (double-click)** file **`Mulai-KosSmart.bat`**.
3. Browser akan otomatis terbuka ke `http://localhost:3000`.
4. Biarkan jendela hitam kecil terbuka selama Anda memakai aplikasi. Kalau sudah selesai, cukup tutup jendela hitam tersebut.

---

## 2. Dua Pintu Masuk di Aplikasi
Di bagian atas layar ada tombol untuk berpindah peran:

1. **Portal Calon Penghuni**
   - Menampilkan kamar kosong secara langsung dari database.
   - Dilengkapi kotak chat **Tenant Inquiry Agent** (Resepsionis AI) yang bisa ditanya soal kamar kosong, harga, aturan hewan peliharaan, parkir, hingga langsung membuat jadwal survei kamar.
2. **Dashboard Pemilik Kos**
   - **Ringkasan & Izin:** KPI otomatis, grafik pendapatan, Log Kerja Tim Agen, dan **Antrean Persetujuan (Pengaman AI)** sebelum Smart Lock dikunci atau tukang darurat dipanggil.
   - **Kamar & Penghuni:** Tambah kamar baru, proses Check-In penghuni baru (otomatis membuat tagihan perdana!), Check-Out, dan kontrol Smart Lock.
   - **Tagihan & Kasir AI:** Jalankan cek jatuh tempo otomatis, lihat pratinjau pesan WhatsApp pengingat, dan tombol **Tandai Lunas (QRIS)** (kalau Smart Lock sebelumnya dikunci, otomatis terbuka lagi!).
   - **Kerusakan & Vision AI:** Form lapor kerusakan yang bisa **upload foto sungguhan**. AI akan menilai tingkat keparahan, memilih tukang yang cocok, dan memberi peringatan kalau kamar yang sama berulang kali mengalami masalah yang sama.
   - **Aturan Kos (RAG):** Tambahkan aturan kos baru di sini — Resepsionis AI di halaman depan langsung bisa menjawab berdasarkan aturan baru tersebut!
   - **Pengaturan AI:** Tempat menempel **Gemini API Key** gratis agar otak chat & baca foto kerusakan menggunakan AI Google sungguhan.

---

## 3. Cara Mengaktifkan Otak Gemini AI (Gratis)
Tanpa API Key, aplikasi tetap berjalan lancar memakai **Mode Lokal Pintar**.
Jika ingin mengaktifkan AI Google Gemini sungguhan (bisa ngobrol lebih fleksibel dan membaca isi foto kerusakan secara nyata):
1. Buka **https://aistudio.google.com** lalu masuk dengan akun Google Anda.
2. Klik **Get API key** → **Create API key** → salin kodenya.
3. Di aplikasi KosSmart AI, buka **Dashboard Pemilik → Pengaturan AI**.
4. Tempel kode tersebut di kolom **Gemini API Key**, klik **Simpan Pengaturan**, lalu klik **Tes Koneksi Gemini**.
