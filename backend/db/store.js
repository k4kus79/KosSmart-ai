const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const IS_VERCEL = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const BUNDLED_DATA_DIR = path.join(__dirname, '..', 'data');
const DATA_DIR = IS_VERCEL ? '/tmp/kossmart-data' : BUNDLED_DATA_DIR;
const UPLOADS_DIR = IS_VERCEL ? '/tmp/kossmart-uploads' : path.join(__dirname, '..', 'uploads');
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');

function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function atomicWriteJson(filePath, data) {
  ensureDirs();
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    console.error(`Gagal membaca ${filePath}:`, err.message);
    return fallback;
  }
}

function createInitialState() {
  const now = new Date();
  const iso = (daysAgo = 0, hoursAgo = 0) =>
    new Date(now.getTime() - daysAgo * 86400000 - hoursAgo * 3600000).toISOString();

  return {
    rooms: [
      {
        id: 'room-101',
        number: '101',
        floor: 1,
        type: 'Executive AC',
        price: 2200000,
        status: 'occupied',
        facilities: ['AC', 'Kamar Mandi Dalam', 'WiFi 100Mbps', 'Kasur Queen', 'Meja Kerja'],
        smartLockStatus: 'active',
        tenant: {
          name: 'Andi Pratama',
          phone: '0812-3456-7890',
          checkInDate: '2026-06-01',
          dueDay: 5,
        },
      },
      {
        id: 'room-102',
        number: '102',
        floor: 1,
        type: 'Executive AC',
        price: 2200000,
        status: 'available',
        facilities: ['AC', 'Kamar Mandi Dalam', 'WiFi 100Mbps', 'Kasur Queen', 'Jendela Taman'],
        smartLockStatus: 'active',
        tenant: null,
      },
      {
        id: 'room-104',
        number: '104',
        floor: 1,
        type: 'Deluxe AC',
        price: 1850000,
        status: 'occupied',
        facilities: ['AC', 'Kamar Mandi Dalam', 'WiFi 100Mbps', 'Lemari Pakaian'],
        smartLockStatus: 'active',
        tenant: {
          name: 'Budi Santoso',
          phone: '0813-2211-4455',
          checkInDate: '2026-04-10',
          dueDay: 10,
        },
      },
      {
        id: 'room-201',
        number: '201',
        floor: 2,
        type: 'Executive AC',
        price: 2300000,
        status: 'occupied',
        facilities: ['AC', 'Kamar Mandi Dalam', 'Water Heater', 'Balkon', 'WiFi 100Mbps'],
        smartLockStatus: 'active',
        tenant: {
          name: 'Dina Kusuma',
          phone: '0856-9876-5432',
          checkInDate: '2026-02-15',
          dueDay: 15,
        },
      },
      {
        id: 'room-202',
        number: '202',
        floor: 2,
        type: 'Studio Premium',
        price: 2800000,
        status: 'available',
        facilities: ['AC', 'Smart TV', 'Kulkas Mini', 'Water Heater', 'Balkon Luas'],
        smartLockStatus: 'active',
        tenant: null,
      },
      {
        id: 'room-305',
        number: '305',
        floor: 3,
        type: 'Executive AC',
        price: 2200000,
        status: 'occupied',
        facilities: ['AC', 'Kamar Mandi Dalam', 'WiFi 100Mbps', 'Kasur Queen'],
        smartLockStatus: 'active',
        tenant: {
          name: 'Citra Lestari',
          phone: '0819-7788-3322',
          checkInDate: '2026-05-01',
          dueDay: 1,
        },
      },
    ],
    invoices: [
      {
        id: 'INV-202612-101',
        roomId: 'room-101',
        roomNumber: '101',
        tenantName: 'Andi Pratama',
        phone: '0812-3456-7890',
        period: 'Desember 2026',
        amount: 2200000,
        dueDate: '2026-12-05',
        status: 'paid',
        paidAt: iso(2, 3),
        paymentMethod: 'QRIS Otomatis',
        reminderCount: 1,
      },
      {
        id: 'INV-202612-104',
        roomId: 'room-104',
        roomNumber: '104',
        tenantName: 'Budi Santoso',
        phone: '0813-2211-4455',
        period: 'Desember 2026',
        amount: 1850000,
        dueDate: '2026-12-10',
        status: 'pending',
        paidAt: null,
        paymentMethod: null,
        reminderCount: 1,
      },
      {
        id: 'INV-202612-201',
        roomId: 'room-201',
        roomNumber: '201',
        tenantName: 'Dina Kusuma',
        phone: '0856-9876-5432',
        period: 'Desember 2026',
        amount: 2300000,
        dueDate: '2026-12-15',
        status: 'paid',
        paidAt: iso(1, 5),
        paymentMethod: 'Virtual Account BCA',
        reminderCount: 0,
      },
      {
        id: 'INV-202612-305',
        roomId: 'room-305',
        roomNumber: '305',
        tenantName: 'Citra Lestari',
        phone: '0819-7788-3322',
        period: 'Desember 2026',
        amount: 2200000,
        dueDate: '2026-12-01',
        status: 'overdue',
        paidAt: null,
        paymentMethod: null,
        reminderCount: 2,
      },
    ],
    vendors: [
      { id: 'v-1', name: 'Pak Slamet', specialty: 'plumbing', label: 'Tukang Ledeng & Pipa', phone: '0811-1122-3344', rating: 4.9 },
      { id: 'v-2', name: 'Teknisi Jaya AC', specialty: 'ac', label: 'Servis & Cuci AC', phone: '0812-5566-7788', rating: 4.8 },
      { id: 'v-3', name: 'Mas Riko Listrik', specialty: 'electrical', label: 'Kelistrikan & Lampu', phone: '0857-9900-1122', rating: 4.7 },
      { id: 'v-4', name: 'Pak Hendra Bangunan', specialty: 'general', label: 'Perbaikan Umum & Pintu', phone: '0813-4433-2211', rating: 4.8 },
    ],
    tickets: [
      {
        id: 'M-101',
        roomId: 'room-201',
        roomNumber: '201',
        tenantName: 'Dina Kusuma',
        description: 'AC kamar tidak dingin dan keluar suara berisik saat malam hari.',
        category: 'ac',
        severityScore: 68,
        urgency: 'medium',
        aiSummary: 'Filter AC kotor dan kemungkinan freon berkurang. Disarankan cuci AC + cek tekanan freon.',
        estimatedCost: 'Rp 150.000 - Rp 250.000',
        assignedVendor: 'Teknisi Jaya AC',
        status: 'resolved',
        photoUrl: null,
        patternAlert: null,
        createdAt: iso(45, 0),
        resolvedAt: iso(44, 0),
      },
      {
        id: 'M-102',
        roomId: 'room-104',
        roomNumber: '104',
        tenantName: 'Budi Santoso',
        description: 'Pipa air di bawah wastafel kamar mandi bocor cukup deras, lantai mulai tergenang.',
        category: 'plumbing',
        severityScore: 94,
        urgency: 'emergency',
        aiSummary: 'Kebocoran pipa aktif berisiko merusak lantai dan merembes ke kamar sebelah. Butuh penanganan segera.',
        estimatedCost: 'Rp 200.000 - Rp 350.000',
        assignedVendor: 'Pak Slamet',
        status: 'in_progress',
        photoUrl: null,
        patternAlert: null,
        createdAt: iso(0, 4),
        resolvedAt: null,
      },
      {
        id: 'M-103',
        roomId: 'room-201',
        roomNumber: '201',
        tenantName: 'Dina Kusuma',
        description: 'AC kamar 201 kembali tidak dingin dan meneteskan air ke dinding.',
        category: 'ac',
        severityScore: 76,
        urgency: 'high',
        aiSummary: 'Saluran pembuangan AC tersumbat. Terdeteksi kerusakan berulang pada unit AC kamar 201 dalam 60 hari terakhir.',
        estimatedCost: 'Rp 175.000 - Rp 400.000',
        assignedVendor: 'Teknisi Jaya AC',
        status: 'assigned',
        photoUrl: null,
        patternAlert: 'Pola Terdeteksi (Memori Jangka Panjang): Kamar 201 sudah 2x mengalami kendala AC. Pertimbangkan servis besar atau penggantian unit.',
        createdAt: iso(0, 2),
        resolvedAt: null,
      },
    ],
    knowledge: [
      {
        id: 'kb-1',
        title: 'Aturan Hewan Peliharaan',
        category: 'House Rules',
        content: 'Demi kenyamanan dan kebersihan bersama seluruh penghuni, hewan peliharaan (kucing, anjing, burung, dan sejenisnya) tidak diperkenankan dibawa atau dipelihara di dalam area kos.',
        updatedAt: iso(10),
      },
      {
        id: 'kb-2',
        title: 'Tarif Listrik, Air & WiFi',
        category: 'Fasilitas & Biaya',
        content: 'Harga sewa sudah termasuk WiFi 100Mbps, air bersih, dan iuran kebersihan/sampah. Listrik menggunakan token prabayar masing-masing kamar (rata-rata pemakaian Rp 150.000 - Rp 250.000/bulan tergantung pemakaian AC).',
        updatedAt: iso(10),
      },
      {
        id: 'kb-3',
        title: 'Jam Bertamu & Keamanan',
        category: 'House Rules',
        content: 'Akses gerbang 24 jam menggunakan Smart Lock pribadi. Tamu lawan jenis hanya diperbolehkan berkunjung di area ruang tamu bersama hingga pukul 22.00 WIB. Dilarang menginapkan tamu tanpa izin pengelola.',
        updatedAt: iso(8),
      },
      {
        id: 'kb-4',
        title: 'Parkir Motor & Mobil',
        category: 'Fasilitas & Biaya',
        content: 'Tersedia parkir motor gratis dengan CCTV 24 jam untuk seluruh penghuni. Untuk parkir mobil tersedia slot terbatas dengan biaya tambahan Rp 200.000/bulan (wajib konfirmasi ketersediaan slot).',
        updatedAt: iso(7),
      },
      {
        id: 'kb-5',
        title: 'Deposit & Sistem Pembayaran',
        category: 'Pembayaran',
        content: 'Pembayaran sewa dilakukan setiap bulan sesuai tanggal check-in melalui QRIS atau Virtual Account otomatis. Uang deposit sebesar Rp 500.000 dibayarkan saat awal masuk dan dikembalikan penuh saat check-out jika tidak ada kerusakan fasilitas.',
        updatedAt: iso(5),
      },
      {
        id: 'kb-6',
        title: 'Jadwal Survei Lokasi',
        category: 'Onboarding',
        content: 'Calon penghuni dapat melakukan survei kamar setiap hari pukul 09.00 - 19.00 WIB. Cukup sebutkan nama, nomor WhatsApp, dan hari/jam yang diinginkan melalui chat ini untuk langsung dijadwalkan.',
        updatedAt: iso(3),
      },
    ],
    surveys: [
      {
        id: 'SRV-001',
        name: 'Raka Mahendra',
        phone: '0812-8899-1122',
        roomNumber: '102',
        scheduledFor: 'Besok, 14:00 WIB',
        notes: 'Tertarik kamar Executive AC lantai 1',
        status: 'scheduled',
        createdAt: iso(0, 6),
      },
    ],
    approvals: [
      {
        id: 'APR-001',
        type: 'smartlock_restrict',
        agent: 'Billing & Collection Agent',
        title: 'Batasi Smart Lock Sementara — Kamar 305 (Citra Lestari)',
        reason: 'Tagihan Desember 2026 (Rp 2.200.000) telah melewati jatuh tempo 6 hari dan sudah dikirim 2x pengingat WhatsApp.',
        targetId: 'room-305',
        status: 'pending',
        createdAt: iso(0, 1),
      },
    ],
    agentLogs: [
      {
        id: 'log-1',
        agent: 'Orchestrator',
        level: 'info',
        message: 'Sistem Multi-Agen aktif. Memantau 6 kamar, 4 tagihan aktif, dan 2 tiket perbaikan berjalan.',
        createdAt: iso(0, 3),
      },
      {
        id: 'log-2',
        agent: 'Maintenance Agent',
        level: 'warning',
        message: 'Tiket #M-103 (Kamar 201): Pola kerusakan AC berulang terdeteksi dari Memori Jangka Panjang. Menugaskan Teknisi Jaya AC.',
        createdAt: iso(0, 2),
      },
      {
        id: 'log-3',
        agent: 'Billing Agent',
        level: 'warning',
        message: 'Kamar 305 (Citra Lestari) berstatus Overdue. Meminta persetujuan Pemilik (Approval Queue) sebelum membatasi Smart Lock.',
        createdAt: iso(0, 1),
      },
    ],
    revenueHistory: [
      { month: 'Jul', revenue: 9.8, occupancy: 78 },
      { month: 'Agu', revenue: 10.4, occupancy: 82 },
      { month: 'Sep', revenue: 11.1, occupancy: 85 },
      { month: 'Okt', revenue: 11.5, occupancy: 88 },
      { month: 'Nov', revenue: 12.1, occupancy: 91 },
    ],
  };
}

