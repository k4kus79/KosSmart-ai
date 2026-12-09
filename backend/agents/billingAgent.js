const crypto = require('crypto');
const { loadState, saveState, addAgentLog } = require('../db/store');

function formatRupiah(num) {
  return 'Rp ' + Number(num || 0).toLocaleString('id-ID');
}

function runScheduledBillingCheck() {
  const state = loadState();
  const today = new Date().toISOString().slice(0, 10);
  let newlyOverdue = 0;
  let remindersSent = 0;
  let approvalsCreated = 0;

  for (const inv of state.invoices) {
    if (inv.status === 'pending' && inv.dueDate < today) {
      inv.status = 'overdue';
      newlyOverdue++;
    }

    if (inv.status === 'pending' || inv.status === 'overdue') {
      inv.reminderCount = (inv.reminderCount || 0) + 1;
      remindersSent++;
    }

    if (inv.status === 'overdue') {
      const existingApproval = state.approvals.find(
        (a) => a.type === 'smartlock_restrict' && a.targetId === inv.roomId && a.status === 'pending'
      );
      const room = state.rooms.find((r) => r.id === inv.roomId);
      if (!existingApproval && room && room.smartLockStatus !== 'restricted') {
        state.approvals.unshift({
          id: `APR-${crypto.randomUUID().slice(0, 4).toUpperCase()}`,
          type: 'smartlock_restrict',
          agent: 'Billing & Collection Agent',
          title: `Batasi Smart Lock Sementara — Kamar ${inv.roomNumber} (${inv.tenantName})`,
          reason: `Tagihan ${inv.period} (${formatRupiah(inv.amount)}) melewati jatuh tempo (${inv.dueDate}). Menunggu izin Pemilik.`,
          targetId: inv.roomId,
          status: 'pending',
          createdAt: new Date().toISOString(),
        });
        approvalsCreated++;
      }
    }
  }

  addAgentLog(
    state,
    'Billing Agent',
    `Pengecekan jatuh tempo selesai: ${remindersSent} pengingat WA dijadwalkan, ${newlyOverdue} tagihan berubah jadi Overdue, ${approvalsCreated} permintaan izin Smart Lock dikirim ke Orchestrator.`,
    newlyOverdue > 0 || approvalsCreated > 0 ? 'warning' : 'success'
  );

  saveState(state);
  return { newlyOverdue, remindersSent, approvalsCreated, invoices: state.invoices };
}

function markInvoicePaid(invoiceId, paymentMethod = 'QRIS Otomatis (Webhook)') {
  const state = loadState();
  const inv = state.invoices.find((i) => i.id === invoiceId);
  if (!inv) return null;

  inv.status = 'paid';
  inv.paidAt = new Date().toISOString();
  inv.paymentMethod = paymentMethod;

  // Automatically restore smart lock if it was restricted
  const room = state.rooms.find((r) => r.id === inv.roomId);
  let unlocked = false;
  if (room && room.smartLockStatus === 'restricted') {
    room.smartLockStatus = 'active';
    unlocked = true;
  }

  // Resolve any pending smart lock approval for this room
  for (const apr of state.approvals) {
    if (apr.targetId === inv.roomId && apr.type === 'smartlock_restrict' && apr.status === 'pending') {
      apr.status = 'cancelled';
    }
  }

  addAgentLog(
    state,
    'Billing Agent',
    `Pembayaran ${inv.id} Kamar ${inv.roomNumber} (${inv.tenantName}, ${formatRupiah(inv.amount)}) terverifikasi LUNAS via ${paymentMethod}. Resi dikirim ke WA.${unlocked ? ' Smart Lock otomatis dibuka kembali oleh Orchestrator.' : ''}`,
    'success'
  );

  saveState(state);
  return { invoice: inv, unlocked };
}

function sendManualReminder(invoiceId) {
  const state = loadState();
  const inv = state.invoices.find((i) => i.id === invoiceId);
  if (!inv) return null;

  inv.reminderCount = (inv.reminderCount || 0) + 1;
  const waPreview = `Halo Kak ${inv.tenantName}, ini pengingat ramah dari KosSmart AI untuk tagihan sewa Kamar ${inv.roomNumber} periode ${inv.period} sebesar ${formatRupiah(inv.amount)} (Jatuh tempo: ${inv.dueDate}). Kakak bisa bayar instan lewat link QRIS/VA di sini ya. Terima kasih!`;

  addAgentLog(
    state,
    'Billing Agent',
    `Pengingat WA ke-${inv.reminderCount} dikirim ke ${inv.tenantName} (Kamar ${inv.roomNumber}).`,
    'info'
  );

  saveState(state);
  return { invoice: inv, waPreview };
}

function requestSmartLockRestriction(invoiceId) {
  const state = loadState();
  const inv = state.invoices.find((i) => i.id === invoiceId);
  if (!inv) return null;

  const existing = state.approvals.find(
    (a) => a.targetId === inv.roomId && a.type === 'smartlock_restrict' && a.status === 'pending'
  );
  if (existing) {
    return { approval: existing, alreadyPending: true };
  }

  const approval = {
    id: `APR-${crypto.randomUUID().slice(0, 4).toUpperCase()}`,
    type: 'smartlock_restrict',
    agent: 'Billing & Collection Agent',
    title: `Batasi Smart Lock Sementara — Kamar ${inv.roomNumber} (${inv.tenantName})`,
    reason: `Eskalasi manual untuk tagihan ${inv.period} (${formatRupiah(inv.amount)}). Demi keamanan, butuh persetujuan Pemilik Kos.`,
    targetId: inv.roomId,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };

  state.approvals.unshift(approval);
  addAgentLog(
    state,
    'Billing Agent',
    `Mengirim permintaan izin pembatasan Smart Lock Kamar ${inv.roomNumber} ke Antrean Persetujuan Orchestrator.`,
    'warning'
  );

  saveState(state);
  return { approval, alreadyPending: false };
}

module.exports = {
  runScheduledBillingCheck,
  markInvoicePaid,
  sendManualReminder,
  requestSmartLockRestriction,
};
