const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const {
  UPLOADS_DIR,
  loadState,
  saveState,
  resetState,
  loadSettings,
  saveSettings,
  addAgentLog,
} = require('./db/store');
const { testGeminiConnection } = require('./agents/gemini');
const { getDashboardSnapshot, runOrchestratorSync, decideApproval } = require('./agents/orchestrator');
const { handleInquiryChat, getSessionMessages, clearSession } = require('./agents/inquiryAgent');
const {
  runScheduledBillingCheck,
  markInvoicePaid,
  sendManualReminder,
  requestSmartLockRestriction,
} = require('./agents/billingAgent');
const { createMaintenanceTicket, updateTicketStatus } = require('./agents/maintenanceAgent');
const { handleWhatsAppTenantMessage, handleWhatsAppQrisPay } = require('./agents/waTenantAgent');

const PORT = Number(process.env.PORT || 3000);
const FRONTEND_DIR = path.join(__dirname, '..', 'frontend');
const activeOwnerTokens = new Set();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 15 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Ukuran data terlalu besar (maksimal 15MB).'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Format JSON tidak valid.'));
      }
    });
    req.on('error', reject);
  });
}

function serveStaticFile(res, baseDir, relPath) {
  const safePath = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
  const fullPath = path.join(baseDir, safePath);
  if (!fullPath.startsWith(baseDir) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    return false;
  }
  const ext = path.extname(fullPath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': 'no-store',
  });
  fs.createReadStream(fullPath).pipe(res);
  return true;
}

function maskKey(key) {
  const k = (key || '').trim();
  if (!k) return '';
  if (k.length <= 8) return '••••••••';
  return `${k.slice(0, 4)}••••••••${k.slice(-4)}`;
}

