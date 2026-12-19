let state = {
  settings: {
    interestRate: 0,
    baseCash: 0,
    maxLoanRatio: 80,
    maxSingleLoan: 0
  },
  raffles: [],
  members: [],
  loans: [],
  history: [],
  movements: []
};

let tempSelectedNumbers = new Set();
let authState = { authenticated: false, configured: false, envManaged: false };
let toastTimer = null;

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return alert(msg);
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
}

function copyText(text, successMsg) {
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(
      () => showToast(successMsg),
      () => prompt('Copia este enlace:', text)
    );
  } else {
    prompt('Copia este enlace:', text);
  }
}

function copyPublicLink(pathStr, label) {
  const url = `${window.location.origin}${pathStr}`;
  copyText(url, `Enlace de ${label} copiado: ${url}`);
}

function copyMemberRaffleLink(memberId, memberName) {
  const url = `${window.location.origin}/rifa?miembro=${encodeURIComponent(memberId)}`;
  copyText(url, `Link directo de rifa copiado para ${memberName}`);
}

function showAuthGate(status) {
  authState = status;
  document.getElementById('adminApp').style.display = 'none';
  document.getElementById('adminAuthGate').style.display = 'flex';
  document.getElementById('authError').style.display = 'none';
  document.getElementById('authForm').reset();

  const title = document.getElementById('authTitle');
  const subtitle = document.getElementById('authSubtitle');
  const pwdLabel = document.getElementById('authPasswordLabel');
  const confirmGroup = document.getElementById('authConfirmGroup');
  const confirmInput = document.getElementById('authConfirmInput');
  const submitBtn = document.getElementById('authSubmitBtn');

  if (!status.configured) {
    title.textContent = 'Configurar Contraseña de Administrador';
    subtitle.textContent = 'Es la primera vez que ingresas. Crea una contraseña o PIN para proteger el panel de administración.';
    pwdLabel.textContent = 'Nueva Contraseña / PIN (mín. 4 caracteres) *';
    confirmGroup.style.display = 'block';
    confirmInput.required = true;
    submitBtn.textContent = 'Guardar y Entrar';
  } else {
    title.textContent = 'Acceso Administrador';
    subtitle.textContent = 'Ingresa tu contraseña o PIN para administrar la natillera.';
    pwdLabel.textContent = 'Contraseña / PIN *';
    confirmGroup.style.display = 'none';
    confirmInput.required = false;
    submitBtn.textContent = 'Ingresar';
  }
}

function showAdminApp(status) {
  authState = status;
  document.getElementById('adminAuthGate').style.display = 'none';
  document.getElementById('adminApp').style.display = 'block';
  const pwdBtn = document.getElementById('changePwdHeaderBtn');
  if (pwdBtn) {
    pwdBtn.style.display = status.envManaged ? 'none' : 'inline-block';
  }
}

async function initAuth() {
  try {
    const res = await fetch('/api/auth/status');
    const status = await res.json();
    if (status.authenticated) {
      showAdminApp(status);
      await loadState();
    } else {
      showAuthGate(status);
    }
  } catch (err) {
    console.error(err);
    alert('No se pudo conectar con el servidor: ' + err.message);
  }
}

