const crypto = require('crypto');
const {
  loadState,
  saveState,
  loadSettings,
  loadSessions,
  saveSessions,
  addAgentLog,
} = require('../db/store');
const { callGemini } = require('./gemini');

function formatRupiah(num) {
  return 'Rp ' + Number(num || 0).toLocaleString('id-ID');
}

// Simple semantic/keyword retrieval over Long-Term Knowledge Base (RAG)
function searchKnowledgeBase(knowledgeList, query, topK = 3) {
  const stopWords = new Set(['yang', 'dan', 'di', 'ke', 'dari', 'apa', 'ada', 'untuk', 'bisa', 'saya', 'mau', 'tanya', 'kos', 'kamar', 'ini', 'itu', 'tidak', 'ya', 'kak', 'min', 'halo']);
  const tokens = (query || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !stopWords.has(w));

  if (tokens.length === 0) return [];

  const scored = knowledgeList.map((doc) => {
    const haystack = `${doc.title} ${doc.category} ${doc.content}`.toLowerCase();
    let score = 0;
    for (const token of tokens) {
      if (doc.title.toLowerCase().includes(token)) score += 3;
      if (doc.category.toLowerCase().includes(token)) score += 2;
      if (haystack.includes(token)) score += 1;
    }
    // Synonym boosts for common Indonesian boarding house questions
    const synonyms = [
      [['kucing', 'anjing', 'hewan', 'pet', 'pelihara'], ['hewan']],
      [['listrik', 'token', 'wifi', 'air', 'internet', 'tagihan'], ['listrik', 'wifi', 'air']],
      [['tamu', 'pacar', 'nginap', 'menginap', 'jam', 'malam', 'gerbang'], ['bertamu', 'jam']],
      [['parkir', 'motor', 'mobil', 'cctv'], ['parkir']],
      [['deposit', 'jaminan', 'bayar', 'qris', 'transfer', 'dp'], ['deposit', 'pembayaran']],
      [['survei', 'survey', 'lihat', 'kunjung', 'datang', 'jadwal'], ['survei']],
    ];
    for (const [triggers, targets] of synonyms) {
      if (triggers.some((t) => query.toLowerCase().includes(t))) {
        if (targets.some((tg) => haystack.includes(tg))) score += 4;
      }
    }
    return { doc, score };
  });

  return scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .map((item) => item.doc);
}

