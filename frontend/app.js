// =============================================================
// KosSmart AI — Frontend Application Controller
// Seluruh data diambil & disimpan real-time ke Backend REST API
// =============================================================

const SESSION_KEY = 'kossmart_chat_session_id';
const OWNER_TOKEN_KEY = 'kossmart_owner_token';
let currentView = 'public';
let currentDashTab = 'overview';
let pendingDashTabAfterLogin = null;
let ownerAuthenticated = false;
let revenueChart = null;
let selectedPhotoBase64 = null;
let selectedPhotoName = null;
let cachedRooms = [];

// WhatsApp Simulator State
let waTenants = [];
let waSelectedRoomId = null;
let waPhotoBase64 = null;
let waPhotoName = null;
const waChatHistories = {};

function getSessionId() {
  let sid = localStorage.getItem(SESSION_KEY);
  if (!sid) {
    sid = 'sess-' + Math.random().toString(36).slice(2, 10);
    localStorage.setItem(SESSION_KEY, sid);
  }
  return sid;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderRichText(str) {
  const safe = escapeHtml(str);
  return safe
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/\n/g, '<br>');
}

function formatRupiah(num) {
  return 'Rp ' + Number(num || 0).toLocaleString('id-ID');
}

function formatTimeAgo(isoStr) {
  if (!isoStr) return '-';
  const diffMin = Math.max(0, Math.floor((Date.now() - new Date(isoStr).getTime()) / 60000));
  if (diffMin < 1) return 'Baru saja';
  if (diffMin < 60) return `${diffMin} menit lalu`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} jam lalu`;
  return `${Math.floor(diffHours / 24)} hari lalu`;
}

async function api(url, options = {}) {
  const token = localStorage.getItem(OWNER_TOKEN_KEY) || '';
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { 'X-Owner-Token': token } : {}),
      ...(options.headers || {}),
    },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || data.message || `Gagal memanggil server (HTTP ${res.status})`);
  }
  return data;
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  const dot =
    type === 'success'
      ? 'bg-emerald-500'
      : type === 'warning'
      ? 'bg-amber-500'
      : type === 'error'
      ? 'bg-rose-500'
      : 'bg-sky-500';

  toast.className =
    'pointer-events-auto px-4 py-3 rounded-xl bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-xl text-xs font-medium flex items-center gap-3 transition-all duration-200 transform translate-y-2 opacity-0';
  toast.innerHTML = `<span class="w-2.5 h-2.5 rounded-full shrink-0 ${dot}"></span><span>${escapeHtml(message)}</span>`;
  container.appendChild(toast);

  requestAnimationFrame(() => toast.classList.remove('translate-y-2', 'opacity-0'));
  setTimeout(() => {
    toast.classList.add('opacity-0');
    setTimeout(() => toast.remove(), 220);
  }, 3800);
}

// =============================================================
// Theme & Navigation
// =============================================================
document.getElementById('theme-toggle').addEventListener('click', () => {
  const isDark = document.documentElement.classList.toggle('dark');
  localStorage.setItem('kossmart_theme', isDark ? 'dark' : 'light');
});

function initTheme() {
  if (localStorage.getItem('kossmart_theme') === 'dark') {
    document.documentElement.classList.add('dark');
  }
}

function updateLockIcon() {
  const icon = document.getElementById('nav-owner-lock-icon');
  if (!icon) return;
  icon.className = ownerAuthenticated
    ? 'fa-solid fa-gauge-high text-[11px]'
    : 'fa-solid fa-lock text-[11px]';
}

async function checkOwnerAuth() {
  try {
    const res = await api('/api/auth/check');
    ownerAuthenticated = Boolean(res.authenticated);
  } catch {
    ownerAuthenticated = false;
  }
  updateLockIcon();
  return ownerAuthenticated;
}

function switchView(viewName) {
  currentView = viewName;
  const views = ['public', 'whatsapp', 'owner-login', 'dashboard'];
  views.forEach((v) => document.getElementById(`view-${v}`)?.classList.add('hidden'));

  const navButtons = {
    public: document.getElementById('nav-public'),
    whatsapp: document.getElementById('nav-whatsapp'),
    dashboard: document.getElementById('nav-dashboard'),
  };
  const activeCls = ['bg-white', 'dark:bg-slate-700', 'text-sky-600', 'dark:text-sky-300', 'shadow-sm'];
  const idleCls = ['text-slate-600', 'dark:text-slate-300'];

  Object.entries(navButtons).forEach(([key, btn]) => {
    if (!btn) return;
    if (key === viewName) {
      btn.classList.add(...activeCls);
      btn.classList.remove(...idleCls);
    } else {
      btn.classList.remove(...activeCls);
      btn.classList.add(...idleCls);
    }
  });

  if (viewName === 'dashboard') {
    if (!ownerAuthenticated) {
      document.getElementById('view-owner-login').classList.remove('hidden');
      setTimeout(() => document.getElementById('owner-login-password')?.focus(), 50);
    } else {
      document.getElementById('view-dashboard').classList.remove('hidden');
      refreshCurrentDashTab();
    }
  } else if (viewName === 'whatsapp') {
    document.getElementById('view-whatsapp').classList.remove('hidden');
    loadWhatsAppView();
  } else {
    document.getElementById('view-public').classList.remove('hidden');
    loadPublicPortal();
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function openSettingsQuick() {
  if (!ownerAuthenticated) {
    pendingDashTabAfterLogin = 'settings';
    switchView('dashboard');
    showToast('Masuk sebagai Pemilik dulu untuk membuka Pengaturan AI', 'info');
    return;
  }
  switchView('dashboard');
  switchDashTab('settings');
}

async function handleOwnerLogin(event) {
  event.preventDefault();
  const pwInput = document.getElementById('owner-login-password');
  try {
    const res = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password: pwInput.value }),
    });
    localStorage.setItem(OWNER_TOKEN_KEY, res.token);
    ownerAuthenticated = true;
    pwInput.value = '';
    updateLockIcon();
    showToast('Berhasil masuk ke Dashboard Pemilik Kos!', 'success');
    const nextTab = pendingDashTabAfterLogin;
    pendingDashTabAfterLogin = null;
    switchView('dashboard');
    if (nextTab) switchDashTab(nextTab);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function quickDemoLogin() {
  document.getElementById('owner-login-password').value = 'kossmart2026';
  try {
    const res = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password: 'kossmart2026' }),
    });
    localStorage.setItem(OWNER_TOKEN_KEY, res.token);
    ownerAuthenticated = true;
    document.getElementById('owner-login-password').value = '';
    updateLockIcon();
    showToast('Masuk cepat berhasil — selamat presentasi!', 'success');
    const nextTab = pendingDashTabAfterLogin;
    pendingDashTabAfterLogin = null;
    switchView('dashboard');
    if (nextTab) switchDashTab(nextTab);
  } catch (err) {
    showToast('Password sudah diganti, silakan ketik password terbaru Anda.', 'warning');
  }
}

async function handleOwnerLogout() {
  try {
    await api('/api/auth/logout', { method: 'POST' });
  } catch {}
  localStorage.removeItem(OWNER_TOKEN_KEY);
  ownerAuthenticated = false;
  updateLockIcon();
  showToast('Dashboard Pemilik dikunci kembali.', 'info');
  switchView('dashboard');
}

// =============================================================
// VIEW 1B: WHATSAPP TENANT SIMULATOR
// =============================================================
async function loadWhatsAppView() {
  try {
    const data = await api('/api/wa-tenant/tenants');
    waTenants = data.tenants || [];
    if (waTenants.length === 0) {
      document.getElementById('wa-tenant-picker').innerHTML =
        '<p class="text-slate-400">Belum ada penghuni aktif. Check-In dulu di Dashboard Pemilik.</p>';
      return;
    }
    if (!waSelectedRoomId || !waTenants.some((t) => t.roomId === waSelectedRoomId)) {
      // Default to Citra (overdue) or Dina (recurring AC) for great demo experience
      const overdue = waTenants.find((t) => t.invoiceStatus === 'overdue');
      waSelectedRoomId = (overdue || waTenants[0]).roomId;
    }
    renderWaTenantPicker();
    renderWaChat();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderWaTenantPicker() {
  const picker = document.getElementById('wa-tenant-picker');
  picker.innerHTML = waTenants
    .map((t) => {
      const selected = t.roomId === waSelectedRoomId;
      const statusBadge =
        t.invoiceStatus === 'overdue'
          ? '<span class="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 font-bold text-[10px]">Telat Bayar</span>'
          : t.invoiceStatus === 'paid'
          ? '<span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 font-bold text-[10px]">Lunas</span>'
          : '<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px]">Belum Bayar</span>';

      return `
        <button onclick="selectWaTenant('${escapeHtml(t.roomId)}')" class="w-full text-left p-3 rounded-xl border-2 transition flex items-center justify-between gap-2 ${
          selected
            ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30'
            : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
        }">
          <div>
            <div class="font-bold text-slate-900 dark:text-white">${escapeHtml(t.tenantName)} • Kamar ${escapeHtml(t.roomNumber)}</div>
            <div class="text-[11px] text-slate-500">${escapeHtml(t.phone)} ${t.smartLockStatus === 'restricted' ? '• 🔒 Lock Dibatasi' : ''}</div>
          </div>
          ${statusBadge}
        </button>`;
    })
    .join('');

  const active = waTenants.find((t) => t.roomId === waSelectedRoomId);
  if (active) {
    document.getElementById('wa-active-persona-label').textContent = `Anda chat sebagai ${active.tenantName} (Kamar ${active.roomNumber})`;
  }
}

function selectWaTenant(roomId) {
  waSelectedRoomId = roomId;
  renderWaTenantPicker();
  renderWaChat();
}

function renderWaChat() {
  const active = waTenants.find((t) => t.roomId === waSelectedRoomId);
  const container = document.getElementById('wa-chat-messages');
  if (!active) return;

  const history = waChatHistories[waSelectedRoomId] || [];
  const intro = `
    <div class="text-center">
      <span class="inline-block px-3 py-1 rounded-lg bg-white/80 dark:bg-slate-800 text-[10px] text-slate-500 shadow-sm">
        Hari ini • Percakapan WhatsApp resmi KosSmart AI
      </span>
    </div>
    <div class="flex justify-start animate-fade-in">
      <div class="bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-3.5 py-2.5 rounded-2xl rounded-tl-none shadow-sm max-w-[85%] leading-relaxed">
        Halo Kak <strong>${escapeHtml(active.tenantName)}</strong> (Kamar ${escapeHtml(active.roomNumber)})! 👋<br><br>
        Ketik pesan di sini untuk:<br>
        • <strong>Cek & bayar tagihan</strong> sewa lewat QRIS<br>
        • <strong>Lapor kerusakan + kirim foto</strong> (klik ikon kamera di bawah)<br>
        • <strong>Tanya aturan kos</strong> kapan saja
      </div>
    </div>`;

  const msgsHtml = history
    .map((m) => {
      if (m.sender === 'tenant') {
        return `
          <div class="flex justify-end animate-fade-in">
            <div class="bg-[#d9fdd3] dark:bg-emerald-800 text-slate-900 dark:text-white px-3.5 py-2.5 rounded-2xl rounded-tr-none shadow-sm max-w-[85%] space-y-1.5">
              ${m.photo ? `<img src="${m.photo}" class="rounded-lg max-h-40 object-cover border border-black/10" alt="Foto">` : ''}
              ${m.text ? `<div class="leading-relaxed">${renderRichText(m.text)}</div>` : ''}
              <div class="text-[9px] text-right text-slate-500 dark:text-emerald-200">${m.time} <i class="fa-solid fa-check-double text-sky-500 ml-0.5"></i></div>
            </div>
          </div>`;
      }
      const actionBtn =
        m.actionButton && m.actionButton.type === 'pay_qris' && !m.actionDone
          ? `<button onclick="payWaQris('${escapeHtml(m.actionButton.invoiceId)}', '${escapeHtml(m.id)}')" class="mt-2.5 w-full py-2 px-3 rounded-xl bg-[#00a884] hover:bg-[#008f6f] text-white font-bold text-xs shadow transition flex items-center justify-center gap-1.5">
               <i class="fa-solid fa-qrcode"></i> ${escapeHtml(m.actionButton.label)}
             </button>`
          : '';
      return `
        <div class="flex justify-start animate-fade-in">
          <div class="bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-3.5 py-2.5 rounded-2xl rounded-tl-none shadow-sm max-w-[88%] leading-relaxed">
            <div class="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 mb-1"><i class="fa-solid fa-robot mr-1"></i>${escapeHtml(m.routedTo || 'KosSmart AI')}</div>
            <div>${renderRichText(m.text)}</div>
            ${actionBtn}
            <div class="text-[9px] text-right text-slate-400 mt-1">${m.time}</div>
          </div>
        </div>`;
    })
    .join('');

  container.innerHTML = intro + msgsHtml;
  container.scrollTop = container.scrollHeight;
}

function handleWaPhotoSelected(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    waPhotoBase64 = reader.result;
    waPhotoName = file.name;
    document.getElementById('wa-photo-thumb').src = reader.result;
    document.getElementById('wa-photo-strip').classList.remove('hidden');
  };
  reader.readAsDataURL(file);
}

function clearWaPhoto() {
  waPhotoBase64 = null;
  waPhotoName = null;
  document.getElementById('wa-photo-input').value = '';
  document.getElementById('wa-photo-strip').classList.add('hidden');
}

function clearWaChat() {
  if (!waSelectedRoomId) return;
  waChatHistories[waSelectedRoomId] = [];
  renderWaChat();
}

function sendWaQuick(text) {
  document.getElementById('wa-chat-input').value = text;
  document.getElementById('wa-send-btn').click();
}

async function handleWaSubmit(event) {
  event.preventDefault();
  if (!waSelectedRoomId) return;
  const input = document.getElementById('wa-chat-input');
  const text = input.value.trim();
  if (!text && !waPhotoBase64) return;

  const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  if (!waChatHistories[waSelectedRoomId]) waChatHistories[waSelectedRoomId] = [];

  const sentPhoto = waPhotoBase64;
  const sentPhotoName = waPhotoName;
  waChatHistories[waSelectedRoomId].push({
    id: 'm-' + Date.now(),
    sender: 'tenant',
    text,
    photo: sentPhoto,
    time: nowTime,
  });

  input.value = '';
  clearWaPhoto();
  renderWaChat();

  const btn = document.getElementById('wa-send-btn');
  btn.disabled = true;

  try {
    const res = await api('/api/wa-tenant/message', {
      method: 'POST',
      body: JSON.stringify({
        roomId: waSelectedRoomId,
        message: text,
        photoBase64: sentPhoto,
        photoName: sentPhotoName,
      }),
    });

    waChatHistories[waSelectedRoomId].push({
      id: 'b-' + Date.now(),
      sender: 'bot',
      routedTo: res.routedTo,
      text: res.reply,
      actionButton: res.actionButton || null,
      actionDone: false,
      time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
    });
    renderWaChat();
    loadWhatsAppView();

    if (res.ticket) {
      showToast(`Tiket #${res.ticket.id} langsung masuk ke Dashboard Pemilik!`, res.ticket.urgency === 'emergency' ? 'warning' : 'success');
    }
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
  }
}