async function submitAdminAuth(e) {
  e.preventDefault();
  const errEl = document.getElementById('authError');
  errEl.style.display = 'none';

  const password = document.getElementById('authPasswordInput').value;
  const confirmPwd = document.getElementById('authConfirmInput').value;

  if (!authState.configured && password !== confirmPwd) {
    errEl.textContent = 'Las contraseñas no coinciden.';
    errEl.style.display = 'block';
    return;
  }

  const endpoint = authState.configured ? '/api/auth/login' : '/api/auth/setup';
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Error HTTP ${res.status}`);
    }
    showAdminApp(data);
    await loadState();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.style.display = 'block';
  }
}

async function logoutAdmin() {
  await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
  const res = await fetch('/api/auth/status').catch(() => null);
  const status = res ? await res.json() : { authenticated: false, configured: true, envManaged: authState.envManaged };
  showAuthGate(status);
}

function openChangePasswordModal() {
  document.getElementById('cpCurrent').value = '';
  document.getElementById('cpNew').value = '';
  document.getElementById('cpConfirm').value = '';
  openModal('changePasswordModal');
}

async function saveNewAdminPassword(e) {
  e.preventDefault();
  const currentPassword = document.getElementById('cpCurrent').value;
  const newPassword = document.getElementById('cpNew').value;
  const confirmPwd = document.getElementById('cpConfirm').value;

  if (newPassword !== confirmPwd) {
    return alert('La nueva contraseña y su confirmación no coinciden.');
  }

  try {
    await apiRequest('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword })
    });
    closeModal('changePasswordModal');
    showToast('Contraseña de administrador actualizada.');
  } catch (err) {
    alert(err.message);
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function apiRequest(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && url !== '/api/auth/change-password') {
    showAuthGate({ authenticated: false, configured: true, envManaged: authState.envManaged });
    throw new Error(data.error || 'Sesión expirada. Inicia sesión nuevamente.');
  }
  if (!res.ok) {
    throw new Error(data.error || `Error HTTP ${res.status}`);
  }
  return data;
}

function applyState(newState) {
  state = newState;
  document.getElementById('interestRateInput').value = state.settings.interestRate ?? 0;
  document.getElementById('baseCashInput').value = state.settings.baseCash ?? 0;
  document.getElementById('maxLoanRatioInput').value = state.settings.maxLoanRatio ?? 80;
  document.getElementById('maxSingleLoanInput').value = state.settings.maxSingleLoan ?? 0;
  renderAll();
}

async function loadState() {
  try {
    const data = await apiRequest('/api/state');
    applyState(data);
  } catch (err) {
    console.error(err);
    alert('No se pudo cargar los datos desde el servidor: ' + err.message);
  }
}

function getActiveRaffle() {
  return state.raffles.find(r => r.status === 'active') || null;
}

function formatMoney(val) {
  return '$' + Number(val || 0).toLocaleString('es-CO', { maximumFractionDigits: 0 });
}

function pad2(n) {
  return n.toString().padStart(2, '0');
}

function switchTab(tab, btn) {
  closeFabMenu();
  closeMobileNav();
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('sec-' + tab).classList.add('active');
  btn.classList.add('active');
  const currentTabBadge = document.getElementById('mobileCurrentTab');
  if (currentTabBadge && btn.dataset?.label) {
    currentTabBadge.textContent = btn.dataset.label;
  }
  if (tab === 'talonario') renderBoard();
}

function toggleMobileNav() {
  const nav = document.getElementById('adminNavTabs');
  const backdrop = document.getElementById('mobileNavBackdrop');
  const btn = document.getElementById('mobileMenuBtn');
  if (!nav || !btn) return;
  const isOpen = nav.classList.toggle('mobile-open');
  backdrop?.classList.toggle('open', isOpen);
  btn.classList.toggle('open', isOpen);
  btn.setAttribute('aria-expanded', String(isOpen));
}

function closeMobileNav() {
  const nav = document.getElementById('adminNavTabs');
  const backdrop = document.getElementById('mobileNavBackdrop');
  const btn = document.getElementById('mobileMenuBtn');
  nav?.classList.remove('mobile-open');
  backdrop?.classList.remove('open');
  btn?.classList.remove('open');
  btn?.setAttribute('aria-expanded', 'false');
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeMobileNav();
    closeFabMenu();
  }
});

function toggleFabMenu() {
  const menu = document.getElementById('fabMenu');
  const backdrop = document.getElementById('fabBackdrop');
  const btn = document.getElementById('fabMainBtn');
  if (!menu || !btn) return;
  const isOpen = menu.classList.toggle('open');
  backdrop?.classList.toggle('open', isOpen);
  btn.classList.toggle('open', isOpen);
  btn.setAttribute('aria-expanded', String(isOpen));
}

function closeFabMenu() {
  const menu = document.getElementById('fabMenu');
  const backdrop = document.getElementById('fabBackdrop');
  const btn = document.getElementById('fabMainBtn');
  menu?.classList.remove('open');
  backdrop?.classList.remove('open');
  btn?.classList.remove('open');
  btn?.setAttribute('aria-expanded', 'false');
}

async function updateSettings() {
  const interestRate = parseFloat(document.getElementById('interestRateInput').value) || 0;
  try {
    const data = await apiRequest('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({ interestRate })
    });
    applyState(data);
  } catch (err) {
    alert(err.message);
  }
}

async function updateLoanPolicies() {
  const baseCash = parseFloat(document.getElementById('baseCashInput').value) || 0;
  const maxLoanRatio = Math.min(100, Math.max(1, parseFloat(document.getElementById('maxLoanRatioInput').value) || 80));
  const maxSingleLoan = parseFloat(document.getElementById('maxSingleLoanInput').value) || 0;
  try {
    const data = await apiRequest('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({ baseCash, maxLoanRatio, maxSingleLoan })
    });
    applyState(data);
  } catch (err) {
    alert(err.message);
  }
}

function getMemberName(id) {
  const m = state.members.find(x => x.id === id);
  return m ? m.name : 'Desconocido';
}

// Cálculo financiero centralizado: incluye el recaudo histórico de rifas cerradas + rifa activa
function computeFinancials() {
  let totalRaffleCollected = 0;
  let totalRafflePending = 0;

  state.raffles.forEach(r => {
    const entries = Object.values(r.picks || {});
    const paid = entries.filter(x => x.paid).length;
    const assigned = entries.length;
    totalRaffleCollected += paid * r.price;
    totalRafflePending += (assigned - paid) * r.price;
  });

  let activeLoanBalance = 0;
  let totalInterestPaid = 0;
  let monthlyInterestExpected = 0;

  state.loans.forEach(l => {
    const bal = Number(l.balance || 0);
    const loanRate = Number(l.interestRate ?? state.settings.interestRate) / 100;
    activeLoanBalance += bal;
    totalInterestPaid += Number(l.interestPaid || 0);
    monthlyInterestExpected += bal * loanRate;
  });

  const baseCash = Number(state.settings.baseCash || 0);
  let totalMovementsIn = 0;
  let totalMovementsOut = 0;
  (state.movements || []).forEach(mv => {
    const amt = Number(mv.amount || 0);
    if (mv.direction === 'out') totalMovementsOut += amt;
    else totalMovementsIn += amt;
  });
  const netMovements = totalMovementsIn - totalMovementsOut;

  const totalCapital = baseCash + totalRaffleCollected + totalInterestPaid + netMovements;
  const maxLoanAllowedFromCapital = Math.max(0, totalCapital) * ((state.settings.maxLoanRatio || 80) / 100);
  const availableCapitalForLoans = Math.max(0, maxLoanAllowedFromCapital - activeLoanBalance);
  const unallocatedCapital = totalCapital - activeLoanBalance;

  return {
    baseCash,
    totalRaffleCollected,
    totalRafflePending,
    totalMovementsIn,
    totalMovementsOut,
    netMovements,
    activeLoanBalance,
    totalInterestPaid,
    monthlyInterestExpected,
    totalCapital,
    maxLoanAllowedFromCapital,
    availableCapitalForLoans,
    unallocatedCapital
  };
}

function getMemberRaffleStats(memberId) {
  let pendingMoney = 0;
  let paidMoney = 0;
  state.raffles.forEach(r => {
    Object.values(r.picks || {}).forEach(p => {
      if (p.memberId === memberId) {
        if (p.paid) paidMoney += r.price;
        else pendingMoney += r.price;
      }
    });
  });
  return { pendingMoney, paidMoney };
}

function getMemberLoanStats(memberId) {
  let activeBalance = 0;
  let monthlyInterest = 0;
  let interestPaid = 0;
  let count = 0;

  state.loans.forEach(l => {
    if (l.sponsorMemberId === memberId) {
      const bal = Number(l.balance || 0);
      const lRate = Number(l.interestRate ?? state.settings.interestRate) / 100;
      activeBalance += bal;
      monthlyInterest += bal * lRate;
      interestPaid += Number(l.interestPaid || 0);
      if (bal > 0) count++;
    }
  });
  return { activeBalance, monthlyInterest, interestPaid, count };
}

function renderAll() {
  const fin = computeFinancials();
  const activeRaffle = getActiveRaffle();

  // Control de botones "Nueva Rifa" según exista una activa o no
  const topBtn = document.getElementById('topNewRaffleBtn');
  const secBtn = document.getElementById('secRifasNewBtn');
  const ruleBanner = document.getElementById('raffleRuleBanner');

  if (activeRaffle) {
    topBtn.disabled = true;
    topBtn.title = 'Cierra primero la rifa activa antes de crear una nueva';
    secBtn.disabled = true;
    ruleBanner.className = 'alert-box alert-warn';
    ruleBanner.innerHTML = `🔒 Actualmente está habilitada la rifa <strong>"${escapeHtml(activeRaffle.name)}"</strong>. Para crear una nueva rifa, primero debes cerrar o terminar la rifa activa.`;
  } else {
    topBtn.disabled = false;
    topBtn.title = 'Crear una nueva rifa';
    secBtn.disabled = false;
    ruleBanner.className = 'alert-box alert-ok';
    ruleBanner.innerHTML = `✓ No hay ninguna rifa activa en curso. Puedes crear una nueva rifa ahora mismo.`;
  }

  const raffleStats = state.raffles.map(r => {
    const entries = Object.values(r.picks || {});
    const assigned = entries.length;
    const paid = entries.filter(x => x.paid).length;
    const missing = 100 - assigned;
    const collected = paid * r.price;
    const pending = (assigned - paid) * r.price;
    return { ...r, assigned, paid, missing, collected, pending };
  });

  // 1. KPIs Resumen General
  document.getElementById('kpiContainer').innerHTML = `
    <div class="kpi-card mint">
      <div class="kpi-title">Capital Total del Fondo</div>
      <div class="kpi-value" style="color:var(--primary)">${formatMoney(fin.totalCapital)}</div>
      <div class="kpi-sub">Disponible p/ prestar: ${formatMoney(fin.availableCapitalForLoans)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-title">Cartera Prestada Activa</div>
      <div class="kpi-value">${formatMoney(fin.activeLoanBalance)}</div>
      <div class="kpi-sub">Capital libre sin prestar: ${formatMoney(fin.unallocatedCapital)}</div>
    </div>
    <div class="kpi-card peach">
      <div class="kpi-title">Por Cobrar en Boletas</div>
      <div class="kpi-value">${formatMoney(fin.totalRafflePending)}</div>
      <div class="kpi-sub">Recaudado total rifas: ${formatMoney(fin.totalRaffleCollected)}</div>
    </div>
    <div class="kpi-card rose">
      <div class="kpi-title">Interés Mensual Proyectado</div>
      <div class="kpi-value">${formatMoney(fin.monthlyInterestExpected)}</div>
      <div class="kpi-sub">Intereses cobrados hist.: ${formatMoney(fin.totalInterestPaid)}</div>
    </div>
  `;

  // 2. Resumen Rifa Activa en Sección 1
  const actionArea = document.getElementById('summaryRaffleActionArea');
  if (activeRaffle) {
    const actStat = raffleStats.find(x => x.id === activeRaffle.id);
    actionArea.innerHTML = `
      <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
        <button class="btn btn-outline btn-sm" onclick="openRaffleDetailModal('${escapeHtml(activeRaffle.id)}')">👥 Ver Detalle / Deudores</button>
        <button class="btn btn-warn btn-sm" onclick="closeActiveRaffle('${escapeHtml(activeRaffle.id)}')">Cerrar / Terminar Rifa Activa</button>
      </div>
    `;
    document.getElementById('activeRaffleSummaryBody').innerHTML = `
      <tr>
        <td class="font-bold">${escapeHtml(actStat.name)}</td>
        <td><span class="badge badge-ok">Activa</span></td>
        <td class="text-right">${formatMoney(actStat.price)}</td>
        <td class="text-right font-bold">${actStat.assigned} / 100</td>
        <td class="text-right" style="color:var(--primary); font-weight:700;">${actStat.missing} libres</td>
        <td class="text-right">${actStat.paid}</td>
        <td class="text-right font-bold" style="color:var(--status-green-text)">${formatMoney(actStat.collected)}</td>
        <td class="text-right font-bold" style="color:var(--status-orange-text)">${formatMoney(actStat.pending)}</td>
      </tr>
    `;
  } else {
    actionArea.innerHTML = `<button class="btn btn-primary btn-sm" onclick="tryOpenNewRaffleModal()">+ Crear Nueva Rifa</button>`;
    document.getElementById('activeRaffleSummaryBody').innerHTML = `
      <tr><td colspan="8" class="empty-row">No hay ninguna rifa activa en este momento. Crea una nueva rifa para habilitar el talonario.</td></tr>
    `;
  }

  // 3. Consolidado por Miembro Responsable (enumerado + filtro de deudas)
  const summaryDebtFilter = document.getElementById('filterSummaryDebt')?.value || 'all';
  const summaryMembers = state.members
    .map((m, idx) => ({ ...m, memberNumber: idx + 1, rStats: getMemberRaffleStats(m.id), lStats: getMemberLoanStats(m.id) }))
    .filter(m => {
      if (summaryDebtFilter === 'debt') return m.rStats.pendingMoney > 0 || m.lStats.activeBalance > 0;
      if (summaryDebtFilter === 'raffle_debt') return m.rStats.pendingMoney > 0;
      if (summaryDebtFilter === 'loan_debt') return m.lStats.activeBalance > 0;
      return true;
    });

  document.getElementById('summaryAlertsBody').innerHTML = summaryMembers.length
    ? summaryMembers.map(m => {
      const totalDue = m.rStats.pendingMoney + m.lStats.activeBalance + m.lStats.monthlyInterest;
      return `
        <tr>
          <td class="font-bold" style="color:var(--muted);">${m.memberNumber}</td>
          <td class="font-bold">${escapeHtml(m.name)}</td>
          <td class="text-right" style="color:${m.rStats.pendingMoney > 0 ? 'var(--status-orange-text)' : 'inherit'}; font-weight:${m.rStats.pendingMoney > 0 ? '700' : '400'};">${formatMoney(m.rStats.pendingMoney)}</td>
          <td class="text-right">${formatMoney(m.lStats.activeBalance)} <small style="color:var(--muted)">(${m.lStats.count} act.)</small></td>
          <td class="text-right">${formatMoney(m.lStats.monthlyInterest)}</td>
          <td class="text-right font-bold">${formatMoney(totalDue)}</td>
        </tr>
      `;
    }).join('')
    : `<tr><td colspan="6" class="empty-row">${state.members.length ? 'No hay miembros que coincidan con este filtro.' : 'No hay miembros registrados aún. Agrégalos en la pestaña "Miembros".'}</td></tr>`;

  // 4. Tabla Detallada de Miembros (enumerada conservando índice real + filtro de deudas)
  const query = (document.getElementById('searchMember')?.value || '').toLowerCase();
  const memberDebtFilter = document.getElementById('filterMemberDebt')?.value || 'all';
  const indexedMembers = state.members
    .map((m, idx) => ({ ...m, memberNumber: idx + 1, rStats: getMemberRaffleStats(m.id), lStats: getMemberLoanStats(m.id) }))
    .filter(m => {
      if (query && !m.name.toLowerCase().includes(query) && String(m.memberNumber) !== query.trim()) {
        return false;
      }
      if (memberDebtFilter === 'any_debt') return m.rStats.pendingMoney > 0 || m.lStats.activeBalance > 0;
      if (memberDebtFilter === 'raffle_debt') return m.rStats.pendingMoney > 0;
      if (memberDebtFilter === 'loan_debt') return m.lStats.activeBalance > 0;
      if (memberDebtFilter === 'clean') return m.rStats.pendingMoney === 0 && m.lStats.activeBalance === 0;
      return true;
    });

  const titleEl = document.getElementById('membersSectionTitle');
  if (titleEl) {
    titleEl.textContent = indexedMembers.length === state.members.length
      ? `Registro Detallado por Miembro (${state.members.length})`
      : `Registro Detallado por Miembro (${indexedMembers.length} de ${state.members.length})`;
  }

  document.getElementById('membersTableBody').innerHTML = indexedMembers.length
    ? indexedMembers.map(m => {
      const rStats = getMemberRaffleStats(m.id);
      const lStats = getMemberLoanStats(m.id);

      const memberRaffles = state.raffles.map(r => {
        const myNums = Object.entries(r.picks || {})
          .filter(([_, data]) => data.memberId === m.id)
          .sort((a, b) => a[0].localeCompare(b[0]));
        const paidCount = myNums.filter(([_, d]) => d.paid).length;
        const unpaidCount = myNums.length - paidCount;
        return { raffle: r, myNums, paidCount, unpaidCount };
      }).filter(x => x.myNums.length > 0);

      const activeEntry = memberRaffles.find(x => x.raffle.status === 'active');
      const closedPendingEntries = memberRaffles.filter(x => x.raffle.status === 'closed' && x.unpaidCount > 0);
      const closedPendingTickets = closedPendingEntries.reduce((s, x) => s + x.unpaidCount, 0);

      let raffleSummaryHtml = '';
      if (activeEntry) {
        const maxInline = 4;
        const visiblePills = activeEntry.myNums.slice(0, maxInline).map(([num, d]) =>
          `<span class="num-pill ${d.paid ? 'paid' : 'unpaid'}" title="${d.paid ? 'Pagada' : 'Pendiente'}">#${escapeHtml(num)}</span>`
        ).join('');
        const extraCount = activeEntry.myNums.length - maxInline;
        const extraPill = extraCount > 0 ? `<span class="num-pill num-pill-more">+${extraCount}</span>` : '';
        raffleSummaryHtml += `
          <div class="compact-raffle-row">
            <span class="badge badge-ok" style="font-size:0.68rem;">Activa</span>
            <span class="compact-raffle-pills">${visiblePills}${extraPill}</span>
            <small style="color:var(--muted);">${activeEntry.paidCount}/${activeEntry.myNums.length}</small>
          </div>
        `;
      }

      if (closedPendingEntries.length > 0) {
        raffleSummaryHtml += `
          <div class="compact-raffle-row">
            <span class="badge badge-pending" style="font-size:0.7rem;">
              ${closedPendingEntries.length} rifa${closedPendingEntries.length === 1 ? '' : 's'} cerrada${closedPendingEntries.length === 1 ? '' : 's'} (${closedPendingTickets} pend.)
            </span>
          </div>
        `;
      }

      if (!raffleSummaryHtml) {
        raffleSummaryHtml = `<span style="color:var(--muted); font-size:0.82rem;">Sin boletas activas o pendientes</span>`;
      }

      if (memberRaffles.length > 0) {
        raffleSummaryHtml += `
          <div style="margin-top:0.3rem;">
            <button type="button" class="link-inline-btn" onclick="openMemberTicketsModal('${escapeHtml(m.id)}')">
              Ver detalle (${memberRaffles.length} rifa${memberRaffles.length === 1 ? '' : 's'}) →
            </button>
          </div>
        `;
      }

      const raffleChips = raffleSummaryHtml;

      return `
        <tr>
          <td class="font-bold" style="color:var(--primary);">${m.memberNumber}</td>
          <td>
            <div class="font-bold">${escapeHtml(m.name)}</div>
            <small style="color:var(--muted)">${escapeHtml(m.phone || '')}</small>
          </td>
          <td>${raffleChips}</td>
          <td class="text-right font-bold" style="color:${rStats.pendingMoney > 0 ? 'var(--status-orange-text)' : 'var(--status-green-text)'}">
            ${formatMoney(rStats.pendingMoney)}
          </td>
          <td class="text-right font-bold">${formatMoney(lStats.activeBalance)}</td>
          <td class="text-right" style="color:var(--primary); font-weight:700;">${formatMoney(lStats.monthlyInterest)}</td>
          <td class="text-right">${formatMoney(lStats.interestPaid)}</td>
          <td>
            <div style="display:flex; gap:0.35rem; flex-wrap:wrap;">
              <button class="btn btn-accent btn-sm" onclick="openActionModal('${escapeHtml(m.id)}')">Pagar Boletas</button>
              <button class="btn btn-outline btn-sm" onclick="openEditMemberModal('${escapeHtml(m.id)}')">Editar</button>
              <button class="btn btn-outline btn-sm" onclick="copyMemberRaffleLink('${escapeHtml(m.id)}', '${escapeHtml(m.name)}')" title="Copiar enlace directo a la rifa con este miembro preseleccionado">🔗 Link Rifa</button>
              <button class="btn btn-danger btn-sm" onclick="deleteMember('${escapeHtml(m.id)}')">Eliminar</button>
            </div>
          </td>
        </tr>
      `;
    }).join('')
    : `<tr><td colspan="8" class="empty-row">${state.members.length ? 'No se encontraron miembros con ese criterio.' : 'No hay miembros registrados aún. Haz clic en "+ Nuevo Miembro" para comenzar.'}</td></tr>`;

  // 5. SECCIÓN 4: CONTROL DE PRÉSTAMOS Y CAPITAL
  renderLoansSection(fin);

  // 6. Tabla de gestión e historial de rifas (Sección 5)
  document.getElementById('rafflesManageBody').innerHTML = raffleStats.length
    ? raffleStats.slice().reverse().map(r => {
      const isAct = r.status === 'active';
      const badge = isAct
        ? `<span class="badge badge-ok">Activa en Curso</span>`
        : `<span class="badge badge-closed">Cerrada ${r.closedAt ? '(' + escapeHtml(r.closedAt) + ')' : ''}</span>`;
      const actionBtn = isAct
        ? `<button class="btn btn-warn btn-sm" onclick="closeActiveRaffle('${escapeHtml(r.id)}')">Cerrar Rifa</button>`
        : `<button class="btn btn-danger btn-sm" onclick="deleteRaffle('${escapeHtml(r.id)}')">Eliminar</button>`;

      return `
        <tr>
          <td class="font-bold">${escapeHtml(r.name)}</td>
          <td>${badge}</td>
          <td class="text-right">${formatMoney(r.price)}</td>
          <td class="text-right">${r.assigned} / 100</td>
          <td class="text-right">${r.paid}</td>
          <td class="text-right font-bold" style="color:var(--status-green-text)">${formatMoney(r.collected)}</td>
          <td class="text-right font-bold" style="color:${r.pending > 0 ? 'var(--status-orange-text)' : 'var(--muted)'}">${formatMoney(r.pending)}</td>
          <td>
            <div style="display:flex; gap:0.35rem; flex-wrap:wrap;">
              <button class="btn btn-accent btn-sm" onclick="openRaffleDetailModal('${escapeHtml(r.id)}')">Ver Detalle</button>
              <button class="btn btn-outline btn-sm" onclick="openEditRaffleModal('${escapeHtml(r.id)}')">Editar</button>
              ${actionBtn}
            </div>
          </td>
        </tr>
      `;
    }).join('')
    : `<tr><td colspan="8" class="empty-row">No hay rifas registradas aún. Crea tu primera rifa para habilitar el talonario.</td></tr>`;

  // 7. SECCIÓN 6: INGRESOS Y EGRESOS (MOVIMIENTOS DE CAJA)
  renderMovementsSection(fin);

  // 8. Historial (con CRUD individual)
  document.getElementById('historyTableBody').innerHTML = state.history.length
    ? state.history.slice().reverse().map(h => `
      <tr>
        <td>${escapeHtml(h.date)}</td>
        <td class="font-bold">${escapeHtml(h.memberName)}</td>
        <td>${escapeHtml(h.type)}</td>
        <td class="text-right font-bold" style="color:${h.amount < 0 ? 'var(--status-red-text)' : 'inherit'}">${formatMoney(h.amount)}</td>
        <td>${escapeHtml(h.note || '-')}</td>
        <td>
          <div style="display:flex; gap:0.3rem; flex-wrap:wrap;">
            <button class="btn btn-outline btn-sm" onclick="openEditHistoryModal(${h.id})">Editar</button>
            <button class="btn btn-danger btn-sm" onclick="deleteHistoryEntry(${h.id})">Eliminar</button>
          </div>
        </td>
      </tr>
    `).join('')
    : `<tr><td colspan="6" class="empty-row">No hay movimientos registrados aún.</td></tr>`;

  syncBoardSelectors();
  renderBoard();

  // Si el modal de detalle de rifa está abierto, actualizarlo en vivo
  if (document.getElementById('raffleDetailModal')?.classList.contains('open')) {
    renderRaffleDetailModal();
  }
  if (document.getElementById('memberTicketsModal')?.classList.contains('open')) {
    renderMemberTicketsModal();
  }
}

