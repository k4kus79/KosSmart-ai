const { loadState, saveState, loadSettings, addAgentLog } = require('../db/store');

function getDashboardSnapshot() {
  const state = loadState();
  const settings = loadSettings();

  const totalRooms = state.rooms.length;
  const occupiedRooms = state.rooms.filter((r) => r.status === 'occupied').length;
  const availableRooms = state.rooms.filter((r) => r.status === 'available').length;
  const occupancyRate = totalRooms > 0 ? Math.round((occupiedRooms / totalRooms) * 1000) / 10 : 0;

  const totalBilled = state.invoices.reduce((sum, inv) => sum + Number(inv.amount || 0), 0);
  const collectedRevenue = state.invoices
    .filter((inv) => inv.status === 'paid')
    .reduce((sum, inv) => sum + Number(inv.amount || 0), 0);
  const collectionRate = totalBilled > 0 ? Math.round((collectedRevenue / totalBilled) * 100) : 0;
  const overdueCount = state.invoices.filter((inv) => inv.status === 'overdue').length;

  const activeTickets = state.tickets.filter((t) => t.status !== 'resolved');
  const emergencyTickets = activeTickets.filter((t) => t.urgency === 'emergency').length;
  const pendingApprovals = state.approvals.filter((a) => a.status === 'pending');

  const currentMonthRevenueMillions = Math.round((collectedRevenue / 1000000) * 10) / 10;
  const revenueSeries = [
    ...state.revenueHistory,
    { month: 'Des (Live)', revenue: currentMonthRevenueMillions, occupancy: occupancyRate },
  ];

  return {
    kpis: {
      totalRooms,
      occupiedRooms,
      availableRooms,
      occupancyRate,
      totalBilled,
      collectedRevenue,
      collectionRate,
      overdueCount,
      activeTicketsCount: activeTickets.length,
      emergencyTickets,
      pendingApprovalsCount: pendingApprovals.length,
      scheduledSurveysCount: state.surveys.length,
    },
    revenueSeries,
    approvals: state.approvals,
    agentLogs: state.agentLogs.slice(0, 20),
    surveys: state.surveys,
    aiStatus: {
      geminiConnected: Boolean((settings.geminiApiKey || '').trim()),
      model: settings.model,
      kosName: settings.kosName,
    },
  };
}

function runOrchestratorSync() {
  const state = loadState();
  const overdueInvoices = state.invoices.filter((i) => i.status === 'overdue');
  const activeTickets = state.tickets.filter((t) => t.status !== 'resolved');
  const restrictedLocks = state.rooms.filter((r) => r.smartLockStatus === 'restricted').length;

  // Detect any rooms with >=2 tickets in same category
  const recurringMap = {};
  for (const t of state.tickets) {
    const key = `${t.roomNumber}:${t.category}`;
    recurringMap[key] = (recurringMap[key] || 0) + 1;
  }
  const recurringCount = Object.values(recurringMap).filter((c) => c >= 2).length;

  addAgentLog(
    state,
    'Orchestrator',
    `Sinkronisasi State Machine selesai: ${overdueInvoices.length} tagihan Overdue, ${activeTickets.length} tiket perbaikan aktif, ${restrictedLocks} Smart Lock dibatasi, ${recurringCount} pola kerusakan berulang terpantau.`,
    'success'
  );

  saveState(state);
  return getDashboardSnapshot();
}

function decideApproval(approvalId, decision) {
  if (!['approved', 'rejected'].includes(decision)) {
    throw new Error('Keputusan harus approved atau rejected.');
  }

  const state = loadState();
  const apr = state.approvals.find((a) => a.id === approvalId);
  if (!apr) return null;

  apr.status = decision;
  apr.decidedAt = new Date().toISOString();

  if (decision === 'approved') {
    if (apr.type === 'smartlock_restrict') {
      const room = state.rooms.find((r) => r.id === apr.targetId);
      if (room) {
        room.smartLockStatus = 'restricted';
        addAgentLog(
          state,
          'Orchestrator',
          `DISETUJUI Pemilik: Akses Smart Lock Kamar ${room.number} dibatasi sementara & peringatan resmi dikirim via WA.`,
          'warning'
        );
      }
    } else if (apr.type === 'emergency_dispatch') {
      const ticket = state.tickets.find((t) => t.id === apr.targetId);
      if (ticket) {
        ticket.status = 'in_progress';
        addAgentLog(
          state,
          'Orchestrator',
          `DISETUJUI Pemilik: Instruksi darurat dikirim ke ${ticket.assignedVendor} untuk segera menangani Tiket #${ticket.id} (Kamar ${ticket.roomNumber}).`,
          'success'
        );
      }
    }
  } else {
    addAgentLog(
      state,
      'Orchestrator',
      `DITOLAK Pemilik: Permintaan "${apr.title}" dibatalkan.`,
      'info'
    );
  }

  saveState(state);
  return { approval: apr, snapshot: getDashboardSnapshot() };
}

module.exports = {
  getDashboardSnapshot,
  runOrchestratorSync,
  decideApproval,
};
