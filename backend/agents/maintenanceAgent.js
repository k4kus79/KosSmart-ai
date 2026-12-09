const crypto = require('crypto');
const {
  loadState,
  saveState,
  addAgentLog,
  saveUploadedPhoto,
} = require('../db/store');
const { callGemini } = require('./gemini');

function localAnalyzeDamage(description, hasPhoto) {
  const text = (description || '').toLowerCase();

  let category = 'general';
  let severityScore = 50;
  let urgency = 'medium';
  let aiSummary = 'Kerusakan umum fasilitas kamar. Perlu pengecekan langsung oleh staf perawatan.';
  let estimatedCost = 'Rp 100.000 - Rp 250.000';

  const isAc = /\bac\b|dingin|freon|pendingin/.test(text);
  const isElectrical = /listrik|lampu|stop\s*kontak|konslet|korslet|saklar|\bmcb\b/.test(text);
  const isPlumbing = /pipa|bocor|keran|kran|wastafel|toilet|kloset|mampet|saluran\s*air|air\s*(mati|kecil|kotor|mengalir)/.test(text);

  if (isAc) {
    category = 'ac';
    severityScore = /mati|bau|netes|tetes|bocor/.test(text) ? 76 : 62;
    urgency = severityScore >= 75 ? 'high' : 'medium';
    aiSummary = 'Indikasi filter AC kotor, saluran drainase tersumbat, atau tekanan freon berkurang.';
    estimatedCost = 'Rp 150.000 - Rp 350.000';
  } else if (isElectrical) {
    category = 'electrical';
    const isDanger = /konslet|korslet|asap|api|gosong|percikan/.test(text);
    severityScore = isDanger ? 96 : 65;
    urgency = isDanger ? 'emergency' : 'medium';
    aiSummary = isDanger
      ? 'BAHAYA KELISTRIKAN terdeteksi! Segera matikan MCB kamar dan kirim teknisi listrik darurat.'
      : 'Gangguan instalasi lampu atau stop kontak kamar. Perlu pengecekan teknisi listrik.';
    estimatedCost = isDanger ? 'Rp 200.000 - Rp 500.000' : 'Rp 75.000 - Rp 175.000';
  } else if (isPlumbing) {
    category = 'plumbing';
    const isEmergency = /deras|banjir|jebol|genang|parah/.test(text);
    severityScore = isEmergency ? 92 : 72;
    urgency = isEmergency ? 'emergency' : 'high';
    aiSummary = isEmergency
      ? 'Kebocoran saluran air aktif berpotensi merusak properti. Penanganan darurat segera diperlukan.'
      : 'Gangguan saluran air / keran kamar mandi terdeteksi. Perlu perbaikan seal atau pipa.';
    estimatedCost = isEmergency ? 'Rp 250.000 - Rp 450.000' : 'Rp 100.000 - Rp 250.000';
  } else if (/pintu|kunci|jendela|smart\s*lock|kasur|lemari/.test(text)) {
    category = 'general';
    severityScore = /kunci|smart\s*lock/.test(text) ? 82 : 55;
    urgency = severityScore >= 80 ? 'high' : 'medium';
    aiSummary = 'Kendala akses pintu/perabotan kamar. Perlu penyesuaian mekanis atau penggantian komponen.';
    estimatedCost = 'Rp 100.000 - Rp 300.000';
  }

  if (hasPhoto) {
    aiSummary = `[Analisis Foto Lokal] ${aiSummary}`;
    severityScore = Math.min(98, severityScore + 3);
  }

  return {
    category,
    severityScore,
    urgency,
    aiSummary,
    estimatedCost,
    mode: 'local-smart',
  };
}

async function analyzeWithVisionAI(description, uploadedPhoto) {
  const parts = [
    {
      text: `Anda adalah Maintenance Agent (Vision AI) untuk manajemen kos di Indonesia.
Analisis laporan kerusakan berikut (beserta fotonya jika ada):
Deskripsi penghuni: "${description}"

Kembalikan HANYA JSON valid dengan format persis ini:
{
  "category": "plumbing" | "ac" | "electrical" | "general",
  "severityScore": angka 1 sampai 100,
  "urgency": "low" | "medium" | "high" | "emergency",
  "aiSummary": "ringkasan teknis singkat 1-2 kalimat dalam bahasa Indonesia yang mudah dipahami pemilik kos",
  "estimatedCost": "perkiraan rentang biaya dalam Rupiah misal Rp 150.000 - Rp 300.000"
}`,
    },
  ];

  if (uploadedPhoto) {
    parts.push({
      inlineData: {
        mimeType: uploadedPhoto.mimeType,
        data: uploadedPhoto.base64Body,
      },
    });
  }

  const res = await callGemini({
    contents: [{ role: 'user', parts }],
    responseMimeType: 'application/json',
  });

  if (!res.ok) {
    return localAnalyzeDamage(description, Boolean(uploadedPhoto));
  }

  try {
    const cleaned = res.text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(cleaned);
    const validCategories = ['plumbing', 'ac', 'electrical', 'general'];
    const validUrgency = ['low', 'medium', 'high', 'emergency'];

    return {
      category: validCategories.includes(parsed.category) ? parsed.category : 'general',
      severityScore: Math.max(1, Math.min(100, Number(parsed.severityScore) || 60)),
      urgency: validUrgency.includes(parsed.urgency) ? parsed.urgency : 'medium',
      aiSummary: String(parsed.aiSummary || 'Analisis Vision AI selesai.'),
      estimatedCost: String(parsed.estimatedCost || 'Rp 150.000 - Rp 300.000'),
      mode: `gemini-vision (${res.model})`,
    };
  } catch {
    return localAnalyzeDamage(description, Boolean(uploadedPhoto));
  }
}

