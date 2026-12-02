/* ===== LOCAL PDF EXPORTS ===== */
const BillingPdf = {
  pageWidth: 595,
  pageHeight: 842,
  colors: {
    green: '#0E2E20',
    mint: '#DDF5E9',
    pale: '#F3F8F5',
    ink: '#20352A',
    muted: '#66766C',
    border: '#DCE6DF',
    amber: '#FFF4D9',
    amberInk: '#855A12',
    white: '#FFFFFF'
  },

  downloadInvoice(invoice, user) {
    const page = this.createPage();
    this.drawBanner(page, 'COMPROBANTE DE SERVICIO', 'Registro interno · No es un comprobante fiscal');

    page.text(44, 650, 'EMISOR', { size: 8, bold: true, color: this.colors.muted });
    page.text(44, 628, user.name, { size: 15, bold: true, color: this.colors.ink });
    page.text(44, 610, user.institution || 'Profesional independiente', { size: 10, color: this.colors.muted });
    if (user.email) page.text(44, 594, user.email, { size: 9, color: this.colors.muted });
    page.rect(40, 578, 515, 1, this.colors.border);

    page.rect(40, 468, 515, 94, this.colors.pale);
    page.text(56, 540, 'FACTURADO A', { size: 8, bold: true, color: this.colors.muted });
    page.text(56, 515, invoice.patientName, { size: 14, bold: true, color: this.colors.ink });
    page.text(56, 494, `Cobertura: ${this.coverageLabel(invoice)}`, { size: 9, color: this.colors.muted });
    page.text(355, 540, 'FECHA', { size: 8, bold: true, color: this.colors.muted });
    page.text(355, 515, this.formatDate(invoice.date), { size: 11, bold: true, color: this.colors.ink });
    page.text(355, 494, `N° ${invoice.number}`, { size: 9, color: this.colors.muted });

    page.rect(40, 420, 515, 30, this.colors.green);
    page.text(56, 431, 'CONCEPTO', { size: 9, bold: true, color: this.colors.white });
    page.text(442, 431, 'IMPORTE', { size: 9, bold: true, color: this.colors.white });
    const conceptLines = this.wrapText(invoice.service, 55).slice(0, 3);
    conceptLines.forEach((line, index) => {
      page.text(56, 395 - index * 15, line, { size: 10, color: this.colors.ink });
    });
    page.text(442, 395, this.formatMoney(invoice.amount), { size: 9, bold: true, color: this.colors.ink });
    const conceptBottom = 382 - Math.max(0, conceptLines.length - 1) * 15;
    page.rect(40, conceptBottom, 515, 1, this.colors.border);

    page.rect(340, 280, 215, 54, this.colors.pale);
    page.text(356, 312, 'TOTAL', { size: 9, bold: true, color: this.colors.muted });
    page.text(356, 290, this.formatMoney(invoice.amount), { size: 17, bold: true, color: this.colors.green });

    const paid = invoice.status === 'paid';
    page.rect(40, 280, 150, 34, paid ? this.colors.mint : this.colors.amber);
    page.text(54, 293, paid ? 'PAGADO' : 'PENDIENTE DE PAGO', {
      size: 9,
      bold: true,
      color: paid ? this.colors.green : this.colors.amberInk
    });
    if (invoice.paidAt) {
      page.text(40, 261, `Cobro registrado: ${this.formatDate(invoice.paidAt.slice(0, 10))}`, {
        size: 8,
        color: this.colors.muted
      });
    }

    this.drawDisclaimer(page);
    this.save([page.content], `comprobante-${this.safeFilename(invoice.number)}.pdf`);
  },

  downloadHistory(invoices, user) {
    this.downloadReport(invoices, user, {
      title: 'Historial de facturación',
      subtitle: 'Todos los comprobantes registrados'
    }, 'historial-facturacion.pdf');
  },

  downloadMonthlyReport(invoices, user, month) {
    const selected = invoices.filter(invoice => invoice.date.slice(0, 7) === month);
    const label = this.formatMonth(month);
    this.downloadReport(selected, user, {
      title: 'Informe financiero',
      subtitle: `Resumen de facturación · ${label}`
    }, `informe-facturacion-${this.safeFilename(month)}.pdf`);
  },

  downloadReport(invoices, user, report, filename) {
    const ordered = [...invoices].sort((a, b) =>
      a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt)
    );
    const paid = ordered.filter(invoice => invoice.status === 'paid');
    const pending = ordered.filter(invoice => invoice.status !== 'paid');
    const total = list => list.reduce((sum, invoice) => sum + Number(invoice.amount || 0), 0);
    const paidTotal = total(paid);
    const pendingTotal = total(pending);
    const pageContents = [];
    let page = this.createPage();
    let rowTop = this.drawReportStart(page, user, report, {
      count: ordered.length,
      total: total(ordered),
      paid: paidTotal,
      pending: pendingTotal
    }, ordered);
    this.drawTableHeader(page, rowTop);
    let y = rowTop - 30;

    const rows = ordered.length ? ordered : [null];
    rows.forEach((invoice, rowIndex) => {
      const patientLines = invoice ? this.wrapText(invoice.patientName, 28) : ['Sin movimientos registrados'];
      const serviceLines = invoice ? this.wrapText(`Servicio: ${invoice.service}`, 30) : [];
      const lineCount = patientLines.length + serviceLines.length;
      const rowHeight = Math.max(38, lineCount * 10 + 13);
      if (y - rowHeight < 68) {
        pageContents.push(page.content);
        page = this.createPage();
        this.drawReportContinuation(page, report);
        rowTop = 650;
        this.drawTableHeader(page, rowTop);
        y = rowTop - 30;
      }

      const rowBottom = y - rowHeight;
      page.rect(44, rowBottom, 507, rowHeight, rowIndex % 2 ? this.colors.pale : this.colors.white);
      page.line(44, rowBottom, 551, rowBottom, this.colors.border);
      if (invoice) {
        page.text(49, y - 15, this.formatDate(invoice.date), { size: 7.5, color: this.colors.ink });
        page.text(104, y - 15, invoice.number, { size: 7.2, bold: true, color: this.colors.green });
        patientLines.forEach((line, index) => {
          page.text(187, y - 13 - index * 9, line, { size: 7.5, bold: index === 0, color: this.colors.ink });
        });
        serviceLines.forEach((line, index) => {
          page.text(187, y - 13 - (patientLines.length + index) * 9, line, { size: 7, color: this.colors.muted });
        });
        page.text(375, y - 15, this.coverageLabel(invoice), { size: 7.2, color: this.colors.ink });
        page.text(449, y - 15, invoice.status === 'paid' ? 'Pagado' : 'Pendiente', {
          size: 7.2,
          color: invoice.status === 'paid' ? this.colors.green : this.colors.amberInk
        });
        page.text(499, y - 15, this.formatMoney(invoice.amount), { size: 7, bold: true, color: this.colors.ink });
      } else {
        page.text(187, y - 15, 'No hay movimientos registrados', { size: 8, color: this.colors.muted });
      }
      y = rowBottom;
    });

    pageContents.push(page.content);
    const pageCount = pageContents.length;
    const finalPages = pageContents.map((content, index) => {
      const numbered = this.createPage();
      numbered.content = content;
      this.drawFooter(numbered, index + 1, pageCount);
      return numbered.content;
    });
    this.save(finalPages, filename);
  },

  drawReportStart(page, user, report, summary, invoices) {
    this.drawBanner(page, report.title, report.subtitle);
    page.text(44, 654, user.name, { size: 10, bold: true, color: this.colors.ink });
    page.text(44, 638, user.institution || 'Profesional independiente', { size: 8.5, color: this.colors.muted });

    const stats = [
      ['COMPROBANTES', String(summary.count)],
      ['FACTURADO', this.formatMoney(summary.total)],
      ['COBRADO', this.formatMoney(summary.paid)],
      ['PENDIENTE', this.formatMoney(summary.pending)]
    ];
    const cardWidth = 120;
    stats.forEach((stat, index) => {
      const x = 44 + index * 129;
      page.rect(x, 548, cardWidth, 70, this.colors.pale);
      page.text(x + 10, 596, stat[0], { size: 7, bold: true, color: this.colors.muted });
      page.text(x + 10, 570, stat[1], { size: 10, bold: true, color: this.colors.green });
    });

    const particular = invoices.filter(invoice => invoice.paymentType !== 'obra_social');
    const insurance = invoices.filter(invoice => invoice.paymentType === 'obra_social');
    const coverageSummary =
      `Particular: ${this.formatMoney(particular.reduce((sum, invoice) => sum + Number(invoice.amount || 0), 0))}` +
      `     Obra Social: ${this.formatMoney(insurance.reduce((sum, invoice) => sum + Number(invoice.amount || 0), 0))}`;
    page.text(44, 526, coverageSummary, { size: 8.5, color: this.colors.muted });
    return 504;
  },

  drawReportContinuation(page, report) {
    this.drawBanner(page, report.title, `${report.subtitle} · Continuación`);
  },

  drawTableHeader(page, top) {
    page.rect(44, top - 27, 507, 27, this.colors.green);
    const headers = [
      [49, 'FECHA'], [104, 'N° INTERNO'], [187, 'PACIENTE / CONCEPTO'],
      [375, 'COBERTURA'], [449, 'ESTADO'], [499, 'IMPORTE']
    ];
    headers.forEach(([x, text]) => page.text(x, top - 17, text, {
      size: 6.8,
      bold: true,
      color: this.colors.white
    }));
  },

  drawBanner(page, title, subtitle) {
    page.rect(0, 682, this.pageWidth, 160, this.colors.green);
    page.rect(44, 796, 34, 3, '#34D399');
    page.text(44, 766, 'CoSesión', { size: 11, bold: true, color: '#A7F3D0' });
    page.text(44, 730, title, { size: 20, bold: true, color: this.colors.white });
    page.text(44, 706, subtitle, { size: 9, color: '#DDF5E9' });
  },

  drawDisclaimer(page) {
    page.line(40, 112, 555, 112, this.colors.border);
    page.text(40, 91, 'Documento de control interno. No es una factura fiscal ni acredita emisión ante ARCA.', {
      size: 8,
      color: this.colors.muted
    });
    page.text(40, 74, 'Para obtener un comprobante fiscal válido, emití la factura desde un servicio habilitado por ARCA.', {
      size: 7.5,
      color: this.colors.muted
    });
  },

  drawFooter(page, number, count) {
    page.line(44, 50, 551, 50, this.colors.border);
    page.text(44, 34, 'CoSesión · Informe interno · No es documentación fiscal', {
      size: 7.5,
      color: this.colors.muted
    });
    page.text(500, 34, `Página ${number} de ${count}`, { size: 7.5, color: this.colors.muted });
  },

  createPage() {
    const page = { content: '' };
    page.text = (x, y, value, options = {}) => {
      const size = options.size || 10;
      const font = options.bold ? 'F2' : 'F1';
      const color = this.rgb(options.color || this.colors.ink);
      page.content += `BT /${font} ${size} Tf ${color} rg 1 0 0 1 ${x} ${y} Tm (${this.escapeText(value)}) Tj ET\n`;
    };
    page.rect = (x, y, width, height, color) => {
      page.content += `q ${this.rgb(color)} rg ${x} ${y} ${width} ${height} re f Q\n`;
    };
    page.line = (x1, y1, x2, y2, color) => {
      page.content += `q ${this.rgb(color)} RG 0.6 w ${x1} ${y1} m ${x2} ${y2} l S Q\n`;
    };
    return page;
  },

  save(pageContents, filename) {
    const objects = [];
    const add = value => { objects.push(value); return objects.length; };
    const catalogId = add('');
    const pagesId = add('');
    const regularFontId = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const boldFontId = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const pageIds = [];

    pageContents.forEach(content => {
      const pageId = add('');
      const contentId = add('');
      pageIds.push(pageId);
      objects[pageId - 1] = `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${this.pageWidth} ${this.pageHeight}] /Resources << /Font << /F1 ${regularFontId} 0 R /F2 ${boldFontId} 0 R >> >> /Contents ${contentId} 0 R >>`;
      objects[contentId - 1] = `<< /Length ${content.length} >>\nstream\n${content}endstream`;
    });

    objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    objects.forEach((object, index) => {
      offsets.push(pdf.length);
      pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    });
    const xrefOffset = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    offsets.slice(1).forEach(offset => { pdf += `${String(offset).padStart(10, '0')} 00000 n \n`; });
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

    const bytes = new Uint8Array(pdf.length);
    for (let index = 0; index < pdf.length; index++) bytes[index] = pdf.charCodeAt(index) & 0xFF;
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },

  wrapText(value, maxLength) {
    const words = String(value || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [''];
    const lines = [];
    let line = '';
    words.forEach(word => {
      if (word.length > maxLength) {
        if (line) { lines.push(line); line = ''; }
        for (let offset = 0; offset < word.length; offset += maxLength) {
          lines.push(word.slice(offset, offset + maxLength));
        }
      } else if (!line || `${line} ${word}`.length <= maxLength) {
        line = line ? `${line} ${word}` : word;
      } else {
        lines.push(line);
        line = word;
      }
    });
    if (line) lines.push(line);
    return lines;
  },

  escapeText(value) {
    const replacements = {
      '€': 128, '‚': 130, 'ƒ': 131, '„': 132, '…': 133, '†': 134, '‡': 135,
      'ˆ': 136, '‰': 137, 'Š': 138, '‹': 139, 'Œ': 140, 'Ž': 142, '‘': 145,
      '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '˜': 152,
      '™': 153, 'š': 154, '›': 155, 'œ': 156, 'ž': 158, 'Ÿ': 159
    };
    return String(value == null ? '' : value).normalize('NFC')
      .replace(/\u00a0/g, ' ')
      .replace(/[\\()]/g, character => `\\${character}`)
      .replace(/[^\x20-\xff]/g, character => {
        const code = replacements[character];
        return code ? String.fromCharCode(code) : '?';
      });
  },

  rgb(hex) {
    const value = hex.replace('#', '');
    const channels = [0, 2, 4].map(offset => parseInt(value.slice(offset, offset + 2), 16) / 255);
    return channels.map(channel => channel.toFixed(3)).join(' ');
  },

  formatDate(date) {
    return date ? DateUtil.formatShort(date) : 'Sin fecha';
  },

  formatMonth(value) {
    const [year, month] = value.split('-').map(Number);
    return new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric' })
      .format(new Date(year, month - 1, 1));
  },

  formatMoney(value) {
    return AppBilling.formatMoney(value).replace(/\u00a0/g, ' ');
  },

  coverageLabel(invoice) {
    return invoice.paymentType === 'obra_social' ? 'Obra Social' : 'Particular';
  },

  safeFilename(value) {
    return String(value || 'informe').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '');
  }
};