function getDefaultSettings() {
  return {
    kosName: 'KosSmart Residence',
    kosAddress: 'Jl. Melati Indah No. 24, Jakarta Selatan',
    ownerPhone: '0811-9900-8877',
    ownerPassword: 'kossmart2026',
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    model: 'gemini-3.5-flash-lite',
  };
}

function loadState() {
  ensureDirs();
  if (!fs.existsSync(STATE_FILE)) {
    const initial = createInitialState();
    atomicWriteJson(STATE_FILE, initial);
    return initial;
  }
  return readJsonSafe(STATE_FILE, createInitialState());
}

function saveState(state) {
  atomicWriteJson(STATE_FILE, state);
}

function resetState() {
  const initial = createInitialState();
  atomicWriteJson(STATE_FILE, initial);
  atomicWriteJson(SESSIONS_FILE, {});
  return initial;
}

function loadSettings() {
  ensureDirs();
  const saved = readJsonSafe(SETTINGS_FILE, null);
  if (!saved) {
    const def = getDefaultSettings();
    atomicWriteJson(SETTINGS_FILE, def);
    return def;
  }
  return { ...getDefaultSettings(), ...saved };
}

function saveSettings(partial) {
  const current = loadSettings();
  const next = { ...current, ...partial };
  atomicWriteJson(SETTINGS_FILE, next);
  return next;
}