async function payWaQris(invoiceId, msgId) {
  try {
    const res = await api('/api/wa-tenant/pay-qris', {
      method: 'POST',
      body: JSON.stringify({ invoiceId }),
    });
    const history = waChatHistories[waSelectedRoomId] || [];
    const targetMsg = history.find((m) => m.id === msgId);
    if (targetMsg) targetMsg.actionDone = true;

    history.push({
      id: 'qris-' + Date.now(),
      sender: 'bot',
      routedTo: res.routedTo,
      text: res.reply,
      time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
    });
    renderWaChat();
    loadWhatsAppView();
    showToast('Pembayaran QRIS berhasil! Status di Dashboard Pemilik otomatis LUNAS.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function switchDashTab(tabName) {
  currentDashTab = tabName;
  document.querySelectorAll('.dash-panel').forEach((p) => p.classList.add('hidden'));
  document.querySelectorAll('.dash-tab-btn').forEach((b) => {
    b.classList.remove('bg-white', 'dark:bg-slate-700', 'shadow', 'text-sky-600', 'dark:text-sky-300');
    b.classList.add('text-slate-600', 'dark:text-slate-300');
  });

  const panel = document.getElementById(`dash-panel-${tabName}`);
  const btn = document.getElementById(`tab-btn-${tabName}`);
  if (panel) panel.classList.remove('hidden');
  if (btn) {
    btn.classList.add('bg-white', 'dark:bg-slate-700', 'shadow', 'text-sky-600', 'dark:text-sky-300');
    btn.classList.remove('text-slate-600', 'dark:text-slate-300');
  }
  refreshCurrentDashTab();
}

function refreshCurrentDashTab() {
  if (currentDashTab === 'overview') loadOverview();
  else if (currentDashTab === 'rooms') loadRooms();
  else if (currentDashTab === 'billing') loadBilling();
  else if (currentDashTab === 'maintenance') loadMaintenance();
  else if (currentDashTab === 'knowledge') loadKnowledge();
  else if (currentDashTab === 'settings') loadSettings();
}

function updateHeaderStatus({ kosName, geminiConnected, model, pendingApprovals }) {
  if (kosName) {
    document.getElementById('header-kos-name').textContent = kosName;
    document.getElementById('hero-kos-name').textContent = kosName;
  }
  const badge = document.getElementById('ai-mode-badge');
  if (typeof geminiConnected === 'boolean') {
    if (geminiConnected) {
      badge.className =
        'hidden sm:inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300';
      badge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span> Gemini Aktif (${escapeHtml(model || 'flash')})`;
    } else {
      badge.className =
        'hidden sm:inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300';
      badge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span> Mode Lokal Pintar`;
    }
  }
  if (typeof pendingApprovals === 'number') {
    const navBadge = document.getElementById('nav-approval-badge');
    if (pendingApprovals > 0) {
      navBadge.textContent = pendingApprovals;
      navBadge.classList.remove('hidden');
    } else {
      navBadge.classList.add('hidden');
    }
  }
}

// =============================================================
// VIEW 1: PUBLIC PORTAL + INQUIRY AGENT CHAT
// =============================================================
async function loadPublicPortal() {
  try {
    const [pubData, dashSnap, sessionData] = await Promise.all([
      api('/api/public/rooms'),
      api('/api/dashboard'),
      api(`/api/chat/session/${encodeURIComponent(getSessionId())}`),
    ]);

    document.getElementById('hero-kos-address').innerHTML = `<i class="fa-solid fa-location-dot text-sky-500"></i> ${escapeHtml(pubData.kosAddress)}`;
    updateHeaderStatus({
      kosName: pubData.kosName,
      geminiConnected: dashSnap.aiStatus.geminiConnected,
      model: dashSnap.aiStatus.model,
      pendingApprovals: dashSnap.kpis.pendingApprovalsCount,
    });

    const available = pubData.rooms.filter((r) => r.status === 'available');
    document.getElementById('public-available-count').textContent = `${available.length} dari ${pubData.rooms.length} Kamar Kosong`;

    const grid = document.getElementById('public-rooms-grid');
    if (available.length === 0) {
      grid.innerHTML = `
        <div class="sm:col-span-2 p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
          Saat ini semua kamar sedang terisi. Silakan tinggalkan nomor WA di chat untuk daftar tunggu!
        </div>`;
    } else {
      grid.innerHTML = available
        .map(
          (room) => `
        <div class="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/60 rounded-2xl p-4 shadow-sm flex flex-col justify-between gap-3">
          <div>
            <div class="flex items-center justify-between mb-1">
              <span class="font-extrabold text-sm text-slate-900 dark:text-white">Kamar ${escapeHtml(room.number)}</span>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">Tersedia</span>
            </div>
            <p class="text-xs text-slate-500">Lantai ${room.floor} • ${escapeHtml(room.type)}</p>
            <p class="text-base font-extrabold text-sky-600 dark:text-sky-400 mt-1.5">${formatRupiah(room.price)}<span class="text-[11px] font-normal text-slate-400">/bln</span></p>
            <div class="flex flex-wrap gap-1 mt-2">
              ${room.facilities
                .slice(0, 4)
                .map((f) => `<span class="text-[10px] px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">${escapeHtml(f)}</span>`)
                .join('')}
            </div>
          </div>
          <button onclick="sendQuickPrompt('Ceritakan detail dan ketersediaan Kamar ${escapeHtml(room.number)} ya')" class="w-full py-2 rounded-xl bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/60 dark:hover:bg-sky-900/60 text-sky-700 dark:text-sky-300 text-xs font-semibold transition">
            Tanya AI tentang Kamar ${escapeHtml(room.number)}
          </button>
        </div>`
        )
        .join('');
    }

    renderChatMessages(sessionData.messages, pubData.kosName);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderChatMessages(messages, kosName = 'KosSmart Residence') {
  const container = document.getElementById('chat-messages');
  const welcomeHtml = `
    <div class="flex items-start gap-2.5 animate-fade-in">
      <div class="w-8 h-8 rounded-full bg-gradient-to-tr from-sky-600 to-indigo-600 text-white flex items-center justify-center text-xs font-bold shrink-0">AI</div>
      <div class="bg-slate-100 dark:bg-slate-800 p-3.5 rounded-2xl rounded-tl-none max-w-[85%] leading-relaxed">
        Halo! Selamat datang di <strong>${escapeHtml(kosName)}</strong>. Saya <strong>Tenant Inquiry Agent</strong>.<br><br>
        Tanyakan kamar kosong, harga, aturan kos, atau tulis nomor WA Anda untuk langsung jadwalkan survei kamar!
      </div>
    </div>`;

  if (!messages || messages.length === 0) {
    container.innerHTML = welcomeHtml;
    return;
  }

  container.innerHTML =
    welcomeHtml +
    messages
      .map((m) => {
        if (m.role === 'user') {
          return `
            <div class="flex items-start justify-end gap-2.5 animate-fade-in">
              <div class="bg-sky-600 text-white p-3.5 rounded-2xl rounded-tr-none max-w-[85%] leading-relaxed">${renderRichText(m.text)}</div>
            </div>`;
        }
        const sourcesHtml =
          m.sources && m.sources.length
            ? `<div class="mt-2 pt-2 border-t border-slate-200 dark:border-slate-700 flex flex-wrap gap-1 items-center text-[10px] text-slate-500">
                 <i class="fa-solid fa-book-open text-indigo-500"></i> Rujukan Memori:
                 ${m.sources.map((s) => `<span class="px-1.5 py-0.5 rounded bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200">${escapeHtml(s)}</span>`).join('')}
               </div>`
            : '';
        const modeTag = m.mode?.startsWith('gemini')
          ? `<span class="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">✨ Gemini AI</span>`
          : `<span class="text-[10px] text-slate-400">Mode Lokal Pintar</span>`;
        return `
          <div class="flex items-start gap-2.5 animate-fade-in">
            <div class="w-8 h-8 rounded-full bg-gradient-to-tr from-sky-600 to-indigo-600 text-white flex items-center justify-center text-xs font-bold shrink-0">AI</div>
            <div class="bg-slate-100 dark:bg-slate-800 p-3.5 rounded-2xl rounded-tl-none max-w-[85%] leading-relaxed">
              <div>${renderRichText(m.text)}</div>
              ${sourcesHtml}
              <div class="mt-1.5 text-right">${modeTag}</div>
            </div>
          </div>`;
      })
      .join('');
  container.scrollTop = container.scrollHeight;
}

function sendQuickPrompt(text) {
  const input = document.getElementById('chat-input');
  input.value = text;
  document.getElementById('chat-send-btn').click();
}

async function handleChatSubmit(event) {
  event.preventDefault();
  const input = document.getElementById('chat-input');
  const btn = document.getElementById('chat-send-btn');
  const text = input.value.trim();
  if (!text) return;

  const container = document.getElementById('chat-messages');
  container.innerHTML += `
    <div class="flex items-start justify-end gap-2.5 animate-fade-in">
      <div class="bg-sky-600 text-white p-3.5 rounded-2xl rounded-tr-none max-w-[85%] leading-relaxed">${renderRichText(text)}</div>
    </div>`;

  const typingId = 'typing-' + Date.now();
  container.innerHTML += `
    <div id="${typingId}" class="flex items-start gap-2.5">
      <div class="w-8 h-8 rounded-full bg-gradient-to-tr from-sky-600 to-indigo-600 text-white flex items-center justify-center text-xs font-bold shrink-0">AI</div>
      <div class="bg-slate-100 dark:bg-slate-800 px-4 py-3 rounded-2xl rounded-tl-none text-xs text-slate-500 flex items-center gap-2">
        <i class="fa-solid fa-spinner fa-spin text-sky-500"></i> Mengecek database kamar & memori aturan kos...
      </div>
    </div>`;
  container.scrollTop = container.scrollHeight;

  input.value = '';
  btn.disabled = true;

  try {
    const res = await api('/api/chat', {
      method: 'POST',
      body: JSON.stringify({ sessionId: getSessionId(), message: text }),
    });

    document.getElementById(typingId)?.remove();

    const sourcesHtml =
      res.sources && res.sources.length
        ? `<div class="mt-2 pt-2 border-t border-slate-200 dark:border-slate-700 flex flex-wrap gap-1 items-center text-[10px] text-slate-500">
             <i class="fa-solid fa-book-open text-indigo-500"></i> Rujukan:
             ${res.sources.map((s) => `<span class="px-1.5 py-0.5 rounded bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200">${escapeHtml(s.title)}</span>`).join('')}
           </div>`
        : '';

    const modeTag = res.mode?.startsWith('gemini')
      ? `<span class="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">✨ Gemini AI</span>`
      : `<span class="text-[10px] text-slate-400">Mode Lokal Pintar</span>`;

    container.innerHTML += `
      <div class="flex items-start gap-2.5 animate-fade-in">
        <div class="w-8 h-8 rounded-full bg-gradient-to-tr from-sky-600 to-indigo-600 text-white flex items-center justify-center text-xs font-bold shrink-0">AI</div>
        <div class="bg-slate-100 dark:bg-slate-800 p-3.5 rounded-2xl rounded-tl-none max-w-[85%] leading-relaxed">
          <div>${renderRichText(res.reply)}</div>
          ${sourcesHtml}
          <div class="mt-1.5 text-right">${modeTag}</div>
        </div>
      </div>`;
    container.scrollTop = container.scrollHeight;

    if (res.bookingCreated) {
      showToast(`Jadwal survei #${res.bookingCreated.id} otomatis tercatat di Dashboard Pemilik!`, 'success');
    }
  } catch (err) {
    document.getElementById(typingId)?.remove();
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
    input.focus();
  }
}

async function resetChatSession() {
  try {
    await api(`/api/chat/session/${encodeURIComponent(getSessionId())}`, { method: 'DELETE' });
    renderChatMessages([]);
    showToast('Obrolan direset — memori sesi baru dimulai', 'info');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handlePublicSurvey(event) {
  event.preventDefault();
  try {
    const payload = {
      name: document.getElementById('survey-name').value,
      phone: document.getElementById('survey-phone').value,
      roomNumber: document.getElementById('survey-room').value || 'Bebas',
      scheduledFor: document.getElementById('survey-date').value || 'Segera dikonfirmasi',
    };
    const res = await api('/api/surveys', { method: 'POST', body: JSON.stringify(payload) });
    document.getElementById('public-survey-form').reset();
    showToast(`Jadwal survei #${res.survey.id} berhasil dikirim ke pemilik kos!`, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// =============================================================
// DASHBOARD TAB 1: OVERVIEW & ORCHESTRATOR
// =============================================================
async function loadOverview() {
  try {
    const data = await api('/api/dashboard');
    const { kpis, revenueSeries, approvals, agentLogs, surveys, aiStatus } = data;

    updateHeaderStatus({
      kosName: aiStatus.kosName,
      geminiConnected: aiStatus.geminiConnected,
      model: aiStatus.model,
      pendingApprovals: kpis.pendingApprovalsCount,
    });

    document.getElementById('kpi-occupancy').textContent = `${kpis.occupancyRate}%`;
    document.getElementById('kpi-occupancy-sub').textContent = `${kpis.occupiedRooms} terisi • ${kpis.availableRooms} kosong (dari ${kpis.totalRooms})`;

    document.getElementById('kpi-revenue').textContent = formatRupiah(kpis.collectedRevenue);
    document.getElementById('kpi-revenue-sub').textContent = `${kpis.collectionRate}% terkumpul • ${kpis.overdueCount} telat bayar`;

    document.getElementById('kpi-tickets').textContent = `${kpis.activeTicketsCount} Tiket`;
    document.getElementById('kpi-tickets-sub').textContent =
      kpis.emergencyTickets > 0 ? `${kpis.emergencyTickets} berstatus DARURAT!` : 'Semua kerusakan terkendali';

    document.getElementById('kpi-approvals').textContent = `${kpis.pendingApprovalsCount} Permintaan`;

    // Render Approval Queue
    const pendingList = approvals.filter((a) => a.status === 'pending');
    const aprContainer = document.getElementById('approval-queue-list');
    if (pendingList.length === 0) {
      aprContainer.innerHTML = `
        <div class="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <i class="fa-solid fa-circle-check text-base"></i> Tidak ada tindakan sensitif yang menunggu izin saat ini. Semua berjalan lancar!
        </div>`;
    } else {
      aprContainer.innerHTML = pendingList
        .map(
          (a) => `
        <div class="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div class="space-y-1">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                a.type === 'emergency_dispatch' ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
              }">${escapeHtml(a.agent)}</span>
              <span class="text-[11px] text-slate-400">${formatTimeAgo(a.createdAt)}</span>
            </div>
            <h4 class="font-bold text-sm text-slate-900 dark:text-white">${escapeHtml(a.title)}</h4>
            <p class="text-xs text-slate-600 dark:text-slate-300">${escapeHtml(a.reason)}</p>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <button onclick="decideApproval('${escapeHtml(a.id)}', 'approved')" class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition">
              <i class="fa-solid fa-check mr-1"></i> Setujui
            </button>
            <button onclick="decideApproval('${escapeHtml(a.id)}', 'rejected')" class="px-3.5 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 text-xs font-semibold transition">
              Tolak
            </button>
          </div>
        </div>`
        )
        .join('');
    }

    // Render Agent Logs
    const logsEl = document.getElementById('agent-logs-list');
    logsEl.innerHTML = agentLogs
      .map((log) => {
        const badgeCls =
          log.level === 'error'
            ? 'text-rose-600 dark:text-rose-400'
            : log.level === 'warning'
            ? 'text-amber-600 dark:text-amber-400'
            : log.level === 'success'
            ? 'text-emerald-600 dark:text-emerald-400'
            : 'text-sky-600 dark:text-sky-400';
        return `
          <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70">
            <div class="flex items-center justify-between mb-1">
              <strong class="${badgeCls}">[${escapeHtml(log.agent)}]</strong>
              <span class="text-[10px] text-slate-400">${formatTimeAgo(log.createdAt)}</span>
            </div>
            <p class="text-slate-600 dark:text-slate-300 leading-relaxed">${escapeHtml(log.message)}</p>
          </div>`;
      })
      .join('');

    // Render Surveys
    const srvEl = document.getElementById('surveys-list');
    if (!surveys || surveys.length === 0) {
      srvEl.innerHTML = `<p class="text-slate-400">Belum ada jadwal survei masuk.</p>`;
    } else {
      srvEl.innerHTML = surveys
        .map(
          (s) => `
        <div class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
          <div class="flex items-center justify-between mb-1">
            <span class="font-bold text-slate-900 dark:text-white">${escapeHtml(s.name)}</span>
            <span class="text-[10px] px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 font-semibold">Kamar ${escapeHtml(s.roomNumber)}</span>
          </div>
          <p class="text-slate-500"><i class="fa-brands fa-whatsapp text-emerald-500 mr-1"></i>${escapeHtml(s.phone)}</p>
          <p class="text-slate-500 mt-0.5"><i class="fa-regular fa-clock mr-1"></i>${escapeHtml(s.scheduledFor)}</p>
        </div>`
        )
        .join('');
    }

    renderRevenueChart(revenueSeries);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderRevenueChart(series) {
  const ctx = document.getElementById('revenueChart');
  if (!ctx) return;
  if (revenueChart) revenueChart.destroy();

  revenueChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: series.map((s) => s.month),
      datasets: [
        {
          label: 'Pendapatan (Juta Rp)',
          data: series.map((s) => s.revenue),
          borderColor: '#0284c7',
          backgroundColor: 'rgba(2, 132, 199, 0.14)',
          fill: true,
          tension: 0.35,
          borderWidth: 2.5,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: true } },
      scales: { y: { beginAtZero: true } },
    },
  });
}

async function runOrchestratorSync() {
  try {
    await api('/api/orchestrator/sync', { method: 'POST' });
    showToast('Orchestrator berhasil menyinkronkan seluruh agen & status kamar!', 'success');
    loadOverview();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function decideApproval(id, decision) {
  try {
    await api(`/api/orchestrator/approvals/${encodeURIComponent(id)}/decide`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    });
    showToast(decision === 'approved' ? 'Tindakan disetujui & dijalankan oleh Orchestrator!' : 'Permintaan ditolak.', decision === 'approved' ? 'success' : 'info');
    loadOverview();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// =============================================================
// DASHBOARD TAB 2: ROOMS & TENANTS
// =============================================================
async function loadRooms() {
  try {
    const data = await api('/api/rooms');
    cachedRooms = data.rooms;
    const grid = document.getElementById('rooms-grid');

    grid.innerHTML = data.rooms
      .map((room) => {
        const isAvailable = room.status === 'available';
        const isRestricted = room.smartLockStatus === 'restricted';
        const borderCls = isRestricted
          ? 'border-rose-400 dark:border-rose-700'
          : isAvailable
          ? 'border-emerald-300 dark:border-emerald-800'
          : 'border-sky-200 dark:border-slate-800';

        return `
        <div class="bg-white dark:bg-slate-900 border-2 ${borderCls} rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4">
          <div>
            <div class="flex items-start justify-between gap-2">
              <div>
                <h3 class="font-extrabold text-base text-slate-900 dark:text-white">Kamar ${escapeHtml(room.number)}</h3>
                <p class="text-xs text-slate-500">Lantai ${room.floor} • ${escapeHtml(room.type)}</p>
              </div>
              <span class="px-2.5 py-1 rounded-full text-[11px] font-bold ${
                isAvailable
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                  : 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
              }">${isAvailable ? 'Kosong' : 'Terisi'}</span>
            </div>

            <p class="text-sm font-bold text-slate-800 dark:text-slate-200 mt-2">${formatRupiah(room.price)} / bulan</p>

            <div class="mt-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 text-xs space-y-1">
              ${
                room.tenant
                  ? `<div class="font-bold text-slate-900 dark:text-white"><i class="fa-solid fa-user text-sky-500 mr-1.5"></i>${escapeHtml(room.tenant.name)}</div>
                     <div class="text-slate-500"><i class="fa-brands fa-whatsapp text-emerald-500 mr-1.5"></i>${escapeHtml(room.tenant.phone)}</div>
                     <div class="text-slate-400 text-[11px]">Jatuh tempo tiap tanggal ${room.tenant.dueDay}</div>`
                  : `<div class="text-emerald-600 dark:text-emerald-400 font-medium"><i class="fa-solid fa-sparkles mr-1"></i>Siap huni — otomatis ditawarkan oleh Inquiry Agent</div>`
              }
            </div>

            <div class="mt-3 flex items-center justify-between text-[11px]">
              <span class="${isRestricted ? 'text-rose-600 font-bold' : 'text-slate-500'}">
                <i class="fa-solid ${isRestricted ? 'fa-lock' : 'fa-lock-open'} mr-1"></i>
                Smart Lock: ${isRestricted ? 'DIBATASI' : 'Aktif Normal'}
              </span>
              ${
                room.activeTickets > 0
                  ? `<span class="text-amber-600 font-semibold"><i class="fa-solid fa-wrench mr-1"></i>${room.activeTickets} Tiket</span>`
                  : ''
              }
            </div>
          </div>

          <div class="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            ${
              isAvailable
                ? `<button onclick="openCheckInModal('${escapeHtml(room.id)}', '${escapeHtml(room.number)}')" class="flex-1 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-semibold transition">
                     <i class="fa-solid fa-user-plus mr-1"></i> Check-In Penghuni
                   </button>`
                : `<button onclick="handleCheckOut('${escapeHtml(room.id)}', '${escapeHtml(room.number)}')" class="flex-1 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 font-semibold transition">
                     Check-Out
                   </button>
                   <button onclick="toggleSmartLock('${escapeHtml(room.id)}', '${isRestricted ? 'active' : 'restricted'}')" class="px-3 py-2 rounded-xl ${
                     isRestricted ? 'bg-emerald-600 text-white' : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                   } font-semibold transition">
                     <i class="fa-solid ${isRestricted ? 'fa-lock-open' : 'fa-lock'}"></i>
                   </button>`
            }
          </div>
        </div>`;
      })
      .join('');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openAddRoomModal() {
  openModal(
    'Tambah Kamar Baru',
    `<form onsubmit="submitNewRoom(event)" class="space-y-3">
      <div class="grid grid-cols-2 gap-2.5">
        <div>
          <label class="block font-semibold mb-1">Nomor Kamar</label>
          <input id="m-room-num" required placeholder="Misal: 306" class="w-full bg-slate-100 dark:bg-slate-800 rounded-xl px-3 py-2 outline-none">
        </div>
        <div>
          <label class="block font-semibold mb-1">Lantai</label>
          <input id="m-room-floor" type="number" value="3" min="1" class="w-full bg-slate-100 dark:bg-slate-800 rounded-xl px-3 py-2 outline-none">
        </div>
      </div>
      <div>
        <label class="block font-semibold mb-1">Tipe Kamar</label>
        <input id="m-room-type" value="Executive AC" required class="w-full bg-slate-100 dark:bg-slate-800 rounded-xl px-3 py-2 outline-none">
      </div>
      <div>
        <label class="block font-semibold mb-1">Harga per Bulan (Rp)</label>
        <input id="m-room-price" type="number" value="2200000" required class="w-full bg-slate-100 dark:bg-slate-800 rounded-xl px-3 py-2 outline-none">
      </div>
      <div>
        <label class="block font-semibold mb-1">Fasilitas (pisahkan dengan koma)</label>
        <input id="m-room-fac" value="AC, Kamar Mandi Dalam, WiFi 100Mbps, Kasur Queen" class="w-full bg-slate-100 dark:bg-slate-800 rounded-xl px-3 py-2 outline-none">
      </div>
      <button type="submit" class="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-semibold">Simpan Kamar</button>
    </form>`
  );
}

async function submitNewRoom(event) {
  event.preventDefault();
  try {
    await api('/api/rooms', {
      method: 'POST',
      body: JSON.stringify({
        number: document.getElementById('m-room-num').value,
        floor: Number(document.getElementById('m-room-floor').value),
        type: document.getElementById('m-room-type').value,
        price: Number(document.getElementById('m-room-price').value),
        facilities: document.getElementById('m-room-fac').value,
      }),
    });
    closeModal();
    showToast('Kamar baru berhasil ditambahkan!', 'success');
    loadRooms();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openCheckInModal(roomId, roomNumber) {
  openModal(
    `Check-In Penghuni — Kamar ${roomNumber}`,
    `<form onsubmit="submitCheckIn(event, '${escapeHtml(roomId)}')" class="space-y-3">
      <div>
        <label class="block font-semibold mb-1">Nama Lengkap Penghuni</label>
        <input id="ci-name" required placeholder="Misal: Siti Rahma" class="w-full bg-slate-100 dark:bg-slate-800 rounded-xl px-3 py-2 outline-none">
      </div>
      <div>
        <label class="block font-semibold mb-1">Nomor WhatsApp</label>
        <input id="ci-phone" required placeholder="0812-xxxx-xxxx" class="w-full bg-slate-100 dark:bg-slate-800 rounded-xl px-3 py-2 outline-none">
      </div>
      <div>
        <label class="block font-semibold mb-1">Tanggal Jatuh Tempo Bulanan (1-28)</label>
        <input id="ci-due" type="number" min="1" max="28" value="10" class="w-full bg-slate-100 dark:bg-slate-800 rounded-xl px-3 py-2 outline-none">
      </div>
      <p class="text-[11px] text-slate-500">Tagihan bulan pertama akan otomatis dibuat oleh Billing Agent.</p>
      <button type="submit" class="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-semibold">Konfirmasi Check-In</button>
    </form>`
  );
}

async function submitCheckIn(event, roomId) {
  event.preventDefault();
  try {
    await api(`/api/rooms/${encodeURIComponent(roomId)}/checkin`, {
      method: 'POST',
      body: JSON.stringify({
        tenantName: document.getElementById('ci-name').value,
        phone: document.getElementById('ci-phone').value,
        dueDay: Number(document.getElementById('ci-due').value),
      }),
    });
    closeModal();
    showToast('Penghuni berhasil Check-In & tagihan perdana dibuat otomatis!', 'success');
    loadRooms();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handleCheckOut(roomId, roomNumber) {
  if (!confirm(`Yakin proses Check-Out untuk Kamar ${roomNumber}? Kamar akan otomatis kembali tersedia.`)) return;
  try {
    await api(`/api/rooms/${encodeURIComponent(roomId)}/checkout`, { method: 'POST' });
    showToast(`Kamar ${roomNumber} kini kembali TERSEDIA!`, 'info');
    loadRooms();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function toggleSmartLock(roomId, nextStatus) {
  try {
    await api(`/api/rooms/${encodeURIComponent(roomId)}/smartlock`, {
      method: 'POST',
      body: JSON.stringify({ lockStatus: nextStatus }),
    });
    showToast(nextStatus === 'restricted' ? 'Smart Lock dibatasi sementara' : 'Smart Lock dibuka kembali', 'info');
    loadRooms();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// =============================================================
// DASHBOARD TAB 3: BILLING & COLLECTION AGENT
// =============================================================
async function loadBilling() {
  try {
    const data = await api('/api/invoices');
    const tbody = document.getElementById('billing-table-body');

    tbody.innerHTML = data.invoices
      .map((inv) => {
        const badge =
          inv.status === 'paid'
            ? '<span class="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-bold">Lunas</span>'
            : inv.status === 'overdue'
            ? '<span class="px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 font-bold">Telat Bayar</span>'
            : '<span class="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 font-bold">Menunggu</span>';

        const lockTag =
          inv.smartLockStatus === 'restricted'
            ? '<div class="text-[10px] text-rose-600 font-bold mt-1"><i class="fa-solid fa-lock mr-1"></i>Smart Lock Dibatasi</div>'
            : '';

        const actions =
          inv.status === 'paid'
            ? `<span class="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium"><i class="fa-solid fa-check-double mr-1"></i>${escapeHtml(inv.paymentMethod || 'Terverifikasi')}</span>`
            : `<div class="flex items-center justify-end gap-1.5 flex-wrap">
                 <button onclick="markPaid('${escapeHtml(inv.id)}')" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold transition">Tandai Lunas (QRIS)</button>
                 <button onclick="sendReminder('${escapeHtml(inv.id)}')" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 font-semibold transition">Ingatkan WA (${inv.reminderCount || 0})</button>
                 ${
                   inv.status === 'overdue' && inv.smartLockStatus !== 'restricted'
                     ? `<button onclick="requestLock('${escapeHtml(inv.id)}')" class="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold transition">Minta Izin Lock</button>`
                     : ''
                 }
               </div>`;

        return `
        <tr>
          <td class="p-3 font-bold text-slate-900 dark:text-white">Kamar ${escapeHtml(inv.roomNumber)}${lockTag}</td>
          <td class="p-3">
            <div class="font-semibold">${escapeHtml(inv.tenantName)}</div>
            <div class="text-[11px] text-slate-400">${escapeHtml(inv.phone)}</div>
          </td>
          <td class="p-3 font-bold">${formatRupiah(inv.amount)}</td>
          <td class="p-3">${escapeHtml(inv.dueDate)}</td>
          <td class="p-3">${badge}</td>
          <td class="p-3 text-right">${actions}</td>
        </tr>`;
      })
      .join('');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function runBillingCheck() {
  try {
    const res = await api('/api/billing/run-check', { method: 'POST' });
    showToast(`Cek jatuh tempo selesai: ${res.remindersSent} pengingat dijadwalkan, ${res.approvalsCreated} permintaan izin baru.`, 'success');
    loadBilling();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function markPaid(invId) {
  try {
    const res = await api(`/api/invoices/${encodeURIComponent(invId)}/pay`, {
      method: 'POST',
      body: JSON.stringify({ paymentMethod: 'QRIS Otomatis (Simulasi Webhook)' }),
    });
    showToast(
      res.unlocked
        ? 'Tagihan LUNAS & Smart Lock otomatis dibuka kembali!'
        : 'Tagihan terverifikasi LUNAS & resi dikirim ke penghuni!',
      'success'
    );
    loadBilling();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function sendReminder(invId) {
  try {
    const res = await api(`/api/invoices/${encodeURIComponent(invId)}/remind`, { method: 'POST' });
    openModal(
      'Pratinjau Pesan WhatsApp Pengingat',
      `<div class="space-y-3">
        <div class="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-slate-800 dark:text-slate-100 leading-relaxed">
          ${escapeHtml(res.waPreview)}
        </div>
        <p class="text-[11px] text-slate-500">Tercatat sebagai pengingat ke-${res.invoice.reminderCount} di Log Billing Agent.</p>
        <button onclick="closeModal()" class="w-full py-2 rounded-xl bg-sky-600 text-white font-semibold">Tutup</button>
      </div>`
    );
    loadBilling();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function requestLock(invId) {
  try {
    const res = await api(`/api/invoices/${encodeURIComponent(invId)}/request-lock`, { method: 'POST' });
    showToast(
      res.alreadyPending
        ? 'Permintaan izin kunci untuk kamar ini sudah ada di tab Ringkasan & Izin.'
        : 'Permintaan izin pembatasan Smart Lock dikirim ke tab Ringkasan & Izin!',
      'warning'
    );
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// =============================================================
// DASHBOARD TAB 4: MAINTENANCE & VISION AI
// =============================================================
async function loadMaintenance() {
  try {
    const [ticketsData, roomsData] = await Promise.all([api('/api/tickets'), api('/api/rooms')]);
    cachedRooms = roomsData.rooms;

    const select = document.getElementById('ticket-room');
    const prevVal = select.value;
    select.innerHTML = roomsData.rooms
      .map(
        (r) =>
          `<option value="${escapeHtml(r.id)}">Kamar ${escapeHtml(r.number)} — ${escapeHtml(r.tenant?.name || 'Kamar Kosong')}</option>`
      )
      .join('');
    if (prevVal) select.value = prevVal;

    const tickets = ticketsData.tickets;
    document.getElementById('tickets-count-badge').textContent = `${tickets.length} total tiket`;

    const listEl = document.getElementById('tickets-list');
    listEl.innerHTML = tickets
      .map((t) => {
        const urgencyMap = {
          emergency: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300',
          high: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
          medium: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
          low: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
        };
        const uCls = urgencyMap[t.urgency] || urgencyMap.medium;

        return `
        <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-3 animate-fade-in">
          <div class="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <span class="font-extrabold text-sm text-slate-900 dark:text-white">#${escapeHtml(t.id)} • Kamar ${escapeHtml(t.roomNumber)}</span>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${uCls}">${escapeHtml(t.urgency)} (${t.severityScore}%)</span>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 uppercase">${escapeHtml(t.category)}</span>
              </div>
              <p class="text-[11px] text-slate-400 mt-0.5">Pelapor: ${escapeHtml(t.tenantName)} • ${formatTimeAgo(t.createdAt)}</p>
            </div>
            <select onchange="changeTicketStatus('${escapeHtml(t.id)}', this.value)" class="text-xs font-semibold rounded-xl px-3 py-1.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none">
              <option value="open" ${t.status === 'open' ? 'selected' : ''}>Menunggu (Open)</option>
              <option value="assigned" ${t.status === 'assigned' ? 'selected' : ''}>Ditugaskan</option>
              <option value="in_progress" ${t.status === 'in_progress' ? 'selected' : ''}>Sedang Dikerjakan</option>
              <option value="resolved" ${t.status === 'resolved' ? 'selected' : ''}>Selesai</option>
            </select>
          </div>

          <p class="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">"${escapeHtml(t.description)}"</p>

          ${
            t.photoUrl
              ? `<div><img src="${escapeHtml(t.photoUrl)}" alt="Foto kerusakan" class="max-h-48 rounded-xl border border-slate-200 dark:border-slate-700 object-cover"></div>`
              : ''
          }

          <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 text-xs space-y-1">
            <div class="font-bold text-indigo-600 dark:text-indigo-400"><i class="fa-solid fa-robot mr-1"></i>Analisis Maintenance AI:</div>
            <p class="text-slate-600 dark:text-slate-300">${escapeHtml(t.aiSummary)}</p>
            <div class="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-[11px] text-slate-500">
              <span><strong>Tukang:</strong> ${escapeHtml(t.assignedVendor)}</span>
              <span><strong>Estimasi Biaya:</strong> ${escapeHtml(t.estimatedCost || '-')}</span>
            </div>
          </div>

          ${
            t.patternAlert
              ? `<div class="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                   <i class="fa-solid fa-triangle-exclamation mt-0.5"></i>
                   <span>${escapeHtml(t.patternAlert)}</span>
                 </div>`
              : ''
          }
        </div>`;
      })
      .join('');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function handlePhotoSelected(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) {
    showToast('Ukuran foto maksimal 10MB', 'error');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    selectedPhotoBase64 = reader.result;
    selectedPhotoName = file.name;
    const preview = document.getElementById('ticket-photo-preview');
    preview.src = reader.result;
    preview.classList.remove('hidden');
    document.getElementById('ticket-photo-placeholder').classList.add('hidden');
  };
  reader.readAsDataURL(file);
}

async function handleTicketSubmit(event) {
  event.preventDefault();
  const btn = document.getElementById('ticket-submit-btn');
  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> AI sedang menganalisis laporan & foto...';

  try {
    const res = await api('/api/tickets', {
      method: 'POST',
      body: JSON.stringify({
        roomId: document.getElementById('ticket-room').value,
        description: document.getElementById('ticket-desc').value,
        photoBase64: selectedPhotoBase64,
        photoName: selectedPhotoName,
      }),
    });

    document.getElementById('ticket-form').reset();
    selectedPhotoBase64 = null;
    selectedPhotoName = null;
    document.getElementById('ticket-photo-preview').classList.add('hidden');
    document.getElementById('ticket-photo-placeholder').classList.remove('hidden');

    showToast(
      res.ticket.urgency === 'emergency'
        ? `Tiket DARURAT #${res.ticket.id} dibuat! Meminta persetujuan di tab Ringkasan & Izin.`
        : `Tiket #${res.ticket.id} berhasil dianalisis & ditugaskan ke ${res.ticket.assignedVendor}!`,
      res.ticket.urgency === 'emergency' ? 'warning' : 'success'
    );
    loadMaintenance();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> Analisis AI & Buat Tiket Otomatis';
  }
}

async function changeTicketStatus(ticketId, status) {
  try {
    await api(`/api/tickets/${encodeURIComponent(ticketId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    showToast(`Status Tiket #${ticketId} diperbarui!`, 'success');
    loadMaintenance();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// =============================================================
// DASHBOARD TAB 5: KNOWLEDGE BASE (HOUSE RULES & FAQ)
// =============================================================
async function loadKnowledge() {
  try {
    const data = await api('/api/knowledge');
    const el = document.getElementById('kb-list');
    el.innerHTML = data.knowledge
      .map(
        (doc) => `
      <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex items-start justify-between gap-4">
        <div>
          <div class="flex items-center gap-2 mb-1">
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">${escapeHtml(doc.category)}</span>
            <h3 class="font-bold text-sm text-slate-900 dark:text-white">${escapeHtml(doc.title)}</h3>
          </div>
          <p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">${escapeHtml(doc.content)}</p>
        </div>
        <button onclick="deleteKnowledge('${escapeHtml(doc.id)}')" title="Hapus aturan" class="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition shrink-0">
          <i class="fa-solid fa-trash-can text-xs"></i>
        </button>
      </div>`
      )
      .join('');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handleKnowledgeSubmit(event) {
  event.preventDefault();
  try {
    await api('/api/knowledge', {
      method: 'POST',
      body: JSON.stringify({
        title: document.getElementById('kb-title').value,
        category: document.getElementById('kb-category').value,
        content: document.getElementById('kb-content').value,
      }),
    });
    document.getElementById('kb-form').reset();
    showToast('Aturan baru tersimpan! Inquiry Agent langsung bisa menjawab berdasarkan info ini.', 'success');
    loadKnowledge();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function deleteKnowledge(id) {
  if (!confirm('Hapus dokumen ini dari memori AI?')) return;
  try {
    await api(`/api/knowledge/${encodeURIComponent(id)}`, { method: 'DELETE' });
    showToast('Dokumen dihapus dari memori.', 'info');
    loadKnowledge();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// =============================================================
// DASHBOARD TAB 6: SETTINGS & GEMINI AI KEY
// =============================================================
async function loadSettings() {
  try {
    const s = await api('/api/settings');
    document.getElementById('set-kos-name').value = s.kosName || '';
    document.getElementById('set-owner-phone').value = s.ownerPhone || '';
    document.getElementById('set-kos-address').value = s.kosAddress || '';
    document.getElementById('set-model').value = s.model || 'gemini-3.5-flash-lite';
    document.getElementById('set-gemini-key').value = '';

    const statusEl = document.getElementById('set-key-status');
    if (s.hasGeminiKey) {
      statusEl.className = 'text-[11px] font-semibold text-emerald-600 dark:text-emerald-400';
      statusEl.textContent = `Terpasang (${s.maskedKey})`;
    } else {
      statusEl.className = 'text-[11px] font-semibold text-amber-600';
      statusEl.textContent = 'Belum diisi (Mode Lokal Pintar aktif)';
    }

    updateHeaderStatus({ kosName: s.kosName, geminiConnected: s.hasGeminiKey, model: s.model });
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handleSettingsSave(event) {
  event.preventDefault();
  try {
    const payload = {
      kosName: document.getElementById('set-kos-name').value,
      ownerPhone: document.getElementById('set-owner-phone').value,
      kosAddress: document.getElementById('set-kos-address').value,
      ownerPassword: document.getElementById('set-owner-password')?.value || '',
      model: document.getElementById('set-model').value,
      geminiApiKey: document.getElementById('set-gemini-key').value,
    };
    await api('/api/settings', { method: 'POST', body: JSON.stringify(payload) });
    if (document.getElementById('set-owner-password')) {
      document.getElementById('set-owner-password').value = '';
    }
    showToast('Pengaturan berhasil disimpan!', 'success');
    loadSettings();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function clearGeminiKey() {
  try {
    await api('/api/settings', { method: 'POST', body: JSON.stringify({ geminiApiKey: '', clearKey: true }) });
    showToast('Gemini API Key dihapus. Kembali ke Mode Lokal Pintar.', 'info');
    loadSettings();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function testAiConnection() {
  showToast('Menghubungi Google Gemini...', 'info');
  try {
    const res = await api('/api/settings/test-ai', { method: 'POST' });
    showToast(res.message, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function resetDemoData() {
  if (!confirm('Kembalikan seluruh data kamar, tagihan, dan tiket ke kondisi demo awal?')) return;
  try {
    await api('/api/settings/reset-demo', { method: 'POST' });
    showToast('Data demo berhasil direset!', 'success');
    loadOverview();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// =============================================================
// MODAL HELPERS
// =============================================================
function openModal(title, bodyHtml) {
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-body').innerHTML = bodyHtml;
  document.getElementById('modal-backdrop').classList.remove('hidden');
}

function closeModal() {
  document.getElementById('modal-backdrop').classList.add('hidden');
}

document.getElementById('modal-backdrop').addEventListener('click', (e) => {
  if (e.target.id === 'modal-backdrop') closeModal();
});

// =============================================================
// INITIALIZE APP
// =============================================================
initTheme();
checkOwnerAuth();
loadPublicPortal();