function buildLocalReply({ message, availableRooms, matchedDocs, settings, session }) {
  const q = message.toLowerCase();

  // Check if user wants to schedule a survey and provided phone number
  const phoneMatch = message.match(/(08\d{7,12}|\+628\d{7,12})/);
  if (phoneMatch && (q.includes('survei') || q.includes('survey') || q.includes('lihat') || q.includes('daftar') || session.awaitingSurvey)) {
    return {
      intent: 'survey_booking',
      phoneDetected: phoneMatch[0],
      text: `Siap! Jadwal survei lokasi di **${settings.kosName}** sudah saya catat dengan nomor WhatsApp **${phoneMatch[0]}**.\n\nPengelola kami akan menghubungi Anda untuk konfirmasi jam kedatangan. Ada hal lain yang ingin ditanyakan tentang fasilitas kamar?`,
    };
  }

  // Availability / price question
  if (q.includes('kosong') || q.includes('tersedia') || q.includes('harga') || q.includes('tipe') || q.includes('sewa') || q.includes('ac')) {
    if (availableRooms.length === 0) {
      return {
        intent: 'room_availability',
        text: `Saat ini seluruh kamar di **${settings.kosName}** sedang terisi penuh. Jika Anda berkenan, kirimkan nama dan nomor WhatsApp Anda agar saya masukkan ke daftar tunggu prioritas!`,
      };
    }
    const listText = availableRooms
      .map(
        (r) =>
          `• **Kamar ${r.number}** (Lantai ${r.floor} - ${r.type}): **${formatRupiah(r.price)}/bulan**\n  Fasilitas: ${r.facilities.join(', ')}`
      )
      .join('\n');

    let extra = '';
    if (matchedDocs.length > 0) {
      extra = `\n\n📌 **Info Tambahan (${matchedDocs[0].title}):**\n${matchedDocs[0].content}`;
    }

    return {
      intent: 'room_availability',
      text: `Halo! Berdasarkan **data kamar real-time** saat ini, tersedia **${availableRooms.length} kamar kosong** di ${settings.kosName}:\n\n${listText}${extra}\n\nApakah Anda ingin menjadwalkan **survei kamar**? Cukup tulis *"Saya mau survei"* beserta nomor WhatsApp Anda.`,
    };
  }

  // Survey intent without phone yet
  if (q.includes('survei') || q.includes('survey') || q.includes('kunjung') || q.includes('lihat kamar')) {
    session.awaitingSurvey = true;
    return {
      intent: 'survey_inquiry',
      text: `Boleh banget! Survei kamar di **${settings.kosName}** (${settings.kosAddress}) bisa dilakukan setiap hari pukul **09.00 - 19.00 WIB**.\n\nUntuk langsung saya buatkan jadwalnya, balas chat ini dengan **Nama + Nomor WhatsApp + Kamar yang diminati** (contoh: *"Budi, 081234567890, mau survei Kamar 102 besok sore"*).`,
    };
  }

  // Knowledge base hit
  if (matchedDocs.length > 0) {
    const answerBlocks = matchedDocs
      .map((d) => `📌 **${d.title}** (${d.category}):\n${d.content}`)
      .join('\n\n');
    return {
      intent: 'rag_knowledge',
      text: `Berdasarkan **Aturan & Panduan ${settings.kosName}**:\n\n${answerBlocks}\n\nAda lagi yang ingin Anda tanyakan? Saya juga bisa mengecekkan kamar yang kosong saat ini.`,
    };
  }

  // Greeting / general
  return {
    intent: 'general',
    text: `Halo! Saya **Tenant Inquiry Agent** untuk **${settings.kosName}** (${settings.kosAddress}).\n\nSaya bisa membantu Anda dengan:\n• Cek **kamar kosong & harga** terbaru (saat ini ada **${availableRooms.length} kamar tersedia**)\n• Info **aturan kos** (hewan peliharaan, jam bertamu, listrik, parkir, deposit)\n• Membuat **jadwal survei kamar** langsung\n\nSilakan ketik pertanyaan Anda ya!`,
  };
}