// --- DETALLE DE BOLETAS POR MIEMBRO ---
function openMemberTicketsModal(memberId) {
  const member = state.members.find(m => m.id === memberId);
  if (!member) return;
  document.getElementById('mtMemberId').value = member.id;
  document.getElementById('mtFilter').value = 'pending_or_active';
  renderMemberTicketsModal();
  openModal('memberTicketsModal');
}

function renderMemberTicketsModal() {
  const memberId = document.getElementById('mtMemberId').value;
  const member = state.members.find(m => m.id === memberId);
  if (!member) return;

  const filter = document.getElementById('mtFilter').value;
  const allEntries = state.raffles.slice().reverse().map(r => {
    const myNums = Object.entries(r.picks || {})
      .filter(([_, d]) => d.memberId === member.id)
      .sort((a, b) => a[0].localeCompare(b[0]));
    const paidCount = myNums.filter(([_, d]) => d.paid).length;
    const unpaidCount = myNums.length - paidCount;
    return { raffle: r, myNums, paidCount, unpaidCount, pendingMoney: unpaidCount * r.price };
  }).filter(x => x.myNums.length > 0);

  const totalPending = allEntries.reduce((s, x) => s + x.pendingMoney, 0);
  const totalTickets = allEntries.reduce((s, x) => s + x.myNums.length, 0);

  document.getElementById('mtTitle').textContent = `Boletas de ${member.name}`;
  const bar = document.getElementById('mtSummaryBar');
  bar.className = totalPending > 0 ? 'alert-box alert-warn' : 'alert-box alert-ok';
  bar.innerHTML = `
    Participaciones: <strong>${allEntries.length} rifa${allEntries.length === 1 ? '' : 's'}</strong> (${totalTickets} boletas) &nbsp;|&nbsp;
    Saldo pendiente total: <strong>${formatMoney(totalPending)}</strong>
  `;

  const visible = allEntries.filter(x => {
    if (filter === 'pending_or_active') return x.raffle.status === 'active' || x.unpaidCount > 0;
    return true;
  });

  document.getElementById('mtCountLabel').textContent = `Mostrando ${visible.length} de ${allEntries.length} rifa(s)`;

  document.getElementById('mtListContainer').innerHTML = visible.length
    ? visible.map(x => {
      const pills = x.myNums.map(([num, d]) =>
        `<span class="num-pill ${d.paid ? 'paid' : 'unpaid'}" style="cursor:pointer;" onclick="toggleTicketFromModal('${escapeHtml(x.raffle.id)}', '${escapeHtml(num)}')" title="Clic para cambiar a ${d.paid ? 'Pendiente' : 'Pagada'}">#${escapeHtml(num)}</span>`
      ).join('');
      const badge = x.raffle.status === 'active'
        ? `<span class="badge badge-ok" style="font-size:0.68rem;">Activa</span>`
        : `<span class="badge badge-closed" style="font-size:0.68rem;">Cerrada</span>`;
      const payBtn = x.unpaidCount > 0
        ? `<button class="btn btn-accent btn-sm" onclick="openActionModalForRaffle('${escapeHtml(member.id)}', '${escapeHtml(x.raffle.id)}')">Pagar (${formatMoney(x.pendingMoney)})</button>`
        : `<span class="badge badge-ok">Al día</span>`;

      return `
        <div class="raffle-chip" style="margin-bottom:0;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.4rem; margin-bottom:0.35rem;">
            <div>
              <strong>${escapeHtml(x.raffle.name)}</strong> (${formatMoney(x.raffle.price)}) ${badge}
              <small style="color:var(--muted); margin-left:0.3rem;">${x.paidCount}/${x.myNums.length} pagadas</small>
            </div>
            <div>${payBtn}</div>
          </div>
          <div>${pills}</div>
        </div>
      `;
    }).join('')
    : `<div class="empty-row">No hay rifas en este filtro.</div>`;
}

async function toggleTicketFromModal(raffleId, code) {
  try {
    const data = await apiRequest(`/api/raffles/${encodeURIComponent(raffleId)}/picks/${encodeURIComponent(code)}`, {
      method: 'PATCH'
    });
    applyState(data);
    showToast(`Estado de boleta #${code} actualizado.`);
  } catch (err) {
    alert(err.message);
  }
}

// --- PAGO GRUPAL (UNA TRANSFERENCIA PARA VARIAS PERSONAS) ---
let batchPayQuantities = new Map();

function openBatchPayModal() {
  const rafflesWithDebt = state.raffles.slice().reverse().filter(r =>
    Object.values(r.picks || {}).some(p => !p.paid)
  );
  if (!rafflesWithDebt.length) {
    return alert('No hay boletas pendientes de pago en ninguna rifa.');
  }

  batchPayQuantities.clear();
  const rSel = document.getElementById('bpRaffleId');
  rSel.innerHTML = rafflesWithDebt.map(r =>
    `<option value="${escapeHtml(r.id)}">${escapeHtml(r.name)} (${formatMoney(r.price)} c/u)${r.status === 'closed' ? ' [Cerrada]' : ''}</option>`
  ).join('');
  document.getElementById('bpSearch').value = '';
  document.getElementById('bpNote').value = '';
  renderBatchPayList();
  openModal('batchPayModal');
}