function loadSessions() {
  ensureDirs();
  return readJsonSafe(SESSIONS_FILE, {});
}

function saveSessions(sessions) {
  atomicWriteJson(SESSIONS_FILE, sessions);
}

function addAgentLog(state, agent, message, level = 'info') {
  state.agentLogs.unshift({
    id: `log-${crypto.randomUUID().slice(0, 8)}`,
    agent,
    level,
    message,
    createdAt: new Date().toISOString(),
  });
  if (state.agentLogs.length > 50) {
    state.agentLogs = state.agentLogs.slice(0, 50);
  }
}

function saveUploadedPhoto(base64Data, originalName = 'damage.jpg') {
  ensureDirs();
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(base64Data || '');
  if (!match) return null;

  const mimeType = match[1];
  const base64Body = match[2];
  const extMap = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif',
  };
  const ext = extMap[mimeType] || path.extname(originalName) || '.jpg';
  const safeName = `ticket-${Date.now()}-${crypto.randomUUID().slice(0, 6)}${ext}`;
  const fullPath = path.join(UPLOADS_DIR, safeName);
  fs.writeFileSync(fullPath, Buffer.from(base64Body, 'base64'));
  return {
    filename: safeName,
    url: `/uploads/${safeName}`,
    mimeType,
    base64Body,
  };
}

module.exports = {
  UPLOADS_DIR,
  loadState,
  saveState,
  resetState,
  loadSettings,
  saveSettings,
  loadSessions,
  saveSessions,
  addAgentLog,
  saveUploadedPhoto,
};
