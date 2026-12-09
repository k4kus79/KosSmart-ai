# Skrip Presentasi & Demo Live — KosSmart AI (4 Menit)

Gunakan panduan ini saat presentasi di **AI Builder Bootcamp**. Anda tidak perlu menghafal kata per kata—cukup ikuti alur **4 Adegan Demo** di bawah ini supaya audiens langsung melihat kehebatan sistem Multi-Agen secara nyata!

---

## Persiapan 2 Menit Sebelum Tampil
1. Klik ganda `Mulai-KosSmart.bat` lalu buka **`http://localhost:3000`** di browser (perbesar layar penuh / zoom 100%).
2. *(Opsional)* Masuk ke **Dashboard Pemilik → Pengaturan AI** → klik **Kembalikan Data Demo Awal** agar data bersih seperti semula.
3. Klik **Keluar (Logout)** lalu kembali ke tab **Calon Penghuni** supaya presentasi dimulai dari halaman depan yang rapi.
4. *(Opsional)* Siapkan 1 foto contoh di komputer (misal foto AC atau keran air) kalau mau demo upload foto Vision AI.

---

## Alur Presentasi (Total ±4 Menit)

### 0:00 – 0:45 | Pembukaan: Masalah Nyata & Konsep Solusi
> **Yang Anda ucapkan:**
> "Halo semuanya! Saya membangun **KosSmart AI** — asisten operasional otonom untuk pemilik kos.
> Di Indonesia, pemilik kos dengan 10–30 kamar biasanya kewalahan karena 3 hal yang terus berulang:
> 1. **Pertanyaan calon penghuni yang sama terus** jam 11 malam: *'Ada kamar kosong? Boleh bawa kucing? Listrik gimana?'*
> 2. **Menagih sewa secara manual** dan mengecek mutasi transfer satu per satu.
> 3. **Laporan kerusakan terselip di chat WA pribadi**, sehingga perbaikan lambat dan penghuni kecewa.
>
> Alih-alih memakai 1 chatbot biasa, KosSmart AI memakai arsitektur **Multi-Agen pola Supervisor-Worker** (1 Manajer Orchestrator + 3 Agen Pekerja) yang terhubung ke **3 Lapisan Memori**: Memori Sesi, Memori Aturan/Pengalaman (RAG), dan Database Status Kamar."

---

### 0:45 – 1:30 | Adegan 1: Portal Calon Penghuni (Inquiry Agent)
* **Posisi Layar:** Tab **Calon Penghuni** (`http://localhost:3000`).
* **Yang Anda klik:**
  1. Tunjuk daftar **Kamar Kosong Saat Ini** di sebelah kiri (Kamar 102 & 202).
  2. Di kotak chat sebelah kanan, klik tombol cepat **"Kamar kosong?"** → tunjukkan AI menjawab persis sesuai database kamar live (tidak halusinasi).
  3. Klik tombol cepat **"Boleh bawa hewan?"** → tunjukkan badge **"Rujukan: Aturan Hewan Peliharaan"** dari Memori Jangka Panjang.
  4. Klik **"Jadwalkan Survei"** → notifikasi hijau muncul bahwa jadwal survei langsung tercatat.
* **Yang Anda ucapkan:**
  > "Di pintu masuk pertama untuk calon penghuni, **Tenant Inquiry Agent** bekerja 24/7. Ia tidak mengarang jawaban—ia mengecek kamar kosong langsung dari database, merujuk buku aturan kos, dan bisa langsung menjadwalkan survei."

---

### 1:30 – 2:30 | Adegan 2: Simulasi HP WhatsApp Penghuni (Billing & Maintenance AI)
* **Posisi Layar:** Klik tab **WA Penghuni** di bagian atas.
* **Yang Anda klik:**
  1. Pastikan akun terpilih adalah **Citra Lestari • Kamar 305 (Telat Bayar)**.
  2. Klik skenario 1-klik: **"Skenario Billing: Cek & Bayar Tagihan QRIS"** → Billing Agent membalas rincian tagihan + tombol **Bayar QRIS**.
  3. Klik tombol hijau **"Bayar QRIS Rp 2.200.000"** di dalam layar HP → otomatis muncul **Resi Digital LUNAS**!
  4. Sekarang ganti persona penghuni di sebelah kiri ke **Dina Kusuma • Kamar 201**.
  5. *(Opsional)* Klik ikon **Kamera** di layar HP WA untuk melampirkan foto, lalu klik **"Skenario Memori AI: AC Rusak Berulang"**.
  6. Tunjuk balasan WA: muncul Nomor Tiket, Skor Keparahan, Nama Tukang (**Teknisi Jaya AC**), DAN **Peringatan Memori Sistem** bahwa AC Kamar 201 sudah berulang kali bermasalah!