function renderBatchPayList() {
  const raffleId = document.getElementById('bpRaffleId').value;
  const raffle = state.raffles.find(r => r.id === raffleId);
  const q = (document.getElementById('bpSearch')?.value || '').toLowerCase();
  const tbody = document.getElementById('bpTableBody');

  if (!raffle) {
    tbody.innerHTML = `<tr><td colspan="4" class="empty-row">Selecciona una rifa.</td></tr>`;
    updateBatchPayTotals();
    return;
  }

  const debtors = getRaffleParticipants(raffle).filter(d => d.unpaidCount > 0);
  const filtered = debtors.filter(d => !q || d.name.toLowerCase().includes(q));

  tbody.innerHTML = filtered.length
    ? filtered.map(d => {
      const qty = Math.min(d.unpaidCount, Math.max(0, batchPayQuantities.get(d.memberId) || 0));
      const checked = qty > 0;
      const unpaidNums = d.picks.filter(p => !p.paid).map(p => '#' + p.code).join(', ');
      const sub = qty * raffle.price;

      return `
        <tr data-bp-member="${escapeHtml(d.memberId)}">
          <td>
            <input type="checkbox" class="bp-chk" ${checked ? 'checked' : ''} onchange="toggleBatchMember('${escapeHtml(d.memberId)}', ${d.unpaidCount}, this.checked)">
          </td>
          <td>
            <div class="font-bold">${escapeHtml(d.name)}</div>
            <small style="color:var(--muted);">${d.unpaidCount} pend.: ${escapeHtml(unpaidNums)}</small>
          </td>
          <td>
            <div style="display:flex; align-items:center; gap:0.3rem;">
              <input type="number" class="bp-qty" min="0" max="${d.unpaidCount}" step="1" value="${qty}"
                oninput="setBatchMemberQty('${escapeHtml(d.memberId)}', ${d.unpaidCount}, this.value, this)"
                style="width:68px; text-align:center;">
              <span style="font-size:0.76rem; color:var(--muted);">/ ${d.unpaidCount}</span>
            </div>
          </td>
          <td class="text-right font-bold bp-sub" style="color:${sub > 0 ? 'var(--status-green-text)' : 'var(--muted)'};">
            ${formatMoney(sub)}
          </td>
        </tr>
      `;
    }).join('')
    : `<tr><td colspan="4" class="empty-row">No hay deudores que coincidan con la búsqueda.</td></tr>`;

  updateBatchPayTotals();
}

function toggleBatchMember(memberId, maxCount, isChecked) {
  batchPayQuantities.set(memberId, isChecked ? maxCount : 0);
  renderBatchPayList();
}

function setBatchMemberQty(memberId, maxCount, rawVal, inputEl) {
  const num = Math.min(maxCount, Math.max(0, parseInt(rawVal, 10) || 0));
  batchPayQuantities.set(memberId, num);
  const row = inputEl?.closest('tr');
  if (row) {
    const chk = row.querySelector('.bp-chk');
    if (chk) chk.checked = num > 0;
    const raffle = state.raffles.find(r => r.id === document.getElementById('bpRaffleId').value);
    const sub = num * (raffle ? raffle.price : 0);
    const subEl = row.querySelector('.bp-sub');
    if (subEl) {
      subEl.textContent = formatMoney(sub);
      subEl.style.color = sub > 0 ? 'var(--status-green-text)' : 'var(--muted)';
    }
  }
  updateBatchPayTotals();
}

function updateBatchPayTotals() {
  const raffleId = document.getElementById('bpRaffleId').value;
  const raffle = state.raffles.find(r => r.id === raffleId);
  const price = raffle ? raffle.price : 0;

  let peopleCount = 0;
  let ticketsCount = 0;
  for (const qty of batchPayQuantities.values()) {
    if (qty > 0) {
      peopleCount++;
      ticketsCount += qty;
    }
  }
  const grandTotal = ticketsCount * price;

  document.getElementById('bpSummaryCounts').textContent =
    `${peopleCount} persona${peopleCount === 1 ? '' : 's'} · ${ticketsCount} boleta${ticketsCount === 1 ? '' : 's'}`;
  document.getElementById('bpGrandTotal').textContent = formatMoney(grandTotal);

  const btn = document.getElementById('bpSubmitBtn');
  btn.disabled = ticketsCount === 0;
  btn.textContent = `Confirmar Pago Grupal (${formatMoney(grandTotal)})`;
}

async function submitBatchPay(e) {
  e.preventDefault();
  const raffleId = document.getElementById('bpRaffleId').value;
  const note = document.getElementById('bpNote').value.trim();
  const items = [];
  for (const [memberId, count] of batchPayQuantities.entries()) {
    if (count > 0) items.push({ memberId, count });
  }
  if (!raffleId || !items.length) return;

  try {
    const data = await apiRequest(`/api/raffles/${encodeURIComponent(raffleId)}/pay-batch`, {
      method: 'POST',
      body: JSON.stringify({ items, note })
    });
    batchPayQuantities.clear();
    closeModal('batchPayModal');
    applyState(data);
    showToast('Pago grupal registrado correctamente.');
  } catch (err) {
    alert(err.message);
  }
}

// --- DETALLE DE RIFA Y DEUDORES ---
function openRaffleDetailModal(raffleId) {
  const raffle = state.raffles.find(r => r.id === raffleId);
  if (!raffle) return;
  document.getElementById('rdRaffleId').value = raffle.id;
  document.getElementById('rdFilter').value = 'debtors';
  renderRaffleDetailModal();
  openModal('raffleDetailModal');
}

function getRaffleParticipants(raffle) {
  const byMember = new Map();
  for (const [code, pick] of Object.entries(raffle.picks || {})) {
    if (!byMember.has(pick.memberId)) {
      byMember.set(pick.memberId, []);
    }
    byMember.get(pick.memberId).push({ code, paid: Boolean(pick.paid) });
  }

  const rows = [];
  for (const [memberId, picks] of byMember.entries()) {
    picks.sort((a, b) => a.code.localeCompare(b.code));
    const member = state.members.find(m => m.id === memberId);
    const paidCount = picks.filter(p => p.paid).length;
    const unpaidCount = picks.length - paidCount;
    rows.push({
      memberId,
      name: member ? member.name : 'Miembro eliminado',
      phone: member ? (member.phone || '') : '',
      picks,
      totalCount: picks.length,
      paidCount,
      unpaidCount,
      debtAmount: unpaidCount * raffle.price
    });
  }

  // Ordenar: primero los que más deben, luego alfabéticamente
  rows.sort((a, b) => (b.debtAmount - a.debtAmount) || a.name.localeCompare(b.name));
  return rows;
}

function renderRaffleDetailModal() {
  const raffleId = document.getElementById('rdRaffleId').value;
  const raffle = state.raffles.find(r => r.id === raffleId);
  if (!raffle) return;

  const allRows = getRaffleParticipants(raffle);
  const totalAssigned = allRows.reduce((s, r) => s + r.totalCount, 0);
  const totalPaid = allRows.reduce((s, r) => s + r.paidCount, 0);
  const totalUnpaid = totalAssigned - totalPaid;
  const collected = totalPaid * raffle.price;
  const pending = totalUnpaid * raffle.price;
  const debtorsCount = allRows.filter(r => r.unpaidCount > 0).length;

  document.getElementById('rdTitle').textContent = `Detalle: ${raffle.name} (${raffle.status === 'active' ? 'Activa' : 'Cerrada'})`;
  const statsBar = document.getElementById('rdStatsBar');
  statsBar.className = pending > 0 ? 'alert-box alert-warn' : 'alert-box alert-ok';
  statsBar.innerHTML = `
    Boleta: <strong>${formatMoney(raffle.price)}</strong> &nbsp;|&nbsp;
    Escogidos: <strong>${totalAssigned}/100</strong> &nbsp;|&nbsp;
    Recaudado: <strong>${formatMoney(collected)}</strong> &nbsp;|&nbsp;
    Por cobrar: <strong>${formatMoney(pending)}</strong> (${debtorsCount} deudor${debtorsCount === 1 ? '' : 'es'})
  `;

  const filter = document.getElementById('rdFilter').value;
  const filtered = allRows.filter(r => {
    if (filter === 'debtors') return r.unpaidCount > 0;
    if (filter === 'paid') return r.unpaidCount === 0;
    return true;
  });

  document.getElementById('rdCountLabel').textContent = `Mostrando ${filtered.length} de ${allRows.length} participante(s)`;

  document.getElementById('rdTableBody').innerHTML = filtered.length
    ? filtered.map(r => {
      const pills = r.picks.map(p =>
        `<span class="num-pill ${p.paid ? 'paid' : 'unpaid'}" title="${p.paid ? 'Pagada' : 'Pendiente'}">#${escapeHtml(p.code)}</span>`
      ).join('');
      const payBtn = r.unpaidCount > 0
        ? `<button class="btn btn-accent btn-sm" onclick="openActionModalForRaffle('${escapeHtml(r.memberId)}', '${escapeHtml(raffle.id)}')">Pagar</button>`
        : `<span class="badge badge-ok">Al día</span>`;

      return `
        <tr>
          <td>
            <div class="font-bold">${escapeHtml(r.name)}</div>
            ${r.phone ? `<small style="color:var(--muted)">${escapeHtml(r.phone)}</small>` : ''}
          </td>
          <td>${pills}</td>
          <td class="text-right">${r.paidCount} / ${r.totalCount}</td>
          <td class="text-right font-bold" style="color:${r.debtAmount > 0 ? 'var(--status-orange-text)' : 'var(--status-green-text)'}">
            ${formatMoney(r.debtAmount)}
          </td>
          <td>${payBtn}</td>
        </tr>
      `;
    }).join('')
    : `<tr><td colspan="5" class="empty-row">${allRows.length ? 'No hay participantes en este filtro.' : 'Aún no hay boletas escogidas en esta rifa.'}</td></tr>`;
}

function openActionModalForRaffle(memberId, raffleId) {
  openActionModal(memberId);
  const rSelect = document.getElementById('actRaffleId');
  if (rSelect && Array.from(rSelect.options).some(o => o.value === raffleId)) {
    rSelect.value = raffleId;
    updateActionHint();
  }
}

function copyRaffleDebtors() {
  const raffleId = document.getElementById('rdRaffleId').value;
  const raffle = state.raffles.find(r => r.id === raffleId);
  if (!raffle) return;
  const debtors = getRaffleParticipants(raffle).filter(r => r.unpaidCount > 0);
  if (!debtors.length) {
    return showToast('¡No hay deudores en esta rifa!');
  }
  const lines = debtors.map((d, i) => {
    const unpaidNums = d.picks.filter(p => !p.paid).map(p => '#' + p.code).join(', ');
    return `${i + 1}. ${d.name}: ${formatMoney(d.debtAmount)} (${d.unpaidCount} bol.: ${unpaidNums})`;
  });
  const totalDebt = debtors.reduce((s, d) => s + d.debtAmount, 0);
  const text = `Pendientes por pagar — ${raffle.name} (${formatMoney(raffle.price)} c/u):\n` +
    lines.join('\n') +
    `\nTotal por cobrar: ${formatMoney(totalDebt)}`;
  copyText(text, 'Lista de deudores copiada al portapapeles.');
}

// --- CONTROL DE RIFA ÚNICA ACTIVA ---
function tryOpenNewRaffleModal() {
  const active = getActiveRaffle();
  if (active) {
    return alert(`Ya existe una rifa activa ("${active.name}").\n\nDebes cerrar o terminar la rifa actual antes de poder crear una nueva.`);
  }
  document.getElementById('rEditId').value = '';
  document.getElementById('rName').value = '';
  document.getElementById('rPrice').value = '';
  document.getElementById('raffleModalTitle').textContent = 'Crear Nueva Rifa Activa (Números 00 al 99)';
  document.getElementById('raffleModalHint').style.display = 'block';
  document.getElementById('raffleSubmitBtn').textContent = 'Iniciar Rifa Activa';
  openModal('raffleModal');
}