async function createMaintenanceTicket({ roomId, description, photoBase64, photoName }) {
  const state = loadState();
  const room = state.rooms.find((r) => r.id === roomId || r.number === roomId);
  if (!room) {
    throw new Error('Kamar tidak ditemukan.');
  }

  const uploadedPhoto = photoBase64 ? saveUploadedPhoto(photoBase64, photoName) : null;
  const analysis = await analyzeWithVisionAI(description, uploadedPhoto);

  // Pick matching vendor
  const vendor =
    state.vendors.find((v) => v.specialty === analysis.category) || state.vendors[state.vendors.length - 1];

  // Long-Term Memory Check: detect repeated issues of the same category in the same room!
  const priorSameCategory = state.tickets.filter(
    (t) => t.roomId === room.id && t.category === analysis.category
  );
  let patternAlert = null;
  if (priorSameCategory.length >= 1) {
    const count = priorSameCategory.length + 1;
    patternAlert = `Pola Terdeteksi (Memori Jangka Panjang): Kamar ${room.number} sudah ${count}x melaporkan kerusakan kategori "${analysis.category.toUpperCase()}". Disarankan inspeksi menyeluruh / ganti komponen.`;
  }

  const ticketNumber = 101 + state.tickets.length;
  const ticket = {
    id: `M-${ticketNumber}`,
    roomId: room.id,
    roomNumber: room.number,
    tenantName: room.tenant?.name || 'Pengelola Kos',
    description: description.trim(),
    category: analysis.category,
    severityScore: analysis.severityScore,
    urgency: analysis.urgency,
    aiSummary: analysis.aiSummary,
    estimatedCost: analysis.estimatedCost,
    assignedVendor: vendor.name,
    status: analysis.urgency === 'emergency' ? 'open' : 'assigned',
    photoUrl: uploadedPhoto ? uploadedPhoto.url : null,
    analysisMode: analysis.mode,
    patternAlert,
    createdAt: new Date().toISOString(),
    resolvedAt: null,
  };

  state.tickets.unshift(ticket);

  addAgentLog(
    state,
    'Maintenance Agent',
    `Tiket #${ticket.id} (Kamar ${room.number}) dianalisis via ${analysis.mode}: skor keparahan ${ticket.severityScore}% (${ticket.urgency.toUpperCase()}). Rekomendasi tukang: ${vendor.name}.`,
    ticket.urgency === 'emergency' ? 'error' : 'warning'
  );

  // If emergency, coordinate with Property Manager Orchestrator for urgent dispatch approval!
  if (ticket.urgency === 'emergency') {
    state.approvals.unshift({
      id: `APR-${crypto.randomUUID().slice(0, 4).toUpperCase()}`,
      type: 'emergency_dispatch',
      agent: 'Maintenance Agent',
      title: `Panggil Tukang Darurat (${vendor.name}) — Kamar ${room.number}`,
      reason: `Tiket #${ticket.id} berstatus DARURAT (${ticket.severityScore}%): ${ticket.aiSummary} Estimasi biaya: ${ticket.estimatedCost}.`,
      targetId: ticket.id,
      status: 'pending',
      createdAt: new Date().toISOString(),
    });
    addAgentLog(
      state,
      'Orchestrator',
      `Menerima eskalasi DARURAT untuk Tiket #${ticket.id} (Kamar ${room.number}). Masuk ke Antrean Persetujuan Pemilik.`,
      'error'
    );
  }

  saveState(state);
  return ticket;
}

function updateTicketStatus(ticketId, status) {
  const valid = ['open', 'assigned', 'in_progress', 'resolved'];
  if (!valid.includes(status)) throw new Error('Status tiket tidak valid.');

  const state = loadState();
  const ticket = state.tickets.find((t) => t.id === ticketId);
  if (!ticket) return null;

  ticket.status = status;
  if (status === 'resolved') {
    ticket.resolvedAt = new Date().toISOString();
  }

  addAgentLog(
    state,
    'Maintenance Agent',
    `Status Tiket #${ticket.id} (Kamar ${ticket.roomNumber}) diperbarui menjadi ${status.toUpperCase()}.`,
    status === 'resolved' ? 'success' : 'info'
  );

  saveState(state);
  return ticket;
}

module.exports = {
  createMaintenanceTicket,
  updateTicketStatus,
};