async function handleApi(req, res, urlObj) {
  const method = req.method;
  const pathname = urlObj.pathname;

  try {
    // 0. Owner Authentication (Login / Logout / Check)
    if (method === 'POST' && pathname === '/api/auth/login') {
      const body = await readJsonBody(req);
      const settings = loadSettings();
      const expected = settings.ownerPassword || 'kossmart2026';
      if (String(body.password || '') !== expected) {
        return sendJson(res, 401, { error: 'Kata sandi salah. Coba lagi (default demo: kossmart2026).' });
      }
      const token = `own-${crypto.randomUUID()}`;
      activeOwnerTokens.add(token);
      return sendJson(res, 200, { ok: true, token });
    }

    if (method === 'POST' && pathname === '/api/auth/logout') {
      const token = (req.headers['x-owner-token'] || '').trim();
      if (token) activeOwnerTokens.delete(token);
      return sendJson(res, 200, { ok: true });
    }

    if (method === 'GET' && pathname === '/api/auth/check') {
      const token = (req.headers['x-owner-token'] || '').trim();
      return sendJson(res, 200, { authenticated: activeOwnerTokens.has(token) });
    }

    // 0b. WhatsApp Tenant Simulator Endpoints
    if (method === 'GET' && pathname === '/api/wa-tenant/tenants') {
      const state = loadState();
      const tenants = state.rooms
        .filter((r) => r.status === 'occupied' && r.tenant)
        .map((r) => {
          const inv = state.invoices.find((i) => i.roomId === r.id);
          return {
            roomId: r.id,
            roomNumber: r.number,
            tenantName: r.tenant.name,
            phone: r.tenant.phone,
            smartLockStatus: r.smartLockStatus,
            invoiceStatus: inv?.status || 'none',
            invoiceAmount: inv?.amount || r.price,
          };
        });
      return sendJson(res, 200, { tenants });
    }

    if (method === 'POST' && pathname === '/api/wa-tenant/message') {
      const body = await readJsonBody(req);
      const result = await handleWhatsAppTenantMessage({
        roomId: body.roomId,
        message: body.message,
        photoBase64: body.photoBase64 || null,
        photoName: body.photoName || null,
      });
      return sendJson(res, 200, result);
    }

    if (method === 'POST' && pathname === '/api/wa-tenant/pay-qris') {
      const body = await readJsonBody(req);
      if (!body.invoiceId) return sendJson(res, 400, { error: 'ID tagihan wajib diisi.' });
      const result = handleWhatsAppQrisPay(body.invoiceId);
      return sendJson(res, 200, result);
    }

    // 0c. Monthly Report Export (Excel CSV & Print PDF)
    if (method === 'GET' && pathname === '/api/reports/export-csv') {
      const state = loadState();
      const settings = loadSettings();
      const snap = getDashboardSnapshot();
      const csvCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;

      const lines = [
        [csvCell(`LAPORAN BULANAN ${settings.kosName.toUpperCase()}`), csvCell(`Tanggal Unduh: ${new Date().toLocaleDateString('id-ID')}`)].join(','),
        '',
        'RINGKASAN EKSEKUTIF',
        `Tingkat Hunian,${snap.kpis.occupancyRate}% (${snap.kpis.occupiedRooms} dari ${snap.kpis.totalRooms} kamar)`,
        `Pendapatan Terkumpul,Rp ${snap.kpis.collectedRevenue.toLocaleString('id-ID')}`,
        `Total Tagihan Bulan Ini,Rp ${snap.kpis.totalBilled.toLocaleString('id-ID')}`,
        `Tiket Perbaikan Aktif,${snap.kpis.activeTicketsCount}`,
        '',
        'RINCIAN TAGIHAN & PEMBAYARAN',
        'No Tagihan,Kamar,Penghuni,Periode,Nominal (Rp),Jatuh Tempo,Status,Metode Bayar',
        ...state.invoices.map((i) =>
          [i.id, `Kamar ${i.roomNumber}`, i.tenantName, i.period, i.amount, i.dueDate, i.status.toUpperCase(), i.paymentMethod || '-']
            .map(csvCell)
            .join(',')
        ),
        '',
        'RINCIAN TIKET PERBAIKAN (MAINTENANCE)',
        'ID Tiket,Kamar,Kategori,Keparahan (%),Urgensi,Teknisi,Estimasi Biaya,Status,Ringkasan AI',
        ...state.tickets.map((t) =>
          [t.id, `Kamar ${t.roomNumber}`, t.category, t.severityScore, t.urgency.toUpperCase(), t.assignedVendor, t.estimatedCost || '-', t.status.toUpperCase(), t.aiSummary]
            .map(csvCell)
            .join(',')
        ),
      ];

      const bom = '\uFEFF';
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="Laporan-KosSmart-AI.csv"',
      });
      res.end(bom + lines.join('\r\n'));
      return;
    }

    if (method === 'GET' && pathname === '/api/reports/print') {
      const state = loadState();
      const settings = loadSettings();
      const snap = getDashboardSnapshot();
      const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const rp = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');

      const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>Laporan Bulanan - ${esc(settings.kosName)}</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 32px; line-height: 1.5; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0284c7; padding-bottom: 16px; margin-bottom: 24px; }
    h1 { margin: 0; font-size: 22px; color: #0369a1; }
    .meta { font-size: 12px; color: #64748b; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 10px; padding: 12px; background: #f8fafc; }
    .kpi label { font-size: 11px; color: #64748b; display: block; }
    .kpi strong { font-size: 18px; color: #0f172a; }
    h2 { font-size: 15px; margin: 22px 0 8px; color: #0f172a; border-left: 4px solid #0284c7; padding-left: 10px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 16px; }
    th, td { border: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; }
    th { background: #f1f5f9; font-weight: 700; }
    .badge { padding: 2px 8px; border-radius: 99px; font-size: 10px; font-weight: 700; text-transform: uppercase; }
    .paid { background: #dcfce7; color: #166534; }
    .overdue, .emergency { background: #fee2e2; color: #991b1b; }
    .pending, .high, .medium { background: #fef3c7; color: #92400e; }
    .print-bar { margin-bottom: 20px; display: flex; gap: 10px; }
    .btn { padding: 8px 16px; border: none; border-radius: 8px; cursor: pointer; font-weight: 600; font-size: 13px; }
    .btn-primary { background: #0284c7; color: white; }
    .btn-secondary { background: #e2e8f0; color: #0f172a; }
    @media print { .print-bar { display: none; } body { margin: 12px; } }
  </style>
</head>
<body>
  <div class="print-bar">
    <button class="btn btn-primary" onclick="window.print()">Cetak / Simpan sebagai PDF</button>
    <button class="btn btn-secondary" onclick="window.close()">Tutup</button>
  </div>
  <div class="header">
    <div>
      <h1>Laporan Operasional — ${esc(settings.kosName)}</h1>
      <div class="meta">${esc(settings.kosAddress)} • Disusun otomatis oleh KosSmart AI Orchestrator</div>
    </div>
    <div class="meta" style="text-align:right">
      Tanggal Cetak: ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}<br>
      Pemilik: ${esc(settings.ownerPhone)}
    </div>
  </div>
  <div class="kpis">
    <div class="kpi"><label>Tingkat Hunian</label><strong>${snap.kpis.occupancyRate}%</strong><div class="meta">${snap.kpis.occupiedRooms}/${snap.kpis.totalRooms} kamar</div></div>
    <div class="kpi"><label>Pendapatan Terkumpul</label><strong>${rp(snap.kpis.collectedRevenue)}</strong><div class="meta">${snap.kpis.collectionRate}% dari total</div></div>
    <div class="kpi"><label>Tagihan Telat Bayar</label><strong>${snap.kpis.overdueCount} Kamar</strong><div class="meta">Dipantau Billing Agent</div></div>
    <div class="kpi"><label>Tiket Perbaikan Aktif</label><strong>${snap.kpis.activeTicketsCount} Tiket</strong><div class="meta">${snap.kpis.emergencyTickets} darurat</div></div>
  </div>
  <h2>1. Rekapitulasi Tagihan & Pembayaran</h2>
  <table>
    <thead><tr><th>No. Tagihan</th><th>Kamar</th><th>Penghuni</th><th>Nominal</th><th>Jatuh Tempo</th><th>Status</th><th>Metode</th></tr></thead>
    <tbody>
      ${state.invoices.map((i) => `<tr><td>${esc(i.id)}</td><td>Kamar ${esc(i.roomNumber)}</td><td>${esc(i.tenantName)}</td><td>${rp(i.amount)}</td><td>${esc(i.dueDate)}</td><td><span class="badge ${esc(i.status)}">${esc(i.status)}</span></td><td>${esc(i.paymentMethod || '-')}</td></tr>`).join('')}
    </tbody>
  </table>
  <h2>2. Rekapitulasi Pemeliharaan & Analisis Vision AI</h2>
  <table>
    <thead><tr><th>Tiket</th><th>Kamar</th><th>Urgensi</th><th>Teknisi</th><th>Estimasi Biaya</th><th>Status</th><th>Ringkasan AI</th></tr></thead>
    <tbody>
      ${state.tickets.map((t) => `<tr><td>#${esc(t.id)}</td><td>Kamar ${esc(t.roomNumber)}</td><td><span class="badge ${esc(t.urgency)}">${esc(t.urgency)} (${t.severityScore}%)</span></td><td>${esc(t.assignedVendor)}</td><td>${esc(t.estimatedCost || '-')}</td><td>${esc(t.status)}</td><td>${esc(t.aiSummary)}</td></tr>`).join('')}
    </tbody>
  </table>
</body>
</html>`;

      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }

    // 1. Dashboard & Orchestrator
    if (method === 'GET' && pathname === '/api/dashboard') {
      return sendJson(res, 200, getDashboardSnapshot());
    }

    if (method === 'POST' && pathname === '/api/orchestrator/sync') {
      return sendJson(res, 200, runOrchestratorSync());
    }

    let match = pathname.match(/^\/api\/orchestrator\/approvals\/([^/]+)\/decide$/);
    if (method === 'POST' && match) {
      const body = await readJsonBody(req);
      const result = decideApproval(decodeURIComponent(match[1]), body.decision);
      if (!result) return sendJson(res, 404, { error: 'Permintaan persetujuan tidak ditemukan.' });
      return sendJson(res, 200, result);
    }

    // 2. Public info & Inquiry Agent Chat
    if (method === 'GET' && pathname === '/api/public/rooms') {
      const state = loadState();
      const settings = loadSettings();
      return sendJson(res, 200, {
        kosName: settings.kosName,
        kosAddress: settings.kosAddress,
        rooms: state.rooms.map((r) => ({
          id: r.id,
          number: r.number,
          floor: r.floor,
          type: r.type,
          price: r.price,
          status: r.status,
          facilities: r.facilities,
        })),
        knowledgeCount: state.knowledge.length,
      });
    }

    match = pathname.match(/^\/api\/chat\/session\/([^/]+)$/);
    if (method === 'GET' && match) {
      const messages = getSessionMessages(decodeURIComponent(match[1]));
      return sendJson(res, 200, { messages });
    }
    if (method === 'DELETE' && match) {
      clearSession(decodeURIComponent(match[1]));
      return sendJson(res, 200, { ok: true });
    }

    if (method === 'POST' && pathname === '/api/chat') {
      const body = await readJsonBody(req);
      if (!body.message || !String(body.message).trim()) {
        return sendJson(res, 400, { error: 'Pesan tidak boleh kosong.' });
      }
      const result = await handleInquiryChat(body.sessionId, String(body.message).trim());
      return sendJson(res, 200, result);
    }

    if (method === 'GET' && pathname === '/api/surveys') {
      const state = loadState();
      return sendJson(res, 200, { surveys: state.surveys });
    }

    if (method === 'POST' && pathname === '/api/surveys') {
      const body = await readJsonBody(req);
      if (!body.name || !body.phone) {
        return sendJson(res, 400, { error: 'Nama dan nomor WhatsApp wajib diisi.' });
      }
      const state = loadState();
      const survey = {
        id: `SRV-${crypto.randomUUID().slice(0, 4).toUpperCase()}`,
        name: String(body.name).trim(),
        phone: String(body.phone).trim(),
        roomNumber: String(body.roomNumber || 'Bebas').trim(),
        scheduledFor: String(body.scheduledFor || 'Segera dikonfirmasi').trim(),
        notes: String(body.notes || '').trim(),
        status: 'scheduled',
        createdAt: new Date().toISOString(),
      };
      state.surveys.unshift(survey);
      addAgentLog(
        state,
        'Inquiry Agent',
        `Jadwal survei #${survey.id} dicatat untuk ${survey.name} (Kamar ${survey.roomNumber}, ${survey.scheduledFor}).`,
        'success'
      );
      saveState(state);
      return sendJson(res, 201, { survey });
    }

    // 3. Rooms & Tenants (State DB)
    if (method === 'GET' && pathname === '/api/rooms') {
      const state = loadState();
      const enriched = state.rooms.map((room) => ({
        ...room,
        activeTickets: state.tickets.filter((t) => t.roomId === room.id && t.status !== 'resolved').length,
      }));
      return sendJson(res, 200, { rooms: enriched });
    }

    if (method === 'POST' && pathname === '/api/rooms') {
      const body = await readJsonBody(req);
      const number = String(body.number || '').trim();
      if (!number) return sendJson(res, 400, { error: 'Nomor kamar wajib diisi.' });
      const state = loadState();
      if (state.rooms.some((r) => r.number === number)) {
        return sendJson(res, 400, { error: `Kamar ${number} sudah terdaftar.` });
      }
      const facilities = Array.isArray(body.facilities)
        ? body.facilities
        : String(body.facilities || 'AC, Kamar Mandi Dalam, WiFi')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);

      const newRoom = {
        id: `room-${number.toLowerCase().replace(/[^a-z0-9]/g, '')}-${crypto.randomUUID().slice(0, 4)}`,
        number,
        floor: Number(body.floor) || 1,
        type: String(body.type || 'Executive AC').trim(),
        price: Number(body.price) || 2000000,
        status: 'available',
        facilities,
        smartLockStatus: 'active',
        tenant: null,
      };
      state.rooms.push(newRoom);
      addAgentLog(state, 'Orchestrator', `Kamar baru ${newRoom.number} (${newRoom.type}) ditambahkan ke database.`, 'info');
      saveState(state);
      return sendJson(res, 201, { room: newRoom });
    }

    match = pathname.match(/^\/api\/rooms\/([^/]+)\/checkin$/);
    if (method === 'POST' && match) {
      const body = await readJsonBody(req);
      if (!body.tenantName || !body.phone) {
        return sendJson(res, 400, { error: 'Nama penghuni dan nomor WhatsApp wajib diisi.' });
      }
      const state = loadState();
      const room = state.rooms.find((r) => r.id === decodeURIComponent(match[1]));
      if (!room) return sendJson(res, 404, { error: 'Kamar tidak ditemukan.' });

      const today = new Date().toISOString().slice(0, 10);
      const dueDay = Number(body.dueDay) || new Date().getDate();
      room.status = 'occupied';
      room.smartLockStatus = 'active';
      room.tenant = {
        name: String(body.tenantName).trim(),
        phone: String(body.phone).trim(),
        checkInDate: today,
        dueDay,
      };

      const invId = `INV-${new Date().toISOString().slice(0, 7).replace('-', '')}-${room.number}`;
      const existingInv = state.invoices.find((i) => i.id === invId);
      if (!existingInv) {
        state.invoices.unshift({
          id: invId,
          roomId: room.id,
          roomNumber: room.number,
          tenantName: room.tenant.name,
          phone: room.tenant.phone,
          period: 'Desember 2026',
          amount: room.price,
          dueDate: `2026-12-${String(Math.min(28, Math.max(1, dueDay))).padStart(2, '0')}`,
          status: 'pending',
          paidAt: null,
          paymentMethod: null,
          reminderCount: 0,
        });
      }

      addAgentLog(
        state,
        'Orchestrator',
        `Check-in baru: ${room.tenant.name} menempati Kamar ${room.number}. Tagihan perdana otomatis dibuat oleh Billing Agent.`,
        'success'
      );
      saveState(state);
      return sendJson(res, 200, { room });
    }

    match = pathname.match(/^\/api\/rooms\/([^/]+)\/checkout$/);
    if (method === 'POST' && match) {
      const state = loadState();
      const room = state.rooms.find((r) => r.id === decodeURIComponent(match[1]));
      if (!room) return sendJson(res, 404, { error: 'Kamar tidak ditemukan.' });

      const prevName = room.tenant?.name || 'Penghuni';
      room.status = 'available';
      room.smartLockStatus = 'active';
      room.tenant = null;
      addAgentLog(
        state,
        'Orchestrator',
        `Check-out selesai: ${prevName} keluar dari Kamar ${room.number}. Status kamar kini TERSEDIA di Inquiry Agent.`,
        'info'
      );
      saveState(state);
      return sendJson(res, 200, { room });
    }

    match = pathname.match(/^\/api\/rooms\/([^/]+)\/smartlock$/);
    if (method === 'POST' && match) {
      const body = await readJsonBody(req);
      const state = loadState();
      const room = state.rooms.find((r) => r.id === decodeURIComponent(match[1]));
      if (!room) return sendJson(res, 404, { error: 'Kamar tidak ditemukan.' });

      room.smartLockStatus = body.lockStatus === 'restricted' ? 'restricted' : 'active';
      addAgentLog(
        state,
        'Orchestrator',
        `Smart Lock Kamar ${room.number} diubah manual menjadi: ${room.smartLockStatus === 'restricted' ? 'DIBATASI' : 'AKTIF NORMAL'}.`,
        room.smartLockStatus === 'restricted' ? 'warning' : 'success'
      );
      saveState(state);
      return sendJson(res, 200, { room });
    }

    // 4. Billing & Collection Agent
    if (method === 'GET' && pathname === '/api/invoices') {
      const state = loadState();
      const invoices = state.invoices.map((inv) => {
        const room = state.rooms.find((r) => r.id === inv.roomId);
        return {
          ...inv,
          smartLockStatus: room?.smartLockStatus || 'active',
        };
      });
      return sendJson(res, 200, { invoices });
    }

    if (method === 'POST' && pathname === '/api/billing/run-check') {
      const result = runScheduledBillingCheck();
      return sendJson(res, 200, result);
    }

    match = pathname.match(/^\/api\/invoices\/([^/]+)\/pay$/);
    if (method === 'POST' && match) {
      const body = await readJsonBody(req);
      const result = markInvoicePaid(decodeURIComponent(match[1]), body.paymentMethod);
      if (!result) return sendJson(res, 404, { error: 'Tagihan tidak ditemukan.' });
      return sendJson(res, 200, result);
    }

    match = pathname.match(/^\/api\/invoices\/([^/]+)\/remind$/);
    if (method === 'POST' && match) {
      const result = sendManualReminder(decodeURIComponent(match[1]));
      if (!result) return sendJson(res, 404, { error: 'Tagihan tidak ditemukan.' });
      return sendJson(res, 200, result);
    }

    match = pathname.match(/^\/api\/invoices\/([^/]+)\/request-lock$/);
    if (method === 'POST' && match) {
      const result = requestSmartLockRestriction(decodeURIComponent(match[1]));
      if (!result) return sendJson(res, 404, { error: 'Tagihan tidak ditemukan.' });
      return sendJson(res, 200, result);
    }

    // 5. Maintenance Tickets & Vision AI
    if (method === 'GET' && pathname === '/api/tickets') {
      const state = loadState();
      return sendJson(res, 200, {
        tickets: state.tickets,
        vendors: state.vendors,
      });
    }

    if (method === 'POST' && pathname === '/api/tickets') {
      const body = await readJsonBody(req);
      if (!body.roomId || !body.description || !String(body.description).trim()) {
        return sendJson(res, 400, { error: 'Pilih kamar dan isi deskripsi kerusakan terlebih dahulu.' });
      }
      const ticket = await createMaintenanceTicket({
        roomId: body.roomId,
        description: String(body.description),
        photoBase64: body.photoBase64 || null,
        photoName: body.photoName || 'kerusakan.jpg',
      });
      return sendJson(res, 201, { ticket });
    }

    match = pathname.match(/^\/api\/tickets\/([^/]+)\/status$/);
    if ((method === 'PATCH' || method === 'POST') && match) {
      const body = await readJsonBody(req);
      const ticket = updateTicketStatus(decodeURIComponent(match[1]), body.status);
      if (!ticket) return sendJson(res, 404, { error: 'Tiket tidak ditemukan.' });
      return sendJson(res, 200, { ticket });
    }

    // 6. Long-Term Knowledge Base (House Rules & FAQ)
    if (method === 'GET' && pathname === '/api/knowledge') {
      const state = loadState();
      return sendJson(res, 200, { knowledge: state.knowledge });
    }

    if (method === 'POST' && pathname === '/api/knowledge') {
      const body = await readJsonBody(req);
      if (!body.title || !body.content) {
        return sendJson(res, 400, { error: 'Judul dan isi aturan wajib diisi.' });
      }
      const state = loadState();
      const doc = {
        id: `kb-${crypto.randomUUID().slice(0, 6)}`,
        title: String(body.title).trim(),
        category: String(body.category || 'House Rules').trim(),
        content: String(body.content).trim(),
        updatedAt: new Date().toISOString(),
      };
      state.knowledge.unshift(doc);
      addAgentLog(
        state,
        'Orchestrator',
        `Pengetahuan baru "${doc.title}" ditambahkan ke Memori Jangka Panjang. Langsung aktif dipakai Inquiry Agent!`,
        'success'
      );
      saveState(state);
      return sendJson(res, 201, { doc });
    }

    match = pathname.match(/^\/api\/knowledge\/([^/]+)$/);
    if (method === 'DELETE' && match) {
      const state = loadState();
      const id = decodeURIComponent(match[1]);
      const before = state.knowledge.length;
      state.knowledge = state.knowledge.filter((k) => k.id !== id);
      if (state.knowledge.length === before) {
        return sendJson(res, 404, { error: 'Dokumen tidak ditemukan.' });
      }
      saveState(state);
      return sendJson(res, 200, { ok: true });
    }

    // 7. Settings & AI Key Management
    if (method === 'GET' && pathname === '/api/settings') {
      const settings = loadSettings();
      return sendJson(res, 200, {
        kosName: settings.kosName,
        kosAddress: settings.kosAddress,
        ownerPhone: settings.ownerPhone,
        model: settings.model,
        hasGeminiKey: Boolean((settings.geminiApiKey || '').trim()),
        maskedKey: maskKey(settings.geminiApiKey),
      });
    }

    if (method === 'POST' && pathname === '/api/settings') {
      const body = await readJsonBody(req);
      const patch = {};
      if (typeof body.kosName === 'string' && body.kosName.trim()) patch.kosName = body.kosName.trim();
      if (typeof body.kosAddress === 'string' && body.kosAddress.trim()) patch.kosAddress = body.kosAddress.trim();
      if (typeof body.ownerPhone === 'string' && body.ownerPhone.trim()) patch.ownerPhone = body.ownerPhone.trim();
      if (typeof body.ownerPassword === 'string' && body.ownerPassword.trim()) patch.ownerPassword = body.ownerPassword.trim();
      if (typeof body.model === 'string' && body.model.trim()) patch.model = body.model.trim();
      if (typeof body.geminiApiKey === 'string') {
        if (body.clearKey) {
          patch.geminiApiKey = '';
        } else if (body.geminiApiKey.trim() !== '') {
          patch.geminiApiKey = body.geminiApiKey.trim();
        }
      }
      const updated = saveSettings(patch);
      return sendJson(res, 200, {
        kosName: updated.kosName,
        kosAddress: updated.kosAddress,
        ownerPhone: updated.ownerPhone,
        model: updated.model,
        hasGeminiKey: Boolean((updated.geminiApiKey || '').trim()),
        maskedKey: maskKey(updated.geminiApiKey),
      });
    }

    if (method === 'POST' && pathname === '/api/settings/test-ai') {
      const result = await testGeminiConnection();
      if (result.ok) {
        return sendJson(res, 200, {
          ok: true,
          message: `Berhasil terhubung ke Gemini (${result.model})! Balasan AI: "${result.text}"`,
        });
      }
      const friendlyReason =
        result.reason === 'NO_API_KEY'
          ? 'Gemini API Key belum diisi. Silakan tempel API Key Anda terlebih dahulu lalu simpan.'
          : `Gagal terhubung ke Gemini: ${result.error || result.reason}`;
      return sendJson(res, 400, { ok: false, message: friendlyReason });
    }

    if (method === 'POST' && pathname === '/api/settings/reset-demo') {
      resetState();
      return sendJson(res, 200, { ok: true, message: 'Data demo berhasil direset ke kondisi awal.' });
    }

    return sendJson(res, 404, { error: 'Endpoint API tidak ditemukan.' });
  } catch (err) {
    console.error('API Error:', err);
    return sendJson(res, 500, { error: err.message || 'Terjadi kesalahan di server.' });
  }
}

async function handleRequest(req, res) {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;

  if (pathname.startsWith('/api/')) {
    return handleApi(req, res, urlObj);
  }

  if (pathname.startsWith('/uploads/')) {
    const fileRel = pathname.replace(/^\/uploads\//, '');
    if (serveStaticFile(res, UPLOADS_DIR, fileRel)) return;
    res.writeHead(404);
    res.end('File tidak ditemukan');
    return;
  }

  // Serve Frontend static files
  const targetRel = pathname === '/' ? 'index.html' : pathname.replace(/^\//, '');
  if (serveStaticFile(res, FRONTEND_DIR, targetRel)) return;

  // Fallback to index.html for SPA
  if (serveStaticFile(res, FRONTEND_DIR, 'index.html')) return;

  res.writeHead(404);
  res.end('Halaman tidak ditemukan');
}

if (require.main === module) {
  const server = http.createServer(handleRequest);
  server.listen(PORT, '127.0.0.1', () => {
    loadState();
    loadSettings();
    console.log(`\n==================================================`);
    console.log(`  KosSmart AI Server berjalan!`);
    console.log(`  Buka di browser: http://localhost:${PORT}`);
    console.log(`==================================================\n`);
  });
}

module.exports = { handleRequest };