function openEditRaffleModal(id) {
  const raffle = state.raffles.find(r => r.id === id);
  if (!raffle) return;
  document.getElementById('rEditId').value = raffle.id;
  document.getElementById('rName').value = raffle.name;
  document.getElementById('rPrice').value = raffle.price;
  document.getElementById('raffleModalTitle').textContent = 'Editar Rifa';
  document.getElementById('raffleModalHint').style.display = 'none';
  document.getElementById('raffleSubmitBtn').textContent = 'Guardar Cambios';
  openModal('raffleModal');
}

async function saveRaffleForm(e) {
  e.preventDefault();
  const editId = document.getElementById('rEditId').value;
  const name = document.getElementById('rName').value.trim();
  const price = parseFloat(document.getElementById('rPrice').value) || 0;
  if (!name || price <= 0) return;

  try {
    let data;
    if (editId) {
      data = await apiRequest(`/api/raffles/${encodeURIComponent(editId)}`, {
        method: 'PUT',
        body: JSON.stringify({ name, price })
      });
      showToast('Rifa actualizada.');
    } else {
      if (getActiveRaffle()) {
        closeModal('raffleModal');
        return alert('Ya hay una rifa activa en curso. Ciérrala primero.');
      }
      data = await apiRequest('/api/raffles', {
        method: 'POST',
        body: JSON.stringify({ name, price })
      });
      tempSelectedNumbers.clear();
    }
    e.target.reset();
    closeModal('raffleModal');
    applyState(data);
  } catch (err) {
    alert(err.message);
  }
}

async function closeActiveRaffle(id) {
  const raffle = state.raffles.find(r => r.id === id);
  if (!raffle || raffle.status !== 'active') return;

  const entries = Object.values(raffle.picks || {});
  const assigned = entries.length;
  const paid = entries.filter(x => x.paid).length;
  const unpaid = assigned - paid;
  const collected = paid * raffle.price;
  const pendingMoney = unpaid * raffle.price;

  const msg = `¿Confirmas CERRAR y TERMINAR la rifa "${raffle.name}"?\n\n` +
    `• Números escogidos: ${assigned} de 100\n` +
    `• Boletas pagadas: ${paid} (${formatMoney(collected)})\n` +
    `• Boletas pendientes de pago: ${unpaid} (${formatMoney(pendingMoney)})\n\n` +
    `Al cerrarla, no se podrán escoger más números en esta rifa y quedará habilitada la creación de la siguiente rifa.`;

  if (!confirm(msg)) return;

  try {
    const data = await apiRequest(`/api/raffles/${encodeURIComponent(id)}/close`, { method: 'POST' });
    tempSelectedNumbers.clear();
    applyState(data);
  } catch (err) {
    alert(err.message);
  }
}

async function deleteRaffle(id) {
  const r = state.raffles.find(x => x.id === id);
  if (!r) return;
  if (r.status === 'active') return alert('No puedes eliminar una rifa activa directamente; primero debes cerrarla.');
  if (!confirm(`¿Eliminar "${r.name}" del historial? Esto descontará su recaudo del Capital Total.`)) return;

  try {
    const data = await apiRequest(`/api/raffles/${encodeURIComponent(id)}`, { method: 'DELETE' });
    applyState(data);
  } catch (err) {
    alert(err.message);
  }
}

// --- LÓGICA DEL TALONARIO 00 AL 99 (SOLO RIFA ACTIVA) ---
function syncBoardSelectors() {
  const mSel = document.getElementById('boardMemberSelect');
  const prevM = mSel.value;
  if (state.members.length === 0) {
    mSel.innerHTML = `<option value="">-- Primero registra un miembro --</option>`;
    return;
  }
  mSel.innerHTML = state.members.map((m, idx) =>
    `<option value="${escapeHtml(m.id)}">${idx + 1}. ${escapeHtml(m.name)}</option>`
  ).join('');
  if (state.members.some(m => m.id === prevM)) mSel.value = prevM;
}

function renderBoard() {
  const raffle = getActiveRaffle();
  const infoBanner = document.getElementById('boardActiveRaffleInfo');
  const wrapper = document.getElementById('boardInteractiveWrapper');
  const jpgBtn = document.getElementById('downloadJpgBtn');
  const grid = document.getElementById('numberGrid');
  const missingList = document.getElementById('missingNumbersList');
  const missingHeader = document.getElementById('missingHeader');
  const confirmBtn = document.getElementById('confirmSelectionBtn');

  if (!raffle) {
    jpgBtn.disabled = true;
    wrapper.style.display = 'none';
    infoBanner.innerHTML = `
      <div>
        <strong style="color:var(--primary); font-size:1rem;">No hay ninguna rifa activa en este momento</strong>
        <p style="font-size:0.85rem; color:var(--muted);">Crea una nueva rifa para habilitar el talonario del 00 al 99.</p>
      </div>
      <button class="btn btn-primary" onclick="tryOpenNewRaffleModal()">+ Crear Nueva Rifa Activa</button>
    `;
    return;
  }

  jpgBtn.disabled = false;
  wrapper.style.display = 'block';

  const picks = raffle.picks || {};
  const takenCount = Object.keys(picks).length;
  const paidCount = Object.values(picks).filter(x => x.paid).length;

  infoBanner.innerHTML = `
    <div>
      <span class="badge badge-ok" style="margin-bottom:0.25rem;">RIFA ACTIVA EN CURSO</span>
      <h4 style="font-size:1.08rem; color:var(--text);">${escapeHtml(raffle.name)}</h4>
      <span style="font-size:0.84rem; color:var(--muted);">Valor por boleta: <strong>${formatMoney(raffle.price)}</strong> | Escogidos: <strong>${takenCount}/100</strong> | Pagados: <strong>${paidCount}</strong></span>
    </div>
    <button class="btn btn-warn btn-sm" onclick="closeActiveRaffle('${escapeHtml(raffle.id)}')">Cerrar / Terminar Rifa</button>
  `;

  let html = '';
  const missingNums = [];

  for (let i = 0; i < 100; i++) {
    const code = pad2(i);
    const taken = picks[code];

    if (taken) {
      const ownerName = getMemberName(taken.memberId);
      const statusClass = taken.paid ? 'taken-paid' : 'taken-unpaid';
      html += `
        <div class="num-cell ${statusClass}" onclick="openNumberDetail('${code}')" title="#${code} - ${escapeHtml(ownerName)} (${taken.paid ? 'Pagado' : 'Pendiente'})">
          <span class="n-code">${code}</span>
          <span class="n-owner">${escapeHtml(ownerName.split(' ')[0])}</span>
        </div>
      `;
    } else {
      missingNums.push(code);
      const isSelected = tempSelectedNumbers.has(code);
      html += `
        <div class="num-cell ${isSelected ? 'selected-now' : 'free'}" onclick="toggleSelectFreeNumber('${code}')">
          <span class="n-code">${code}</span>
          <span class="n-owner">${isSelected ? 'Elegido' : 'Libre'}</span>
        </div>
      `;
    }
  }

  grid.innerHTML = html;

  const totalCost = tempSelectedNumbers.size * raffle.price;
  confirmBtn.textContent = `Confirmar Selección (${tempSelectedNumbers.size} boletas = ${formatMoney(totalCost)})`;

  missingHeader.textContent = `Vista Administrador — Faltan ${missingNums.length} de 100 números por escoger en "${raffle.name}":`;
  missingList.innerHTML = missingNums.length
    ? missingNums.map(n => `<span class="missing-tag">${n}</span>`).join('')
    : `<span class="badge badge-ok">¡Talonario completo! Los 100 números ya fueron escogidos.</span>`;
}

function toggleSelectFreeNumber(code) {
  if (tempSelectedNumbers.has(code)) {
    tempSelectedNumbers.delete(code);
  } else {
    tempSelectedNumbers.add(code);
  }
  renderBoard();
}

async function confirmSelectedNumbers() {
  const raffle = getActiveRaffle();
  const mId = document.getElementById('boardMemberSelect').value;
  const member = state.members.find(m => m.id === mId);

  if (!raffle) return alert('No hay ninguna rifa activa.');
  if (!member) return alert('Primero registra y selecciona un miembro.');
  if (tempSelectedNumbers.size === 0) return alert('Haz clic en uno o más números libres del talonario para seleccionarlos.');

  const chosenList = Array.from(tempSelectedNumbers).sort();

  try {
    const data = await apiRequest(`/api/raffles/${encodeURIComponent(raffle.id)}/picks`, {
      method: 'POST',
      body: JSON.stringify({ memberId: mId, numbers: chosenList })
    });
    tempSelectedNumbers.clear();
    applyState(data);
  } catch (err) {
    alert(err.message);
    tempSelectedNumbers.clear();
    await loadState();
  }
}

// --- DESCARGAR IMAGEN JPG DEL TALONARIO DE LA RIFA ACTIVA ---
function downloadRaffleJPG() {
  const raffle = getActiveRaffle();
  if (!raffle) return alert('No hay una rifa activa para descargar.');

  const picks = raffle.picks || {};
  const canvas = document.createElement('canvas');
  const width = 900;
  const height = 1040;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#faf7fc';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#8e7aa6';
  ctx.fillRect(0, 0, width, 135);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(raffle.name.toUpperCase(), width / 2, 62);

  const takenCount = Object.keys(picks).length;
  const freeCount = 100 - takenCount;
  ctx.fillStyle = '#f2ecf9';
  ctx.font = '600 20px "Segoe UI", Arial, sans-serif';
  ctx.fillText(`Valor Boleta: ${formatMoney(raffle.price)}   |   Disponibles: ${freeCount} de 100`, width / 2, 104);

  const startX = 45;
  const startY = 165;
  const cols = 10;
  const gap = 10;
  const cellW = (width - startX * 2 - gap * (cols - 1)) / cols;
  const cellH = 72;

  for (let i = 0; i < 100; i++) {
    const code = pad2(i);
    const row = Math.floor(i / cols);
    const col = i % cols;
    const x = startX + col * (cellW + gap);
    const y = startY + row * (cellH + gap);
    const isTaken = Boolean(picks[code]);

    ctx.beginPath();
    ctx.roundRect(x, y, cellW, cellH, 10);

    if (isTaken) {
      ctx.fillStyle = '#ede7f3';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#cbbad9';
      ctx.stroke();

      ctx.fillStyle = '#9b8ea8';
      ctx.font = 'bold 26px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(code, x + cellW / 2, y + cellH / 2);

      ctx.strokeStyle = '#e07a5f';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x + 12, y + cellH - 14);
      ctx.lineTo(x + cellW - 12, y + 14);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(x + 12, y + 14);
      ctx.lineTo(x + cellW - 12, y + cellH - 14);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#84a59d';
      ctx.stroke();

      ctx.fillStyle = '#2d3748';
      ctx.font = 'bold 28px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(code, x + cellW / 2, y + cellH / 2);
    }
  }

  ctx.fillStyle = '#6d597a';
  ctx.font = '600 17px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('Números sin tachar están DISPONIBLES — ¡Escoge el tuyo!', width / 2, height - 24);

  const link = document.createElement('a');
  const safeName = raffle.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  link.download = `talonario-${safeName}.jpg`;
  link.href = canvas.toDataURL('image/jpeg', 0.95);
  link.click();
}

