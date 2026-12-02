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
    const total = invoices.reduce((sum, invoice) => sum + Number(invoice.amount), 0);
    const pendingTotal = pending.reduce((sum, invoice) => sum + Number(invoice.amount), 0);
    const visibleInvoices = this.statusFilter === 'all'
      ? invoices
      : invoices.filter(invoice => invoice.status === this.statusFilter);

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
      <div class="stats-grid billing-stats">
        ${Components.stat(Icons.fileText, invoices.length, 'Comprobantes registrados', 'green')}
        ${Components.stat(Icons.wallet, this.formatMoney(total), 'Total facturado', 'dark')}
        ${Components.stat(Icons.bell, this.formatMoney(pendingTotal), `${pending.length} pendientes de cobro`, 'amber')}
      </div>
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
          </div>
          <div class="billing-patient">${escapeHTML(invoice.patientName)}</div>
          <div class="billing-detail">${escapeHTML(invoice.service)} · ${coverage} · ${DateUtil.formatShort(invoice.date)}</div>
        </div>
        <strong class="billing-amount">${this.formatMoney(invoice.amount)}</strong>
        <div class="billing-actions">
          <button class="btn btn-outline btn-sm" onclick="AppBilling.printInvoice('${invoice.id}')">Imprimir</button>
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
      createdAt: new Date().toISOString(),
      paidAt: status === 'paid' ? new Date().toISOString() : null
    };

    try {
      await DB.saveInvoice(invoice);
    } catch (error) {
      showToast(error.message || 'No se pudo guardar el comprobante cifrado', 'error');
      return;
    }
    document.querySelector('.modal-overlay').remove();
    showToast('Comprobante registrado', 'success');
    this.render();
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

  printInvoice(id) {
    if (!DB.requirePermission('manage_billing')) return;
    const invoice = DB.getInvoices().find(item => item.id === id);
    if (!invoice) {
      showToast('No se encontró el comprobante', 'error');
      return;
    }
    const user = DB.getUser();
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showToast('Permití las ventanas emergentes para imprimir el comprobante', 'error');
      return;
    }
    printWindow.opener = null;
    printWindow.document.write(`<!doctype html>
      <html lang="es"><head><meta charset="utf-8"><title>${escapeHTML(invoice.number)}</title>
      <style>
        body{font:16px Arial,sans-serif;color:#17231c;max-width:720px;margin:48px auto;padding:0 24px}
        h1{color:#0e2e20} .muted{color:#66736b}.box{border:1px solid #d5ded8;border-radius:10px;padding:20px;margin:20px 0}
        .line{display:flex;justify-content:space-between;gap:20px;padding:9px 0;border-bottom:1px solid #e8ede9}
        .amount{font-size:1.35rem;font-weight:bold}.notice{font-size:.85rem;color:#59665d;margin-top:30px}
        @media print{body{margin:0 auto}}
      </style></head><body>
      <h1>Comprobante interno</h1>
      <p class="muted">${escapeHTML(invoice.number)} · ${DateUtil.formatShort(invoice.date)}</p>
      <div class="box">
        <div class="line"><strong>Profesional</strong><span>${escapeHTML(user.name)}</span></div>
        ${user.institution ? `<div class="line"><strong>Institución</strong><span>${escapeHTML(user.institution)}</span></div>` : ''}
        <div class="line"><strong>Paciente</strong><span>${escapeHTML(invoice.patientName)}</span></div>
        <div class="line"><strong>Concepto</strong><span>${escapeHTML(invoice.service)}</span></div>
        <div class="line"><strong>Cobertura</strong><span>${invoice.paymentType === 'obra_social' ? 'Obra Social' : 'Particular'}</span></div>
        <div class="line"><strong>Estado</strong><span>${invoice.status === 'paid' ? 'Pagado' : 'Pendiente'}</span></div>
        <div class="line amount"><strong>Total</strong><span>${this.formatMoney(invoice.amount)}</span></div>
      </div>
      <p class="notice">Documento de control interno. No es una factura fiscal ni un comprobante emitido por ARCA/AFIP.</p>
      <script>window.onload=function(){window.print()}<\/script>
      </body></html>`);
    printWindow.document.close();
  },

  formatMoney(value) {
    return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(Number(value) || 0);
  }
};