async function handleInquiryChat(sessionId, userMessage) {
  const state = loadState();
  const settings = loadSettings();
  const sessions = loadSessions();

  const sid = sessionId || 'default-session';
  if (!sessions[sid]) {
    sessions[sid] = {
      id: sid,
      createdAt: new Date().toISOString(),
      awaitingSurvey: false,
      messages: [],
    };
  }
  const session = sessions[sid];

  // Store user message in Short-Term Session Memory
  session.messages.push({
    role: 'user',
    text: userMessage,
    timestamp: new Date().toISOString(),
  });
  if (session.messages.length > 20) {
    session.messages = session.messages.slice(-20);
  }

  // Live Relational State Query: Available Rooms
  const availableRooms = state.rooms.filter((r) => r.status === 'available');
  // Long-Term Knowledge Base Search (RAG)
  const matchedDocs = searchKnowledgeBase(state.knowledge, userMessage, 3);

  const roomsContext = availableRooms.length
    ? availableRooms
        .map(
          (r) =>
            `- Kamar ${r.number} (Lantai ${r.floor}, Tipe ${r.type}, Harga ${formatRupiah(r.price)}/bulan, Fasilitas: ${r.facilities.join(', ')})`
        )
        .join('\n')
    : 'Saat ini semua kamar terisi penuh.';

  const kbContext = state.knowledge
    .map((k) => `[${k.category} - ${k.title}]: ${k.content}`)
    .join('\n');

  const systemPrompt = `Anda adalah "Tenant Inquiry Agent" yang ramah, sopan, jelas, dan membantu untuk ${settings.kosName} (${settings.kosAddress}).
Gunakan bahasa Indonesia natural dan hangat. Jangan mengarang fasilitas atau kamar di luar data berikut.

DATA KAMAR KOSONG REAL-TIME (Relational State DB):
${roomsContext}

ATURAN KOS & FAQ (Long-Term Knowledge Base):
${kbContext}

INSTRUKSI KHUSUS:
1. Jawab pertanyaan calon penghuni berdasarkan data di atas secara akurat dan ringkas (gunakan bullet point bila membantu).
2. Jika calon penghuni memberikan nomor HP/WhatsApp untuk menjadwalkan survei, konfirmasi jadwalnya dengan antusias.
3. Jika mereka bertanya tentang kamar kosong, sebutkan nomor kamar, tipe, harga, dan fasilitasnya dari data real-time.
4. Jangan pernah membocorkan data pribadi penghuni lain.`;

  const geminiContents = session.messages.slice(-8).map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.text }],
  }));

  let replyText = '';
  let mode = 'local-smart';
  let intent = 'rag_knowledge';
  let bookingCreated = null;

  // Try real Gemini API first if user configured API key
  const geminiRes = await callGemini({
    systemPrompt,
    contents: geminiContents,
  });

  if (geminiRes.ok) {
    replyText = geminiRes.text;
    mode = `gemini (${geminiRes.model})`;
  } else {
    const local = buildLocalReply({
      message: userMessage,
      availableRooms,
      matchedDocs,
      settings,
      session,
    });
    replyText = local.text;
    intent = local.intent;
    mode = geminiRes.reason === 'NO_API_KEY' ? 'local-smart' : `local-fallback (${geminiRes.reason})`;
  }

  // Detect if user submitted a phone number to book a survey
  const phoneMatch = userMessage.match(/(08\d{7,12}|\+628\d{7,12})/);
  const lower = userMessage.toLowerCase();
  if (phoneMatch && (lower.includes('survei') || lower.includes('survey') || lower.includes('lihat') || session.awaitingSurvey)) {
    const roomMatch = userMessage.match(/kamar\s*(\d{3})/i);
    const chosenRoom = roomMatch
      ? roomMatch[1]
      : availableRooms[0]?.number || '102';
    const survey = {
      id: `SRV-${crypto.randomUUID().slice(0, 4).toUpperCase()}`,
      name: userMessage.split(',')[0].replace(/saya|mau|survei|survey/gi, '').trim().slice(0, 32) || 'Calon Penghuni',
      phone: phoneMatch[0],
      roomNumber: chosenRoom,
      scheduledFor: 'Menunggu konfirmasi jam',
      notes: userMessage.slice(0, 120),
      status: 'scheduled',
      createdAt: new Date().toISOString(),
    };
    state.surveys.unshift(survey);
    bookingCreated = survey;
    session.awaitingSurvey = false;
    addAgentLog(
      state,
      'Inquiry Agent',
      `Jadwal survei baru #${survey.id} dibuat otomatis untuk Kamar ${chosenRoom} (WA: ${survey.phone}).`,
      'success'
    );
  } else {
    addAgentLog(
      state,
      'Inquiry Agent',
      `Menjawab pertanyaan calon penyewa via ${mode === 'local-smart' ? 'Mode Lokal + RAG' : 'Gemini AI + RAG'} (${matchedDocs.length} dokumen aturan dirujuk, ${availableRooms.length} kamar tersedia).`,
      'info'
    );
  }

  session.messages.push({
    role: 'assistant',
    text: replyText,
    sources: matchedDocs.map((d) => d.title),
    mode,
    timestamp: new Date().toISOString(),
  });

  saveSessions(sessions);
  saveState(state);

  return {
    reply: replyText,
    sources: matchedDocs.map((d) => ({ id: d.id, title: d.title, category: d.category })),
    availableCount: availableRooms.length,
    mode,
    intent,
    bookingCreated,
    historyLength: session.messages.length,
  };
}

function getSessionMessages(sessionId) {
  const sessions = loadSessions();
  const sid = sessionId || 'default-session';
  return sessions[sid]?.messages || [];
}

function clearSession(sessionId) {
  const sessions = loadSessions();
  delete sessions[sessionId || 'default-session'];
  saveSessions(sessions);
}

module.exports = {
  handleInquiryChat,
  getSessionMessages,
  clearSession,
};