function openNumberDetail(code) {
  const raffle = getActiveRaffle();
  if (!raffle || !raffle.picks[code]) return;

  const pick = raffle.picks[code];
  const ownerName = getMemberName(pick.memberId);

  document.getElementById('numModalCode').value = code;
  document.getElementById('numModalTitle').textContent = `Boleta #${code} — ${raffle.name}`;
  document.getElementById('numModalInfo').innerHTML = `
    <strong>Valor Boleta:</strong> ${formatMoney(raffle.price)} &nbsp;|&nbsp;
    <strong>Responsable actual:</strong> ${escapeHtml(ownerName)}
  `;

  const memberSel = document.getElementById('numModalMemberId');
  memberSel.innerHTML = state.members.map((m, idx) =>
    `<option value="${escapeHtml(m.id)}">${idx + 1}. ${escapeHtml(m.name)}</option>`
  ).join('');
  memberSel.value = pick.memberId;

  document.getElementById('numModalPaid').value = pick.paid ? '1' : '0';
  openModal('numberDetailModal');
}

async function saveNumberDetail(e) {
  e.preventDefault();
  const raffle = getActiveRaffle();
  const code = document.getElementById('numModalCode').value;
  const memberId = document.getElementById('numModalMemberId').value;
  const paid = document.getElementById('numModalPaid').value === '1';
  if (!raffle || !raffle.picks[code] || !memberId) return;

  try {
    const data = await apiRequest(`/api/raffles/${encodeURIComponent(raffle.id)}/picks/${encodeURIComponent(code)}`, {
      method: 'PUT',
      body: JSON.stringify({ memberId, paid })
    });
    closeModal('numberDetailModal');
    applyState(data);
    showToast(`Boleta #${code} actualizada.`);
  } catch (err) {
    alert(err.message);
  }
}

async function releaseNumber() {
  const raffle = getActiveRaffle();
  const code = document.getElementById('numModalCode').value;
  if (!raffle || !raffle.picks[code]) return;

  if (!confirm(`¿Liberar el número #${code} para que quede disponible nuevamente?`)) return;

  try {
    const data = await apiRequest(`/api/raffles/${encodeURIComponent(raffle.id)}/picks/${encodeURIComponent(code)}`, {
      method: 'DELETE'
    });
    closeModal('numberDetailModal');
    applyState(data);
  } catch (err) {
    alert(err.message);
  }
}

function copyMissingNumbers() {
  const raffle = getActiveRaffle();
  if (!raffle) return;
  const picks = raffle.picks || {};
  const free = [];
  for (let i = 0; i < 100; i++) {
    const code = pad2(i);
    if (!picks[code]) free.push(code);
  }
  const text = `Números disponibles (${raffle.name} - ${formatMoney(raffle.price)}):\n${free.join(', ')}`;
  navigator.clipboard?.writeText(text);
  alert('Lista de números disponibles copiada al portapapeles.');
}

// --- RENDERIZADO SECCIÓN 4: CONTROL DE PRÉSTAMOS Y CAPITAL ---
function renderLoansSection(fin) {
  const usedPct = fin.maxLoanAllowedFromCapital > 0
    ? Math.min(100, Math.round((fin.activeLoanBalance / fin.maxLoanAllowedFromCapital) * 100))
    : 0;

  document.getElementById('loanCashKpiContainer').innerHTML = `
    <div class="kpi-card mint">
      <div class="kpi-title">Capital Total del Fondo</div>
      <div class="kpi-value" style="color:var(--primary)">${formatMoney(fin.totalCapital)}</div>
      <div class="kpi-sub">Base (${formatMoney(fin.baseCash)}) + Rifas + Int. + Mov. (${fin.netMovements >= 0 ? '+' : ''}${formatMoney(fin.netMovements)})</div>
    </div>
    <div class="kpi-card sky">
      <div class="kpi-title">Disponible del Capital p/ Prestar</div>
      <div class="kpi-value" style="color:${fin.availableCapitalForLoans > 0 ? 'var(--status-green-text)' : 'var(--status-red-text)'}">
        ${formatMoney(fin.availableCapitalForLoans)}
      </div>
      <div class="kpi-sub">Tope (${state.settings.maxLoanRatio}% del Capital): ${formatMoney(fin.maxLoanAllowedFromCapital)}</div>
    </div>
    <div class="kpi-card peach">
      <div class="kpi-title">Capital Prestado en Calle</div>
      <div class="kpi-value">${formatMoney(fin.activeLoanBalance)}</div>
      <div class="kpi-sub">Saldo sin prestar: ${formatMoney(fin.unallocatedCapital)}</div>
    </div>
    <div class="kpi-card rose">
      <div class="kpi-title">Renta Mensual por Intereses</div>
      <div class="kpi-value">${formatMoney(fin.monthlyInterestExpected)}</div>
      <div class="kpi-sub">Suma de tasas individuales activas</div>
    </div>
  `;

  document.getElementById('loanCapacityText').textContent =
    `${formatMoney(fin.activeLoanBalance)} de ${formatMoney(fin.maxLoanAllowedFromCapital)} (${usedPct}% del cupo)`;
  const bar = document.getElementById('loanCapacityBar');
  bar.style.width = usedPct + '%';
  bar.style.background = usedPct >= 90 ? '#ef4444' : (usedPct >= 70 ? '#f97316' : '#22c55e');

  const filterStatus = document.getElementById('filterLoanStatus')?.value || 'active';
  const loansList = state.loans.filter(l => filterStatus === 'all' ? true : l.balance > 0);

  document.getElementById('loansTableBody').innerHTML = loansList.length
    ? loansList.map(l => {
      const sponsorName = getMemberName(l.sponsorMemberId);
      const lRate = Number(l.interestRate ?? state.settings.interestRate);
      const monthlyInt = l.balance * (lRate / 100);
      const typeBadge = l.borrowerType === 'external'
        ? `<span class="badge badge-ext">Externo</span>`
        : `<span class="badge badge-ok">Miembro</span>`;

      return `
        <tr>
          <td>${escapeHtml(l.date)}</td>
          <td>
            <div class="font-bold">${escapeHtml(l.borrowerName)}</div>
            <small style="color:var(--muted)">CC: ${escapeHtml(l.borrowerDoc || '-')} | Tel: ${escapeHtml(l.borrowerPhone || '-')}</small>
          </td>
          <td>${typeBadge}</td>
          <td class="font-bold" style="color:var(--primary)">${escapeHtml(sponsorName)}</td>
          <td class="text-right">${formatMoney(l.initialAmount)}</td>
          <td class="text-right font-bold" style="color:${l.balance > 0 ? 'var(--status-orange-text)' : 'var(--status-green-text)'}">
            ${formatMoney(l.balance)}
          </td>
          <td class="text-right font-bold" style="color:var(--primary)">${lRate}%</td>
          <td class="text-right font-bold">${formatMoney(monthlyInt)}</td>
          <td class="text-right">${formatMoney(l.interestPaid)}</td>
          <td>
            <div style="display:flex; gap:0.35rem; flex-wrap:wrap;">
              <button class="btn btn-accent btn-sm" onclick="openLoanManageModal('${escapeHtml(l.id)}')">Gestionar / Pagar</button>
              <button class="btn btn-outline btn-sm" onclick="openEditLoanModal('${escapeHtml(l.id)}')">Editar</button>
            </div>
          </td>
        </tr>
      `;
    }).join('')
    : `<tr><td colspan="10" class="empty-row">No hay préstamos registrados en este filtro.</td></tr>`;
}

// --- FORMULARIO DE NUEVO / EDITAR PRÉSTAMO ---
function openNewLoanModal() {
  if (state.members.length === 0) return alert('Primero debes registrar al menos un miembro responsable.');
  const fin = computeFinancials();

  document.getElementById('loanEditId').value = '';
  document.getElementById('loanModalTitle').textContent = 'Formulario de Desembolso de Préstamo';
  document.getElementById('submitLoanBtn').textContent = 'Autorizar y Desembolsar';
  document.getElementById('bBalanceGroup').style.display = 'none';
  document.getElementById('bBalance').required = false;

  const sponsorSel = document.getElementById('loanSponsorId');
  sponsorSel.innerHTML = state.members.map((m, idx) => `<option value="${escapeHtml(m.id)}">${idx + 1}. ${escapeHtml(m.name)}</option>`).join('');

  document.getElementById('loanBorrowerType').value = 'member';
  document.getElementById('bDate').value = new Date().toISOString().slice(0, 10);
  document.getElementById('bAmount').value = '';
  document.getElementById('bInterestRate').value = state.settings.interestRate;
  document.getElementById('bNotes').value = '';
  document.getElementById('loanValidationMsg').textContent = '';

  const banner = document.getElementById('loanLimitBanner');
  banner.style.display = 'block';
  const topeText = state.settings.maxSingleLoan > 0 ? ` | Tope por préstamo: ${formatMoney(state.settings.maxSingleLoan)}` : '';
  banner.className = fin.availableCapitalForLoans > 0 ? 'alert-box alert-ok' : 'alert-box alert-err';
  banner.textContent = `Capital Total: ${formatMoney(fin.totalCapital)} | Cupo disponible para prestar (${state.settings.maxLoanRatio}%): ${formatMoney(fin.availableCapitalForLoans)}${topeText}`;

  onBorrowerTypeChange();
  openModal('newLoanModal');
}

function openEditLoanModal(loanId) {
  const loan = state.loans.find(l => l.id === loanId);
  if (!loan) return;

  document.getElementById('loanEditId').value = loan.id;
  document.getElementById('loanModalTitle').textContent = `Editar Préstamo: ${loan.borrowerName}`;
  document.getElementById('submitLoanBtn').textContent = 'Guardar Cambios';
  document.getElementById('loanLimitBanner').style.display = 'none';
  document.getElementById('loanValidationMsg').textContent = '';

  const sponsorSel = document.getElementById('loanSponsorId');
  sponsorSel.innerHTML = state.members.map((m, idx) => `<option value="${escapeHtml(m.id)}">${idx + 1}. ${escapeHtml(m.name)}</option>`).join('');
  sponsorSel.value = loan.sponsorMemberId;

  document.getElementById('loanBorrowerType').value = loan.borrowerType;
  document.getElementById('bFullName').value = loan.borrowerName;
  document.getElementById('bDocument').value = loan.borrowerDoc || '';
  document.getElementById('bPhone').value = loan.borrowerPhone || '';
  document.getElementById('bAddress').value = loan.borrowerAddress || '';
  document.getElementById('bAmount').value = loan.initialAmount;
  document.getElementById('bInterestRate').value = loan.interestRate;
  document.getElementById('bBalanceGroup').style.display = 'block';
  document.getElementById('bBalance').required = true;
  document.getElementById('bBalance').value = loan.balance;
  document.getElementById('bDate').value = loan.date;
  document.getElementById('bNotes').value = loan.notes || '';

  openModal('newLoanModal');
}

function onBorrowerTypeChange() {
  if (document.getElementById('loanEditId').value) return;
  const type = document.getElementById('loanBorrowerType').value;
  const sponsorId = document.getElementById('loanSponsorId').value;
  const sponsor = state.members.find(m => m.id === sponsorId);

  if (type === 'member' && sponsor) {
    document.getElementById('bFullName').value = sponsor.name;
    document.getElementById('bPhone').value = sponsor.phone || '';
    document.getElementById('bDocument').value = '';
    document.getElementById('bAddress').value = '';
  } else {
    document.getElementById('bFullName').value = '';
    document.getElementById('bDocument').value = '';
    document.getElementById('bPhone').value = '';
    document.getElementById('bAddress').value = '';
  }
}

