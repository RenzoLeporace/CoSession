/* ===== ANDROID LOCAL REMINDERS ===== */
const LocalNotifications = {
  REMINDER_DELAYS: {
    session: [
      { id: '24h', milliseconds: 24 * 60 * 60 * 1000 },
      { id: '1h', milliseconds: 60 * 60 * 1000 },
      { id: '30m', milliseconds: 30 * 60 * 1000 },
      { id: '10m', milliseconds: 10 * 60 * 1000 }
    ],
    sessionNote: [
      { id: '1h', milliseconds: 60 * 60 * 1000 },
      { id: '24h', milliseconds: 24 * 60 * 60 * 1000 },
      { id: '48h', milliseconds: 48 * 60 * 60 * 1000 }
    ],
    payment: [
      { id: '24h', milliseconds: 24 * 60 * 60 * 1000 },
      { id: '72h', milliseconds: 72 * 60 * 60 * 1000 },
      { id: '7d', milliseconds: 7 * 24 * 60 * 60 * 1000 }
    ],
    arca: [
      { id: '30m', kind: 'arca_30m', milliseconds: 30 * 60 * 1000 },
      { id: '24h', kind: 'arca_24h', milliseconds: 24 * 60 * 60 * 1000 },
      { id: '48h', kind: 'arca_48h', milliseconds: 48 * 60 * 60 * 1000 }
    ]
  },
  _pending: new Map(),
  _nextRequestId: 0,

  isAvailable() {
    return Boolean(window.CoSessionNotifications);
  },

  areEnabled() {
    try {
      return this.isAvailable() && window.CoSessionNotifications.areNotificationsEnabled();
    } catch (error) {
      return false;
    }
  },

  async requestPermission() {
    const result = await this._request('requestPermission');
    return result === 'granted';
  },

  async sync() {
    if (!this.isAvailable() || !DB.getUser()) return;
    const now = Date.now();
    const reminders = [];

    const preferences = DB.getNotificationPreferences();
    DB.getAppointments().forEach(appointment => {
      if (!preferences.sessionReminderEnabled) return;
      const start = this._appointmentTime(appointment);
      if (start === null || start <= now) return;
      const selected = this.REMINDER_DELAYS.session.filter(delay => preferences.sessionReminderDelays[delay.id]);
      const upcoming = selected.filter(delay => start - delay.milliseconds > now);
      const overdue = selected.filter(delay => start - delay.milliseconds <= now);
      const chosen = [...upcoming, ...overdue.slice(-1)];
      chosen.forEach(delay => reminders.push({
        id: `session:${appointment.id}:${delay.id}`,
        kind: `session_${delay.id}`,
        triggerAt: Math.max(start - delay.milliseconds, now + 1000)
      }));
    });

    if (preferences.sessionNoteReminderEnabled) {
      const documented = new Set(DB.getSessions().map(session => `${session.patientId}:${session.date}`));
      DB.getAppointments().forEach(appointment => {
        const start = this._appointmentTime(appointment);
        if (start === null || documented.has(`${appointment.patientId}:${appointment.date}`)) return;
        this.REMINDER_DELAYS.sessionNote.forEach(delay => {
          if (!preferences.sessionNoteReminderDelays[delay.id]) return;
          const triggerAt = start + delay.milliseconds;
          if (triggerAt > now) reminders.push({
            id: `session-note:${appointment.id}:${delay.id}`,
            kind: `session_note_${delay.id}`,
            triggerAt
          });
        });
      });
    }

    if (preferences.paymentReminderEnabled) {
      DB.getInvoices().forEach(invoice => {
        if (invoice.status !== 'pending') return;
        const createdAt = Date.parse(invoice.createdAt || '');
        if (!Number.isFinite(createdAt)) return;
        this.REMINDER_DELAYS.payment.forEach(delay => {
          if (!preferences.paymentReminderDelays[delay.id]) return;
          const triggerAt = createdAt + delay.milliseconds;
          if (triggerAt > now) reminders.push({
            id: `payment:${invoice.id}:${delay.id}`,
            kind: `payment_${delay.id}`,
            triggerAt
          });
        });
      });
    }

    if (preferences.arcaReminderEnabled) {
      DB.getInvoices().forEach(invoice => {
        if (invoice.arcaIssued) return;
        const createdAt = Date.parse(invoice.createdAt || '');
        if (!Number.isFinite(createdAt)) return;
        this.REMINDER_DELAYS.arca.forEach(delay => {
          const triggerAt = createdAt + delay.milliseconds;
          // Do not replay stale reminders when notifications are enabled later.
          if (preferences.arcaReminderDelays[delay.id] && triggerAt > now) {
            reminders.push({
              id: `arca:${invoice.id}:${delay.id}`,
              kind: delay.kind,
              triggerAt
            });
          }
        });
      });
    }

    await this._request('syncReminders', JSON.stringify(reminders));
  },

  _appointmentTime(appointment) {
    if (!appointment || !/^\d{4}-\d{2}-\d{2}$/.test(appointment.date || '')
        || !/^\d{2}:\d{2}$/.test(appointment.time || '')) return null;
    const [year, month, day] = appointment.date.split('-').map(Number);
    const [hour, minute] = appointment.time.split(':').map(Number);
    const date = new Date(year, month - 1, day, hour, minute);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1
        || date.getDate() !== day || date.getHours() !== hour || date.getMinutes() !== minute) {
      return null;
    }
    return date.getTime();
  },

  _request(method, payload) {
    const bridge = window.CoSessionNotifications;
    if (!bridge || typeof bridge[method] !== 'function') {
      return Promise.reject(new Error('Las notificaciones locales solo están disponibles en la APK Android.'));
    }
    const requestId = `local-notification-${Date.now()}-${++this._nextRequestId}`;
    return new Promise((resolve, reject) => {
      this._pending.set(requestId, { resolve, reject });
      try {
        if (payload === undefined) bridge[method](requestId);
        else bridge[method](requestId, payload);
      } catch (error) {
        this._pending.delete(requestId);
        reject(error);
      }
    });
  },

  complete(requestId, success, result) {
    const pending = this._pending.get(requestId);
    if (!pending) return;
    this._pending.delete(requestId);
    if (success) pending.resolve(result || '');
    else pending.reject(new Error(result || 'No se pudo actualizar las notificaciones.'));
  }
};

function refreshLocalNotifications() {
  if (!LocalNotifications.isAvailable() || !DB.getUser()) return;
  LocalNotifications.sync().catch(error => {
    showToast(error.message || 'No se pudieron programar los avisos locales', 'error');
  });
}
