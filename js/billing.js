/* ===== BILLING REGISTER ===== */
const AppBilling = {
  statusFilter: 'all',

  render() {
    const user = DB.getUser();
    if (!user) { Router.navigate('/entrar'); return; }
    if (!DB.requirePermission('manage_billing')) return;

    const invoices = [...DB.getInvoices()].sort((a, b) =>
      b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
    );
    const pending = invoices.filter(invoice => invoice.status === 'pending');
    const notificationPreferences = DB.getNotificationPreferences();
    const arcaReminderEnabled = notificationPreferences.arcaReminderEnabled;
    const total = invoices.reduce((sum, invoice) => sum + Number(invoice.amount), 0);
    const pendingTotal = pending.reduce((sum, invoice) => sum + Number(invoice.amount), 0);
    const visibleInvoices = this.statusFilter === 'all'
      ? invoices
      : invoices.filter(invoice => invoice.status === this.statusFilter);
    const currentMonth = DateUtil.today().slice(0, 7);

    const content = `
      <div class="app-page-header">
        <div>
          <h1>Facturación</h1>
          <p class="app-page-subtitle">Registrá comprobantes de tus servicios y consultá el historial de cobros.</p>
        </div>
        <button class="btn btn-primary btn-sm" onclick="AppBilling.showCreateModal()">${Icons.plus} Nuevo comprobante</button>
      </div>
      <div class="billing-notice">
        <strong>Registro interno</strong>
        <span>Estos comprobantes sirven para tu control. No son facturas fiscales y no se envían a ARCA/AFIP.</span>
      </div>
      ${LocalNotifications.isAvailable() ? `
        <div class="billing-reminder-setting">
          <label>
            <input type="checkbox" ${arcaReminderEnabled ? 'checked' : ''} onchange="AppBilling.setArcaReminderEnabled(this.checked)">
            <span>Activar los recordatorios de ARCA</span>
          </label>
          <div class="billing-reminder-options">
            ${[
              ['30m', '30 minutos'],
              ['24h', '24 horas'],
              ['48h', '48 horas']
            ].map(([key, label]) => `
              <label>
                <input type="checkbox" ${notificationPreferences.arcaReminderDelays[key] ? 'checked' : ''}
                  ${arcaReminderEnabled ? '' : 'disabled'}
                  onchange="AppBilling.setArcaReminderDelayEnabled('${key}', this.checked)">
                <span>${label} después de registrar</span>
              </label>`).join('')}
          </div>
          <small>Desactivá todos con el interruptor principal o cada plazo por separado. La app no emite facturas ni se conecta con ARCA.</small>
        </div>` : ''}
      <div class="stats-grid billing-stats">
        ${Components.stat(Icons.fileText, invoices.length, 'Comprobantes registrados', 'green')}
        ${Components.stat(Icons.wallet, this.formatMoney(total), 'Total facturado', 'dark')}
        ${Components.stat(Icons.bell, this.formatMoney(pendingTotal), `${pending.length} pendientes de cobro`, 'amber')}
      </div>
      <section class="billing-exports" aria-label="Descargas e informes">
        <div class="billing-exports-copy">
          <strong>Descargas e informes</strong>
          <span>Los PDF se generan en este dispositivo; tus datos no se envían a terceros.</span>
        </div>
        <div class="billing-export-controls">
          <button class="btn btn-outline btn-sm" onclick="AppBilling.downloadHistoryPDF()">${Icons.fileText} Historial PDF</button>
          <label class="billing-month-picker">
            <span>Mes</span>
            <input id="billingReportMonth" type="month" class="form-input" value="${currentMonth}" aria-label="Mes del informe financiero">
          </label>
          <button class="btn btn-primary btn-sm" onclick="AppBilling.downloadMonthlyPDF()">${Icons.download} Informe mensual PDF</button>
        </div>
      </section>
      <div class="section-card">
        <div class="section-card-header billing-history-header">
          <h2>${Icons.fileText} Historial de facturación</h2>
          <select class="form-select billing-filter" aria-label="Filtrar por estado" onchange="AppBilling.setStatusFilter(this.value)">
            <option value="all" ${this.statusFilter === 'all' ? 'selected' : ''}>Todos</option>
            <option value="pending" ${this.statusFilter === 'pending' ? 'selected' : ''}>Pendientes</option>
            <option value="paid" ${this.statusFilter === 'paid' ? 'selected' : ''}>Pagados</option>
          </select>
        </div>
        ${visibleInvoices.length ? `
          <div class="billing-list">
            ${visibleInvoices.map(invoice => this.renderInvoice(invoice)).join('')}
          </div>
        ` : `
          <div class="section-card-body">
            ${Components.emptyState(Icons.fileText,
              this.statusFilter === 'all' ? 'Todavía no hay comprobantes' : 'No hay comprobantes en este estado',
              this.statusFilter === 'all' ? 'Registrá un comprobante para empezar tu historial de facturación.' : 'Probá con otro filtro o registrá un comprobante nuevo.',
              this.statusFilter === 'all' ? 'Nuevo comprobante' : '',
              'AppBilling.showCreateModal()')}
          </div>
        `}
      </div>`;

    document.getElementById('app').innerHTML = Components.appLayout('facturacion', content);
  },

  renderInvoice(invoice) {
    const statusLabel = invoice.status === 'paid' ? 'Pagado' : 'Pendiente';
    const statusClass = invoice.status === 'paid' ? 'badge-green' : 'badge-amber';
    const coverage = invoice.paymentType === 'obra_social' ? 'Obra Social' : 'Particular';
    return `
      <article class="billing-row">
        <div class="billing-invoice-main">
          <div class="billing-invoice-heading">
            <strong>${escapeHTML(invoice.number)}</strong>
            <span class="badge ${statusClass}">${statusLabel}</span>
            <span class="badge ${invoice.arcaIssued ? 'badge-green' : 'badge-amber'}">${invoice.arcaIssued ? 'ARCA ✓' : 'Pendiente ARCA'}</span>
          </div>
          <div class="billing-patient">${escapeHTML(invoice.patientName)}</div>
          <div class="billing-detail">${escapeHTML(invoice.service)} · ${coverage} · ${DateUtil.formatShort(invoice.date)}</div>
        </div>
        <strong class="billing-amount">${this.formatMoney(invoice.amount)}</strong>
        <div class="billing-actions">
          <button class="btn btn-outline btn-sm" onclick="AppBilling.downloadInvoicePDF('${invoice.id}')">${Icons.download} Descargar PDF</button>
          <button class="btn btn-outline btn-sm" onclick="AppBilling.toggleArcaIssued('${invoice.id}')">${invoice.arcaIssued ? 'Desmarcar ARCA' : 'Marcar emitida en ARCA'}</button>
          ${invoice.status === 'pending'
            ? `<button class="btn btn-primary btn-sm" onclick="AppBilling.markPaid('${invoice.id}')">Marcar pagado</button>`
            : ''}
        </div>
      </article>`;
  },

  showCreateModal() {
    if (!DB.requirePermission('manage_billing')) return;
    const patients = DB.getPatients();
    if (!patients.length) {
      showToast('Primero cargá al menos un paciente', 'info');
      Router.navigate('/pacientes');
      return;
    }

    const patientOptions = patients.map(patient =>
      `<option value="${escapeHTML(patient.id)}">${escapeHTML(patient.name)}</option>`
    ).join('');
    const modalHtml = Components.modal(
      'Nuevo comprobante interno',
      `
      <div class="form-group">
        <label class="form-label" for="billingPatient">Paciente</label>
        <select id="billingPatient" class="form-select" required onchange="AppBilling.onPatientSelect()">
          <option value="">Seleccionar paciente...</option>
          ${patientOptions}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label" for="billingService">Servicio o concepto</label>
        <input id="billingService" class="form-input" maxlength="160" required placeholder="Ej.: Sesión psicopedagógica">
      </div>
      <div class="billing-form-grid">
        <div class="form-group">
          <label class="form-label" for="billingDate">Fecha</label>
          <input id="billingDate" type="date" class="form-input" required value="${DateUtil.today()}">
        </div>
        <div class="form-group">
          <label class="form-label" for="billingAmount">Importe (ARS)</label>
          <input id="billingAmount" type="number" class="form-input" min="0.01" step="0.01" required placeholder="0,00">
        </div>
      </div>
      <div class="billing-form-grid">
        <div class="form-group">
          <label class="form-label" for="billingCoverage">Cobertura</label>
          <select id="billingCoverage" class="form-select">
            <option value="particular">Particular</option>
            <option value="obra_social">Obra Social</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label" for="billingStatus">Estado de cobro</label>
          <select id="billingStatus" class="form-select">
            <option value="pending">Pendiente</option>
            <option value="paid">Pagado</option>
          </select>
        </div>
      </div>
      <label class="billing-arca-checkbox">
        <input id="billingArcaIssued" type="checkbox">
        <span>Ya emití esta factura en ARCA</span>
      </label>
      <p class="billing-modal-note">Se guardará cifrado en este dispositivo. El número generado es interno, no fiscal.</p>
      `,
      `
      <button class="btn btn-ghost" onclick="document.querySelector('.modal-overlay').remove()">Cancelar</button>
      <button class="btn btn-primary" onclick="AppBilling.saveInvoice()">Guardar comprobante</button>
      `
    );
    document.body.insertAdjacentHTML('beforeend', modalHtml);
  },

  onPatientSelect() {
    const patient = DB.getPatients().find(item => item.id === document.getElementById('billingPatient').value);
    if (patient) {
      document.getElementById('billingCoverage').value =
        patient.paymentType === 'obra_social' ? 'obra_social' : 'particular';
    }
  },

  async saveInvoice() {
    if (!DB.requirePermission('manage_billing')) return;
    const patient = DB.getPatients().find(item => item.id === document.getElementById('billingPatient').value);
    const service = document.getElementById('billingService').value.trim();
    const date = document.getElementById('billingDate').value;
    const amount = Number(document.getElementById('billingAmount').value);
    if (!patient || !service || !date || !Number.isFinite(amount) || amount <= 0) {
      showToast('Completá paciente, concepto, fecha e importe válido', 'error');
      return;
    }

    const invoices = DB.getInvoices();
    const year = date.slice(0, 4);
    const sequence = invoices.filter(invoice => invoice.date.startsWith(year)).length + 1;
    const status = document.getElementById('billingStatus').value;
    const createdAt = new Date().toISOString();
    const arcaIssued = document.getElementById('billingArcaIssued').checked;
    const invoice = {
      id: DB.id(),
      number: `INT-${year}-${String(sequence).padStart(4, '0')}`,
      patientId: patient.id,
      patientName: patient.name,
      service,
      date,
      amount,
      paymentType: document.getElementById('billingCoverage').value,
      status,
      createdAt,
      paidAt: status === 'paid' ? createdAt : null,
      arcaIssued,
      arcaIssuedAt: arcaIssued ? createdAt : null
    };

    try {
      await DB.saveInvoice(invoice);
    } catch (error) {
      showToast(error.message || 'No se pudo guardar el comprobante cifrado', 'error');
      return;
    }
    document.querySelector('.modal-overlay').remove();
    showToast('Comprobante registrado', 'success');
    refreshLocalNotifications();
    this.render();
  },

  async toggleArcaIssued(id) {
    if (!DB.requirePermission('manage_billing')) return;
    const existing = DB.getInvoices().find(item => item.id === id);
    if (!existing) return;
    const arcaIssued = !existing.arcaIssued;
    const invoice = {
      ...existing,
      arcaIssued,
      arcaIssuedAt: arcaIssued ? new Date().toISOString() : null
    };
    try {
      await DB.saveInvoice(invoice);
    } catch (error) {
      showToast(error.message || 'No se pudo actualizar el estado de ARCA', 'error');
      return;
    }
    showToast(arcaIssued ? 'Factura marcada como emitida en ARCA' : 'Factura marcada como pendiente de ARCA', 'success');
    refreshLocalNotifications();
    this.render();
  },

  async setArcaReminderEnabled(enabled) {
    if (!DB.requirePermission('manage_billing')) return;
    try {
      await DB.saveNotificationPreferences({ arcaReminderEnabled: enabled });
      refreshLocalNotifications();
      showToast(enabled ? 'Aviso de facturas ARCA activado' : 'Aviso de facturas ARCA desactivado', 'success');
    } catch (error) {
      showToast(error.message || 'No se pudo guardar la preferencia de avisos', 'error');
      this.render();
    }
  },

  async setArcaReminderDelayEnabled(delay, enabled) {
    if (!DB.requirePermission('manage_billing')) return;
    if (!['30m', '24h', '48h'].includes(delay)) return;
    const preferences = DB.getNotificationPreferences();
    preferences.arcaReminderDelays[delay] = enabled;
    try {
      await DB.saveNotificationPreferences(preferences);
      refreshLocalNotifications();
      showToast(enabled ? `Aviso ARCA de ${delay} activado` : `Aviso ARCA de ${delay} desactivado`, 'success');
    } catch (error) {
      showToast(error.message || 'No se pudo guardar la preferencia de avisos', 'error');
      this.render();
    }
  },

  async markPaid(id) {
    if (!DB.requirePermission('manage_billing')) return;
    const existing = DB.getInvoices().find(item => item.id === id);
    if (!existing || existing.status !== 'pending') return;
    const invoice = { ...existing, status: 'paid', paidAt: new Date().toISOString() };
    try {
      await DB.saveInvoice(invoice);
    } catch (error) {
      showToast(error.message || 'No se pudo actualizar el estado de cobro', 'error');
      return;
    }
    showToast('Cobro registrado', 'success');
    this.render();
  },

  setStatusFilter(status) {
    this.statusFilter = ['all', 'pending', 'paid'].includes(status) ? status : 'all';
    this.render();
  },

  downloadInvoicePDF(id) {
    if (!DB.requirePermission('manage_billing')) return;
    const invoice = DB.getInvoices().find(item => item.id === id);
    if (!invoice) {
      showToast('No se encontró el comprobante', 'error');
      return;
    }
    try {
      BillingPdf.downloadInvoice(invoice, DB.getUser());
    } catch (error) {
      showToast(error.message || 'No se pudo generar el PDF', 'error');
    }
  },

  downloadHistoryPDF() {
    if (!DB.requirePermission('manage_billing')) return;
    try {
      BillingPdf.downloadHistory(DB.getInvoices(), DB.getUser());
    } catch (error) {
      showToast(error.message || 'No se pudo generar el PDF del historial', 'error');
    }
  },

  downloadMonthlyPDF() {
    if (!DB.requirePermission('manage_billing')) return;
    const month = document.getElementById('billingReportMonth').value;
    if (!/^\d{4}-\d{2}$/.test(month)) {
      showToast('Elegí un mes válido para el informe', 'error');
      return;
    }
    try {
      BillingPdf.downloadMonthlyReport(DB.getInvoices(), DB.getUser(), month);
    } catch (error) {
      showToast(error.message || 'No se pudo generar el informe PDF', 'error');
    }
  },

  formatMoney(value) {
    return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(Number(value) || 0);
  }
};