function validateLoanAmountPreview() {
  const fin = computeFinancials();
  const amount = parseFloat(document.getElementById('bAmount').value) || 0;
  const customRate = parseFloat(document.getElementById('bInterestRate').value) || 0;
  const msg = document.getElementById('loanValidationMsg');
  const maxSingle = Number(state.settings.maxSingleLoan || 0);

  if (amount <= 0) {
    msg.textContent = '';
    return true;
  }
  if (amount > fin.unallocatedCapital) {
    msg.style.color = 'var(--status-red-text)';
    msg.textContent = `⚠️ El monto (${formatMoney(amount)}) supera el saldo sin prestar del Capital Total (${formatMoney(fin.unallocatedCapital)}).`;
    return false;
  }
  if (amount > fin.availableCapitalForLoans) {
    msg.style.color = 'var(--status-orange-text)';
    msg.textContent = `⚠️ Supera el límite configurado sobre el Capital Total (${state.settings.maxLoanRatio}% = máx. ${formatMoney(fin.availableCapitalForLoans)} disponibles).`;
    return false;
  }
  if (maxSingle > 0 && amount > maxSingle) {
    msg.style.color = 'var(--status-orange-text)';
    msg.textContent = `⚠️ Supera el tope máximo permitido por préstamo individual (${formatMoney(maxSingle)}).`;
    return false;
  }

  const monthlyInt = amount * (customRate / 100);
  msg.style.color = 'var(--status-green-text)';
  msg.textContent = `✓ Desembolso válido desde Capital Total. Generará ${formatMoney(monthlyInt)} al mes (${customRate}% mensual).`;
  return true;
}

async function saveLoanForm(e) {
  e.preventDefault();
  const editId = document.getElementById('loanEditId').value;
  if (!editId) {
    const isValid = validateLoanAmountPreview();
    if (!isValid && !confirm('El monto supera los límites configurados del Capital Total. ¿Deseas autorizarlo de todas formas?')) {
      return;
    }
  }

  const sponsorMemberId = document.getElementById('loanSponsorId').value;
  const borrowerType = document.getElementById('loanBorrowerType').value;
  const borrowerName = document.getElementById('bFullName').value.trim();
  const borrowerDoc = document.getElementById('bDocument').value.trim();
  const borrowerPhone = document.getElementById('bPhone').value.trim();
  const borrowerAddress = document.getElementById('bAddress').value.trim();
  const amount = parseFloat(document.getElementById('bAmount').value) || 0;
  const interestRate = parseFloat(document.getElementById('bInterestRate').value);
  const date = document.getElementById('bDate').value;
  const notes = document.getElementById('bNotes').value.trim();

  if (!sponsorMemberId || !borrowerName || amount <= 0 || isNaN(interestRate)) return;

  try {
    let data;
    if (editId) {
      const balance = parseFloat(document.getElementById('bBalance').value);
      data = await apiRequest(`/api/loans/${encodeURIComponent(editId)}`, {
        method: 'PUT',
        body: JSON.stringify({
          sponsorMemberId,
          borrowerType,
          borrowerName,
          borrowerDoc,
          borrowerPhone,
          borrowerAddress,
          initialAmount: amount,
          balance: isNaN(balance) ? 0 : balance,
          interestRate,
          date,
          notes
        })
      });
      showToast('Préstamo actualizado.');
    } else {
      data = await apiRequest('/api/loans', {
        method: 'POST',
        body: JSON.stringify({
          sponsorMemberId,
          borrowerType,
          borrowerName,
          borrowerDoc,
          borrowerPhone,
          borrowerAddress,
          amount,
          interestRate,
          date,
          notes
        })
      });
    }
    closeModal('newLoanModal');
    applyState(data);
  } catch (err) {
    alert(err.message);
  }
}

function openLoanManageModal(loanId) {
  const loan = state.loans.find(l => l.id === loanId);
  if (!loan) return;
  const sponsorName = getMemberName(loan.sponsorMemberId);
  const lRate = Number(loan.interestRate ?? state.settings.interestRate);
  const monthlyInt = loan.balance * (lRate / 100);

  document.getElementById('lmLoanId').value = loan.id;
  document.getElementById('lmTitle').textContent = `Préstamo: ${loan.borrowerName}`;
  document.getElementById('lmEditRateInput').value = lRate;
  document.getElementById('lmBorrowerCard').innerHTML = `
    <strong>Deudor:</strong> ${escapeHtml(loan.borrowerName)} (${loan.borrowerType === 'external' ? 'Externo' : 'Miembro'})<br>
    <strong>Documento:</strong> ${escapeHtml(loan.borrowerDoc || '-')} | <strong>Teléfono:</strong> ${escapeHtml(loan.borrowerPhone || '-')}<br>
    <strong>Dirección:</strong> ${escapeHtml(loan.borrowerAddress || '-')}<br>
    <strong>Miembro Responsable:</strong> ${escapeHtml(sponsorName)}<br>
    <strong>Saldo Adeudado:</strong> ${formatMoney(loan.balance)} | <strong>Tasa Pactada:</strong> ${lRate}% mensual (${formatMoney(monthlyInt)}/mes)<br>
    <strong>Notas:</strong> ${escapeHtml(loan.notes || 'Ninguna')}
  `;
  document.getElementById('lmPayNote').value = '';
  updateLoanPayHint();
  openModal('loanManageModal');
}

async function updateSingleLoanRate() {
  const loanId = document.getElementById('lmLoanId').value;
  const newRate = parseFloat(document.getElementById('lmEditRateInput').value);
  if (isNaN(newRate) || newRate < 0) return alert('Ingresa una tasa válida.');

  try {
    const data = await apiRequest(`/api/loans/${encodeURIComponent(loanId)}/rate`, {
      method: 'PATCH',
      body: JSON.stringify({ interestRate: newRate })
    });
    applyState(data);
    openLoanManageModal(loanId);
  } catch (err) {
    alert(err.message);
  }
}

function updateLoanPayHint() {
  const loan = state.loans.find(l => l.id === document.getElementById('lmLoanId').value);
  if (!loan) return;
  const action = document.getElementById('lmActionType').value;
  const input = document.getElementById('lmPayAmount');
  const hint = document.getElementById('lmPayHint');
  const lRate = Number(loan.interestRate ?? state.settings.interestRate);
  const monthlyInt = loan.balance * (lRate / 100);

  if (action === 'interest') {
    input.value = monthlyInt;
    hint.textContent = `Interés calculado del mes (${lRate}% sobre ${formatMoney(loan.balance)}): ${formatMoney(monthlyInt)}. Suma al Capital Total.`;
  } else {
    input.value = loan.balance;
    hint.textContent = `Saldo capital actual: ${formatMoney(loan.balance)}. Al abonar libera cupo en el Capital Total.`;
  }
}

async function executeLoanPayment(e) {
  e.preventDefault();
  const loanId = document.getElementById('lmLoanId').value;
  const action = document.getElementById('lmActionType').value;
  const amount = parseFloat(document.getElementById('lmPayAmount').value) || 0;
  const note = document.getElementById('lmPayNote').value.trim();

  if (!loanId || amount <= 0) return;

  try {
    const data = await apiRequest(`/api/loans/${encodeURIComponent(loanId)}/payments`, {
      method: 'POST',
      body: JSON.stringify({ action, amount, note })
    });
    closeModal('loanManageModal');
    applyState(data);
  } catch (err) {
    alert(err.message);
  }
}

async function deleteLoanRecord() {
  const id = document.getElementById('lmLoanId').value;
  if (!confirm('¿Eliminar este registro de préstamo?')) return;

  try {
    const data = await apiRequest(`/api/loans/${encodeURIComponent(id)}`, { method: 'DELETE' });
    closeModal('loanManageModal');
    applyState(data);
  } catch (err) {
    alert(err.message);
  }
}