* **Yang Anda ucapkan:**
  > "Di dunia nyata, penghuni kos tidak mau repot install aplikasi baru—mereka maunya pakai **WhatsApp**. Lihat: begitu Citra bayar lewat QRIS di chat WA, statusnya langsung lunas tanpa pemilik cek mutasi bank. Dan saat Dina lapor AC Kamar 201 rusak lagi, **Maintenance Agent** langsung menganalisis tingkat keparahan, menugaskan teknisi AC, dan **mengingat dari riwayat lama** bahwa AC kamar ini sudah 3 kali rusak sehingga menyarankan servis besar."

---

### 2:30 – 3:40 | Adegan 3: Dashboard Pemilik Kos (Orchestrator & Pengaman AI)
* **Posisi Layar:** Klik tab **Dashboard Pemilik** di bagian atas.
* **Yang Anda klik:**
  1. Tunjukkan bahwa dashboard **terkunci Login** agar aman dari orang luar → klik **"Masuk Cepat 1-Klik"**.
  2. Di tab **Ringkasan & Izin**, tunjukkan:
     * Angka **Pendapatan Terkumpul** sudah langsung naik karena pembayaran Citra barusan!
     * **Log Kerja Tim Agen AI** di sebelah kanan mencatat semua koordinasi agen secara live.
     * **Antrean Persetujuan Pemilik (Human-in-the-Loop):** Jelaskan bahwa untuk aksi sensitif (kunci Smart Lock atau panggil tukang darurat), AI selalu meminta izin pemilik dulu.
  3. Buka tab **Aturan Kos (RAG)** sekilas: jelaskan pemilik bisa menambah aturan baru kapan saja dan AI langsung mempelajarinya tanpa coding.
  4. Klik tombol **Cetak PDF** atau **Excel** di kanan atas untuk menunjukkan laporan bulanan pemilik yang langsung jadi dalam 1 klik!
* **Yang Anda ucapkan:**
  > "Terakhir, ini adalah pusat kendali **Pemilik Kos**. Semua yang terjadi di halaman calon penghuni dan WhatsApp tadi langsung tersinkronisasi ke sini secara real-time. Kami juga menerapkan prinsip **Human-in-the-Loop**—AI tidak boleh mengunci pintu kamar atau memanggil tukang darurat sembarangan tanpa klik 'Setuju' dari pemilik. Dan di akhir bulan, pemilik tinggal klik 1 tombol untuk mengunduh laporan keuangan Excel atau PDF."

---

### 3:40 – 4:00 | Penutup
> **Yang Anda ucapkan:**
> "Dengan KosSmart AI, pemilik kos bisa menghemat puluhan jam kerja administratif setiap bulan, mempercepat penanganan kerusakan, dan meningkatkan kepuasan penghuni. Terima kasih, saya terbuka untuk pertanyaan!"

---

## Contekan Jawaban Jika Ditanya Juri / Mentor

1. **"Bagaimana mencegah AI mengarang/halusinasi soal kamar kosong atau harga?"**
   > *"Kami memisahkan data faktual dan teks. Ketersediaan kamar dan harga tidak ditaruh di prompt statis, melainkan ditarik langsung secara real-time dari Database State sebelum AI menjawab. Sedangkan aturan kos diambil dari Knowledge Base (RAG)."*

2. **"Kenapa harus Multi-Agen (4 agen), kenapa tidak pakai 1 AI saja?"**
   > *"Karena tugas operasional kos punya risiko dan alat yang berbeda. Urusan uang & jatuh tempo butuh ketepatan logika database (Billing Agent), urusan kerusakan butuh analisis foto & klasifikasi darurat (Maintenance Agent), dan keputusan sensitif harus lewat Supervisor (Orchestrator) agar ada pagar pengaman."*

3. **"Apakah aman membiarkan AI mengunci Smart Lock pintu penghuni?"**
   > *"Justru itu yang kami antisipasi dengan mekanisme **Human-in-the-Loop Approval Queue**. Billing Agent hanya mendeteksi keterlambatan dan mengajukan usulan ke Orchestrator—eksekusi pembatasan akses baru jalan setelah pemilik kos klik 'Setuju'."*

4. **"Apa langkah selanjutnya supaya bisa benar-benar dipakai di dunia nyata?"**
   > *"Arsitekturnya sudah siap dihubungkan ke 3 layanan eksternal: WhatsApp Business API (seperti Fonnte/Meta Cloud API), Payment Gateway Indonesia (Xendit/Midtrans untuk QRIS & VA otomatis), serta database cloud (Supabase) untuk deployment publik."*
