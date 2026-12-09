const { loadState, saveState, addAgentLog } = require('../db/store');
const { createMaintenanceTicket } = require('./maintenanceAgent');
const { markInvoicePaid } = require('./billingAgent');
const { handleInquiryChat } = require('./inquiryAgent');

function formatRupiah(num) {
  return 'Rp ' + Number(num || 0).toLocaleString('id-ID');
}

async function handleWhatsAppTenantMessage({ roomId, message = '', photoBase64 = null, photoName = null }) {
  const state = loadState();
  const room = state.rooms.find((r) => r.id === roomId);
  if (!room || !room.tenant) {
    throw new Error('Pilih penghuni aktif terlebih dahulu.');
  }

  const text = String(message || '').trim();
  const lower = text.toLowerCase();

  // 1. If photo attached OR message reports damage/repair -> route to Maintenance Agent!
  const damageKeywords = ['rusak', 'bocor', 'ac', 'pipa', 'lampu', 'keran', 'kran', 'mati', 'dingin', 'netes', 'tetes', 'mampet', 'listrik', 'konslet', 'pintu', 'kunci', 'wastafel', 'toilet', 'lapor', 'perbaiki', 'tolong'];
  const looksLikeDamage = Boolean(photoBase64) || damageKeywords.some((kw) => lower.includes(kw));

  if (looksLikeDamage) {
    const desc = text || 'Penghuni mengirim foto laporan kerusakan kamar via WhatsApp.';
    const ticket = await createMaintenanceTicket({
      roomId: room.id,
      description: desc,
      photoBase64,
      photoName,
    });

    const urgentNote =
      ticket.urgency === 'emergency'
        ? `\n\n🚨 **Status DARURAT!** Orchestrator sudah mengirim permintaan izin prioritas ke Pemilik Kos untuk segera memberangkatkan **${ticket.assignedVendor}**.`
        : `\n\n👷 Teknisi **${ticket.assignedVendor}** telah dijadwalkan untuk menangani laporan ini.`;

    const patternNote = ticket.patternAlert
      ? `\n\n⚠️ *Catatan Memori Sistem:* ${ticket.patternAlert}`
      : '';

    return {
      routedTo: 'Maintenance Agent',
      reply: `Terima kasih Kak ${room.tenant.name}! Laporan untuk **Kamar ${room.number}** sudah diterima & dianalisis oleh **Maintenance Agent (Vision AI)**.\n\n📋 **Nomor Tiket:** #${ticket.id}\n📊 **Tingkat Keparahan:** ${ticket.severityScore}% (${ticket.urgency.toUpperCase()})\n🔎 **Analisis:** ${ticket.aiSummary}\n💰 **Estimasi Biaya:** ${ticket.estimatedCost}${urgentNote}${patternNote}`,
      ticket,
      actionButton: null,
    };
  }

  // 2. Billing / invoice / payment inquiry -> route to Billing Agent!
  const billingKeywords = ['tagihan', 'bayar', 'sewa', 'lunas', 'qris', 'transfer', 'invoice', 'resi', 'kuitansi', 'biaya'];
  if (billingKeywords.some((kw) => lower.includes(kw))) {
    const inv = state.invoices.find((i) => i.roomId === room.id);
    if (!inv) {
      return {
        routedTo: 'Billing Agent',
        reply: `Halo Kak ${room.tenant.name}, saat ini belum ada tagihan aktif untuk Kamar ${room.number}.`,
        actionButton: null,
      };
    }

    if (inv.status === 'paid') {
      return {
        routedTo: 'Billing Agent',
        reply: `Halo Kak ${room.tenant.name}! Tagihan **Kamar ${room.number}** periode **${inv.period}** sebesar **${formatRupiah(inv.amount)}** sudah berstatus **LUNAS** ✅ (${inv.paymentMethod || 'Terverifikasi'}).\n\nTerima kasih sudah membayar tepat waktu!`,
        invoice: inv,
        actionButton: null,
      };
    }

    const statusLabel = inv.status === 'overdue' ? 'TERLAMBAT (Overdue) ⚠️' : 'Menunggu Pembayaran';
    addAgentLog(
      state,
      'Billing Agent',
      `Penghuni ${room.tenant.name} (Kamar ${room.number}) mengecek tagihan via WhatsApp. Link QRIS dikirim otomatis.`,
      'info'
    );
    saveState(state);

    return {
      routedTo: 'Billing Agent',
      reply: `Halo Kak ${room.tenant.name}, berikut rincian tagihan **Kamar ${room.number}** (${inv.period}):\n\n🧾 **No. Tagihan:** ${inv.id}\n💵 **Nominal:** ${formatRupiah(inv.amount)}\n📅 **Jatuh Tempo:** ${inv.dueDate}\n📌 **Status:** ${statusLabel}\n\nKakak bisa langsung klik tombol **Bayar QRIS Instan** di bawah ini agar status otomatis tercatat LUNAS tanpa perlu kirim bukti transfer manual!`,
      invoice: inv,
      actionButton: {
        type: 'pay_qris',
        invoiceId: inv.id,
        label: `Bayar QRIS ${formatRupiah(inv.amount)}`,
      },
    };
  }

  // 3. Otherwise route to Inquiry Agent (House Rules / FAQ)
  const inquiryRes = await handleInquiryChat(`wa-tenant-${room.id}`, text);
  return {
    routedTo: 'Tenant Inquiry Agent',
    reply: inquiryRes.reply,
    actionButton: null,
  };
}

function handleWhatsAppQrisPay(invoiceId) {
  const result = markInvoicePaid(invoiceId, 'QRIS WhatsApp Otomatis');
  if (!result) throw new Error('Tagihan tidak ditemukan.');
  const { invoice, unlocked } = result;
  return {
    routedTo: 'Billing Agent',
    invoice,
    unlocked,
    reply: `✅ **PEMBAYARAN BERHASIL TERVERIFIKASI!**\n\n🧾 **Resi Digital:** ${invoice.id}\n🏠 **Kamar:** ${invoice.roomNumber} (${invoice.tenantName})\n💵 **Nominal:** ${formatRupiah(invoice.amount)}\n💳 **Metode:** ${invoice.paymentMethod}${unlocked ? '\n🔓 **Info Orchestrator:** Akses Smart Lock pintu kamar Anda otomatis dibuka kembali!' : ''}\n\nTerima kasih ya Kak!`,
  };
}

module.exports = {
  handleWhatsAppTenantMessage,
  handleWhatsAppQrisPay,
};