// --- MODALES GENERALES ---
function openModal(id) { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

function openCreateMemberModal() {
  document.getElementById('mEditId').value = '';
  document.getElementById('mName').value = '';
  document.getElementById('mPhone').value = '';
  document.getElementById('memberModalTitle').textContent = 'Registrar Nuevo Miembro';
  document.getElementById('memberSubmitBtn').textContent = 'Guardar Miembro';
  openModal('memberModal');
}

function openEditMemberModal(id) {
  const member = state.members.find(m => m.id === id);
  if (!member) return;
  document.getElementById('mEditId').value = member.id;
  document.getElementById('mName').value = member.name;
  document.getElementById('mPhone').value = member.phone || '';
  document.getElementById('memberModalTitle').textContent = 'Editar Datos del Miembro';
  document.getElementById('memberSubmitBtn').textContent = 'Guardar Cambios';
  openModal('memberModal');
}

async function saveMemberForm(e) {
  e.preventDefault();
  const editId = document.getElementById('mEditId').value;
  const name = document.getElementById('mName').value.trim();
  const phone = document.getElementById('mPhone').value.trim();
  if (!name) return;

  try {
    const data = editId
      ? await apiRequest(`/api/members/${encodeURIComponent(editId)}`, {
        method: 'PUT',
        body: JSON.stringify({ name, phone })
      })
      : await apiRequest('/api/members', {
        method: 'POST',
        body: JSON.stringify({ name, phone })
      });
    e.target.reset();
    closeModal('memberModal');
    applyState(data);
    if (editId) showToast('Datos del miembro actualizados.');
  } catch (err) {
    alert(err.message);
  }
}

// --- SECCIÓN 6: INGRESOS Y EGRESOS (MOVIMIENTOS DE CAJA) ---
function getRaffleName(id) {
  const r = state.raffles.find(x => x.id === id);
  return r ? r.name : '';
}

function renderMovementsSection(fin) {
  const kpiEl = document.getElementById('movementsKpiContainer');
  if (kpiEl) {
    kpiEl.innerHTML = `
      <div class="kpi-card mint">
        <div class="kpi-title">Total Ingresos Adicionales</div>
        <div class="kpi-value" style="color:var(--status-green-text)">+${formatMoney(fin.totalMovementsIn)}</div>
        <div class="kpi-sub">Suman al Capital Total del Fondo</div>
      </div>
      <div class="kpi-card rose">
        <div class="kpi-title">Total Salidas / Egresos</div>
        <div class="kpi-value" style="color:var(--status-red-text)">-${formatMoney(fin.totalMovementsOut)}</div>
        <div class="kpi-sub">Premios de rifas, gastos y retiros</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-title">Balance Neto de Movimientos</div>
        <div class="kpi-value" style="color:${fin.netMovements >= 0 ? 'var(--status-green-text)' : 'var(--status-red-text)'}">
          ${fin.netMovements >= 0 ? '+' : '-'}${formatMoney(Math.abs(fin.netMovements))}
        </div>
        <div class="kpi-sub">Impacto neto sobre el Capital Total</div>
      </div>
    `;
  }

  const tbody = document.getElementById('movementsTableBody');
  if (!tbody) return;

  const dirFilter = document.getElementById('filterMovementDir')?.value || 'all';
  const q = (document.getElementById('searchMovement')?.value || '').toLowerCase();
  const list = (state.movements || []).filter(mv => {
    if (dirFilter !== 'all' && mv.direction !== dirFilter) return false;
    if (q) {
      const hay = `${mv.description} ${mv.category} ${mv.date}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  tbody.innerHTML = list.length
    ? list.map(mv => {
      const isOut = mv.direction === 'out';
      const badge = isOut
        ? `<span class="badge badge-pending">Salida (-)</span>`
        : `<span class="badge badge-ok">Ingreso (+)</span>`;
      const parts = [];
      if (mv.raffleId) {
        const rn = getRaffleName(mv.raffleId);
        if (rn) parts.push(`Rifa: ${rn}`);
      }
      if (mv.memberId) {
        parts.push(`Miembro: ${getMemberName(mv.memberId)}`);
      }
      const assoc = parts.length ? parts.join(' | ') : 'Fondo General';

      return `
        <tr>
          <td>${escapeHtml(mv.date)}</td>
          <td>${badge}</td>
          <td class="font-bold">${escapeHtml(mv.category)}</td>
          <td>${escapeHtml(mv.description)}</td>
          <td><small style="color:var(--muted)">${escapeHtml(assoc)}</small></td>
          <td class="text-right font-bold" style="color:${isOut ? 'var(--status-red-text)' : 'var(--status-green-text)'}">
            ${isOut ? '-' : '+'}${formatMoney(mv.amount)}
          </td>
          <td>
            <div style="display:flex; gap:0.3rem; flex-wrap:wrap;">
              <button class="btn btn-outline btn-sm" onclick="openEditMovementModal('${escapeHtml(mv.id)}')">Editar</button>
              <button class="btn btn-danger btn-sm" onclick="deleteMovement('${escapeHtml(mv.id)}')">Eliminar</button>
            </div>
          </td>
        </tr>
      `;
    }).join('')
    : `<tr><td colspan="7" class="empty-row">No hay movimientos de caja registrados en este filtro.</td></tr>`;
}

function populateMovementSelectors(selectedRaffleId = '', selectedMemberId = '') {
  const rSel = document.getElementById('movRaffleId');
  rSel.innerHTML = `<option value="">-- Ninguna --</option>` +
    state.raffles.slice().reverse().map(r =>
      `<option value="${escapeHtml(r.id)}">${escapeHtml(r.name)} (${r.status === 'active' ? 'Activa' : 'Cerrada'})</option>`
    ).join('');
  rSel.value = selectedRaffleId || '';

  const mSel = document.getElementById('movMemberId');
  mSel.innerHTML = `<option value="">-- Ninguno / Fondo General --</option>` +
    state.members.map((m, idx) =>
      `<option value="${escapeHtml(m.id)}">${idx + 1}. ${escapeHtml(m.name)}</option>`
    ).join('');
  mSel.value = selectedMemberId || '';
}

function openMovementModal() {
  document.getElementById('movEditId').value = '';
  document.getElementById('movementModalTitle').textContent = 'Registrar Movimiento de Dinero';
  document.getElementById('movementSubmitBtn').textContent = 'Guardar Movimiento';
  document.getElementById('movDirection').value = 'out';
  document.getElementById('movDate').value = new Date().toISOString().slice(0, 10);
  document.getElementById('movCategory').value = 'Premio de Rifa (Efectivo)';
  document.getElementById('movAmount').value = '';
  document.getElementById('movDescription').value = '';
  const activeRaffle = getActiveRaffle();
  populateMovementSelectors(activeRaffle ? activeRaffle.id : '', '');
  openModal('movementModal');
}

function openEditMovementModal(id) {
  const mv = (state.movements || []).find(x => x.id === id);
  if (!mv) return;
  document.getElementById('movEditId').value = mv.id;
  document.getElementById('movementModalTitle').textContent = 'Editar Movimiento de Dinero';
  document.getElementById('movementSubmitBtn').textContent = 'Guardar Cambios';
  document.getElementById('movDirection').value = mv.direction;
  document.getElementById('movDate').value = mv.date;

  const catSel = document.getElementById('movCategory');
  if (!Array.from(catSel.options).some(o => o.value === mv.category)) {
    const opt = document.createElement('option');
    opt.value = mv.category;
    opt.textContent = mv.category;
    catSel.appendChild(opt);
  }
  catSel.value = mv.category;
  document.getElementById('movAmount').value = mv.amount;
  document.getElementById('movDescription').value = mv.description;
  populateMovementSelectors(mv.raffleId, mv.memberId);
  openModal('movementModal');
}

async function saveMovementForm(e) {
  e.preventDefault();
  const editId = document.getElementById('movEditId').value;
  const payload = {
    direction: document.getElementById('movDirection').value,
    date: document.getElementById('movDate').value,
    category: document.getElementById('movCategory').value,
    amount: parseFloat(document.getElementById('movAmount').value) || 0,
    description: document.getElementById('movDescription').value.trim(),
    raffleId: document.getElementById('movRaffleId').value,
    memberId: document.getElementById('movMemberId').value
  };
  if (payload.amount <= 0 || !payload.description) return;

  try {
    const data = editId
      ? await apiRequest(`/api/movements/${encodeURIComponent(editId)}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      })
      : await apiRequest('/api/movements', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    closeModal('movementModal');
    applyState(data);
    showToast(editId ? 'Movimiento actualizado.' : 'Movimiento registrado y aplicado al capital.');
  } catch (err) {
    alert(err.message);
  }
}

async function deleteMovement(id) {
  if (!confirm('¿Eliminar este movimiento de caja? Esto recalculará el Capital Total del Fondo.')) return;
  try {
    const data = await apiRequest(`/api/movements/${encodeURIComponent(id)}`, { method: 'DELETE' });
    applyState(data);
    showToast('Movimiento eliminado.');
  } catch (err) {
    alert(err.message);
  }
}

// --- CRUD INDIVIDUAL DEL HISTORIAL ---
function openEditHistoryModal(id) {
  const entry = state.history.find(h => h.id === id);
  if (!entry) return;
  document.getElementById('histEditId').value = entry.id;
  document.getElementById('histDate').value = entry.date;
  document.getElementById('histMemberName').value = entry.memberName;
  document.getElementById('histType').value = entry.type;
  document.getElementById('histAmount').value = entry.amount;
  document.getElementById('histNote').value = entry.note || '';
  openModal('historyModal');
}

async function saveHistoryEdit(e) {
  e.preventDefault();
  const id = document.getElementById('histEditId').value;
  const payload = {
    date: document.getElementById('histDate').value.trim(),
    memberName: document.getElementById('histMemberName').value.trim(),
    type: document.getElementById('histType').value.trim(),
    amount: parseFloat(document.getElementById('histAmount').value),
    note: document.getElementById('histNote').value.trim()
  };
  try {
    const data = await apiRequest(`/api/history/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
    closeModal('historyModal');
    applyState(data);
    showToast('Registro de historial actualizado.');
  } catch (err) {
    alert(err.message);
  }
}

async function deleteHistoryEntry(id) {
  if (!confirm('¿Eliminar este registro del historial?')) return;
  try {
    const data = await apiRequest(`/api/history/${encodeURIComponent(id)}`, { method: 'DELETE' });
    applyState(data);
    showToast('Registro eliminado del historial.');
  } catch (err) {
    alert(err.message);
  }
}

function openActionModal(memberId) {
  const member = state.members.find(m => m.id === memberId);
  if (!member) return;
  document.getElementById('actMemberId').value = memberId;
  document.getElementById('actionModalTitle').textContent = `Boletas: ${member.name}`;

  const eligibleRaffles = state.raffles.slice().reverse().filter(r => {
    const hasTickets = Object.values(r.picks || {}).some(p => p.memberId === memberId);
    return hasTickets || r.status === 'active';
  });

  const rSelect = document.getElementById('actRaffleId');
  rSelect.innerHTML = eligibleRaffles.length
    ? eligibleRaffles.map(r => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.name)} (${formatMoney(r.price)} c/u)${r.status === 'closed' ? ' [Cerrada]' : ''}</option>`).join('')
    : `<option value="">Sin rifas disponibles</option>`;

  document.getElementById('actMode').value = 'pay';
  document.getElementById('actNote').value = '';
  updateActionHint();
  openModal('actionModal');
}

function updateActionHint() {
  const member = state.members.find(m => m.id === document.getElementById('actMemberId').value);
  const rId = document.getElementById('actRaffleId').value;
  const raffle = state.raffles.find(r => r.id === rId);
  const mode = document.getElementById('actMode')?.value || 'pay';
  const hint = document.getElementById('actHint');
  const input = document.getElementById('actAmount');
  const label = document.getElementById('actAmountLabel');
  const submitBtn = document.getElementById('actSubmitBtn');

  if (!raffle || !member) { hint.textContent = 'No hay rifas activas ni participaciones.'; return; }

  const allNums = Object.entries(raffle.picks || {})
    .filter(([_, d]) => d.memberId === member.id)
    .sort((a, b) => a[0].localeCompare(b[0]));
  const paidNums = allNums.filter(([_, d]) => d.paid).map(([n]) => n);
  const unpaidNums = allNums.filter(([_, d]) => !d.paid).map(([n]) => n);

  if (mode === 'set') {
    label.textContent = `Total de boletas pagadas (de 0 a ${allNums.length}):`;
    submitBtn.textContent = 'Guardar Ajuste';
    input.min = '0';
    input.max = String(allNums.length);
    input.value = paidNums.length;
    hint.textContent = `Actualmente tiene ${paidNums.length} de ${allNums.length} boleta(s) marcada(s) como pagada(s). Ingresa el número exacto real (ej. 2).`;
  } else {
    label.textContent = 'Cantidad de Boletas Pendientes a Pagar:';
    submitBtn.textContent = 'Registrar Pago';
    input.min = '1';
    input.max = String(Math.max(1, unpaidNums.length));
    hint.textContent = unpaidNums.length
      ? `Pendientes en "${raffle.name}": ${unpaidNums.length} boleta(s) (#${unpaidNums.join(', #')}) = ${formatMoney(unpaidNums.length * raffle.price)}`
      : `No tiene boletas pendientes en "${raffle.name}" (${paidNums.length}/${allNums.length} pagadas). Si te equivocaste, cambia Acción a "Corregir / Ajustar".`;
    input.value = unpaidNums.length || 1;
  }
}

async function executeMemberAction(e) {
  e.preventDefault();
  const memberId = document.getElementById('actMemberId').value;
  const raffleId = document.getElementById('actRaffleId').value;
  const mode = document.getElementById('actMode')?.value || 'pay';
  const count = parseInt(document.getElementById('actAmount').value, 10);
  const note = document.getElementById('actNote').value.trim();

  if (!memberId || !raffleId || Number.isNaN(count)) return;

  try {
    let data;
    if (mode === 'set') {
      data = await apiRequest(`/api/members/${encodeURIComponent(memberId)}/paid-tickets`, {
        method: 'PUT',
        body: JSON.stringify({ raffleId, paidCount: count, note })
      });
      showToast('Cantidad de boletas pagadas corregida.');
    } else {
      if (count <= 0) return;
      data = await apiRequest(`/api/members/${encodeURIComponent(memberId)}/pay-tickets`, {
        method: 'POST',
        body: JSON.stringify({ raffleId, count, note })
      });
    }
    closeModal('actionModal');
    applyState(data);
  } catch (err) {
    alert(err.message);
  }
}

async function deleteMember(id) {
  if (!confirm('¿Eliminar este miembro? Sus números escogidos en la rifa activa quedarán libres nuevamente.')) return;
  try {
    const data = await apiRequest(`/api/members/${encodeURIComponent(id)}`, { method: 'DELETE' });
    applyState(data);
  } catch (err) {
    alert(err.message);
  }
}

async function clearHistory() {
  if (!confirm('¿Limpiar todo el historial de movimientos?')) return;
  try {
    const data = await apiRequest('/api/history', { method: 'DELETE' });
    applyState(data);
  } catch (err) {
    alert(err.message);
  }
}

initAuth();
