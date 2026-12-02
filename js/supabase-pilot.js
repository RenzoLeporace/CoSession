/* CoSesión's small Supabase REST/Auth client. No service-role key is used here. */
const SupabasePilot = {
  config: window.COSESION_BACKEND_CONFIG || {},
  url: '',
  session: null,
  user: null,
  community: null,
  membership: null,
  profiles: [],
  requests: [],

  get enabled() {
    return Boolean(this.config.url && this.config.publishableKey);
  },

  initialize() {
    if (!this.config.url && !this.config.publishableKey) return;
    if (!this.config.url || !this.config.publishableKey || !/^https:\/\//i.test(this.config.url)) {
      throw new Error('La configuración de Supabase está incompleta. Revisá js/backend-config.js.');
    }
    this.url = this.config.url.replace(/\/+$/, '');
    // Cloud mode requires the user to enter the password at each app start.
    // This lets the existing local AES-GCM cache key be derived without
    // persisting a password or a long-lived bearer token on the device.
    this.session = null;
  },

  async request(path, { method = 'GET', body, query = '', headers = {}, auth = true } = {}) {
    if (!this.enabled) throw new Error('Falta configurar el backend de pruebas.');
    const token = auth && this.session ? this.session.access_token : this.config.publishableKey;
    const response = await fetch(`${this.url}${path}${query}`, {
      method,
      headers: {
        apikey: this.config.publishableKey,
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...headers
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const raw = await response.text();
    let result = null;
    if (raw) {
      try { result = JSON.parse(raw); }
      catch { result = raw; }
    }
    if (!response.ok) {
      const message = result && (result.message || result.msg || result.error_description || result.error);
      throw new Error(message || `El servidor respondió ${response.status}.`);
    }
    return result;
  },

  async signUp({ email, password, name, profession }) {
    const response = await this.request('/auth/v1/signup', {
      method: 'POST', auth: false,
      body: { email, password, data: { name, profession } }
    });
    if (!response.session) return { confirmationRequired: true, user: response.user };
    this.setSession(response.session);
    await this.loadWorkspace();
    return this.user;
  },

  async signIn(email, password) {
    const response = await this.request('/auth/v1/token?grant_type=password', {
      method: 'POST', auth: false, body: { email, password }
    });
    this.setSession(response);
    await this.loadWorkspace();
    return this.user;
  },

  setSession(session) {
    this.session = session ? {
      ...session,
      expires_at: session.expires_at || (session.expires_in ? Math.floor(Date.now() / 1000) + session.expires_in : undefined)
    } : null;
  },

  async refreshSession() {
    if (!this.session || !this.session.refresh_token) return null;
    const response = await this.request('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', auth: false, body: { refresh_token: this.session.refresh_token }
    });
    this.setSession(response);
    return response;
  },

  async ensureFreshSession() {
    if (!this.session) throw new Error('Tu sesión terminó. Ingresá nuevamente.');
    if (this.session.expires_at && this.session.expires_at * 1000 < Date.now() + 60000) {
      await this.refreshSession();
    }
  },

  async restoreSession() {
    if (!this.enabled || !this.session) return false;
    try {
      await this.ensureFreshSession();
      await this.loadWorkspace();
      return true;
    } catch {
      this.setSession(null);
      return false;
    }
  },

  async signOut() {
    try {
      if (this.session) await this.request('/auth/v1/logout', { method: 'POST' });
    } finally {
      this.setSession(null);
      this.user = this.community = this.membership = null;
      this.profiles = this.requests = [];
    }
  },

  async db(path, options = {}) {
    await this.ensureFreshSession();
    return this.request(`/rest/v1/${path}`, options);
  },

  async rpc(name, args = {}) {
    return this.db(`rpc/${name}`, { method: 'POST', body: args });
  },

  async loadWorkspace() {
    await this.ensureFreshSession();
    this.user = await this.request('/auth/v1/user');
    const profileRows = await this.db('profiles', {
      query: `?id=eq.${encodeURIComponent(this.user.id)}&select=id,name,email,profession`
    });
    const profile = profileRows[0] || {};
    this.user = { ...this.user, ...profile };
    const memberships = await this.db('community_members', {
      query: `?user_id=eq.${encodeURIComponent(this.user.id)}&select=id,community_id,role,status,joined_at,communities(id,name,created_by,share_agenda)`
    });
    this.membership = memberships.find(item => item.status === 'approved') || memberships[0] || null;
    this.community = this.membership && this.membership.communities
      ? { ...this.membership.communities, role: this.membership.role, status: this.membership.status, membershipId: this.membership.id }
      : null;
    if (this.community && this.community.status === 'approved' && this.community.role === 'Coordinador') {
      this.community.invite_code = await this.rpc('get_community_invite_code');
    }
    this.profiles = [];
    this.requests = [];
    if (this.community && this.community.status === 'approved') {
      const members = await this.db('community_members', {
        query: `?community_id=eq.${encodeURIComponent(this.community.id)}&select=id,user_id,role,status,joined_at,profiles(id,name,email,profession)`
      });
      this.profiles = members.map(item => ({ ...item.profiles, communityId: this.community.id, communityRole: item.role, communityStatus: item.status, membershipId: item.id, joinedAt: item.joined_at }));
      this.requests = members.filter(item => item.status === 'pending').map(item => ({ ...item.profiles, userId: item.user_id, membershipId: item.id, joinedAt: item.joined_at }));
    }
    if (window.DB && DB._cloudMode && DB._activeUserId === this.user.id) {
      DB._cloudUser = {
        ...this.user,
        communityId: this.community && this.community.id,
        communityRole: this.community ? this.community.role : 'Individual',
        communityStatus: this.community ? this.community.status : null,
        requestedCommunityId: this.community && this.community.status === 'pending' ? this.community.id : null
      };
    }
    return this.user;
  },

  async createCommunity(name, inviteCode) {
    await this.rpc('create_community', { p_name: name, p_invite_code: inviteCode });
    await this.loadWorkspace();
  },

  async requestMembership(code) {
    await this.rpc('request_community_membership', { p_invite_code: code });
    await this.loadWorkspace();
  },

  async cancelMembershipRequest(membershipId) {
    await this.rpc('cancel_community_request', { p_membership_id: membershipId });
    await this.loadWorkspace();
  },

  async decideMembership(membershipId, approved) {
    await this.rpc('decide_community_request', { p_membership_id: membershipId, p_approved: approved });
    await this.loadWorkspace();
  },

  async updateRole(membershipId, role) {
    await this.rpc('update_community_member_role', { p_membership_id: membershipId, p_role: role });
    await this.loadWorkspace();
  },

  async removeMember(membershipId) {
    await this.rpc('remove_community_member', { p_membership_id: membershipId });
    await this.loadWorkspace();
  },

  async setShareAgenda(enabled) {
    await this.rpc('set_community_agenda_sharing', { p_enabled: Boolean(enabled) });
    await this.loadWorkspace();
  },

  async updateProfile(profile) {
    await this.request('/auth/v1/user', {
      method: 'PUT',
      body: { email: profile.email, data: { name: profile.name, profession: profile.profession } }
    });
    const rows = await this.db('profiles', {
      query: `?id=eq.${encodeURIComponent(this.user.id)}&select=id,name,email,profession`
    });
    if (rows && rows[0]) this.user = { ...this.user, ...rows[0] };
    return this.user;
  },

  async loadRecords() {
    if (!this.community || this.community.status !== 'approved') return { patients: [], sessions: [], appointments: [] };
    const communityId = encodeURIComponent(this.community.id);
    const [patients, sessions, appointments] = await Promise.all([
      this.db('clinical_patients', { query: `?community_id=eq.${communityId}&select=id,created_by,payload,updated_at,version&order=updated_at.asc` }),
      this.db('clinical_reports', { query: `?community_id=eq.${communityId}&select=id,patient_id,author_id,payload,updated_at,version&order=updated_at.asc` }),
      this.config.allowAgendaSharing && this.community.share_agenda
        ? this.db('community_appointments', { query: `?community_id=eq.${communityId}&select=id,payload,updated_at,version&order=updated_at.asc` })
        : Promise.resolve([])
    ]);
    return {
      patients: patients.map(row => ({ ...row.payload, id: row.id, createdBy: row.created_by, _syncUpdatedAt: row.updated_at, _syncVersion: row.version })),
      sessions: sessions.map(row => ({ ...row.payload, id: row.id, patientId: row.patient_id, authorId: row.author_id, _syncUpdatedAt: row.updated_at, _syncVersion: row.version })),
      appointments: appointments.map(row => ({ ...row.payload, id: row.id, _syncUpdatedAt: row.updated_at, _syncVersion: row.version, _localFinancialData: false }))
    };
  },

  async saveRecord(table, record, extras = {}) {
    if (!this.community || this.community.status !== 'approved') throw new Error('Esperá a que el coordinador apruebe tu ingreso a la comunidad.');
    const { _syncUpdatedAt, _syncVersion, _localFinancialData, ...recordPayload } = record;
    const payload = { ...recordPayload };
    if (table === 'community_appointments') {
      ['paymentType', 'amount', 'paid', 'createdBy'].forEach(field => delete payload[field]);
    }
    const communityId = this.community.id;
    const isUpdate = Number.isInteger(_syncVersion);
    const body = { id: record.id, community_id: communityId, payload, ...extras };
    if (isUpdate) {
      const rows = await this.db(table, {
        method: 'PATCH',
        query: `?id=eq.${encodeURIComponent(record.id)}&community_id=eq.${encodeURIComponent(communityId)}&version=eq.${encodeURIComponent(_syncVersion)}&select=id,updated_at,version`,
        body,
        headers: { Prefer: 'return=representation' }
      });
      if (!rows || !rows.length) throw new Error('Este informe cambió en el otro celular. Actualizá la pantalla y revisá la versión antes de guardar.');
      record._syncUpdatedAt = rows[0].updated_at;
      record._syncVersion = rows[0].version;
      return;
    }
    const rows = await this.db(table, {
      method: 'POST', query: '?select=id,updated_at,version', body,
      headers: { Prefer: 'return=representation' }
    });
    if (rows && rows[0]) {
      record._syncUpdatedAt = rows[0].updated_at;
      record._syncVersion = rows[0].version;
    }
  },

  async deleteRecord(table, id, syncVersion) {
    if (!this.community || this.community.status !== 'approved') throw new Error('No tenés acceso a esta comunidad.');
    const versionFilter = Number.isInteger(syncVersion) ? `&version=eq.${encodeURIComponent(syncVersion)}` : '';
    const rows = await this.db(table, {
      method: 'DELETE',
      query: `?id=eq.${encodeURIComponent(id)}&community_id=eq.${encodeURIComponent(this.community.id)}${versionFilter}&select=id`,
      headers: { Prefer: 'return=representation' }
    });
    if (!rows || !rows.length) throw new Error('El registro cambió o ya no está disponible. Actualizá la pantalla antes de eliminarlo.');
  },

  async syncVault(previous, next) {
    if (!this.community || this.community.status !== 'approved') return;
    const syncCollection = async (before, after, table, extraFields, allowDelete = true) => {
      const oldRows = new Map((before || []).map(row => [row.id, row]));
      const newRows = new Map((after || []).map(row => [row.id, row]));
      for (const [id, row] of newRows) {
        const old = oldRows.get(id);
        if (!old || JSON.stringify({ ...old, _syncUpdatedAt: undefined, _syncVersion: undefined, _localFinancialData: undefined }) !== JSON.stringify({ ...row, _syncUpdatedAt: undefined, _syncVersion: undefined, _localFinancialData: undefined })) {
          const extras = Object.fromEntries(extraFields.map(field => [field, row[field]]));
          await this.saveRecord(table, row, extras);
        }
      }
      if (allowDelete) for (const [id, row] of oldRows) {
        if (!newRows.has(id)) await this.deleteRecord(table, id, row._syncVersion);
      }
    };
    // Insert/update parents first, remove reports before deleting their patient.
    await syncCollection(previous.patients, next.patients, 'clinical_patients', ['created_by'], false);
    await syncCollection(previous.sessions, next.sessions, 'clinical_reports', ['patient_id', 'author_id']);
    const nextPatientIds = new Set(next.patients.map(patient => patient.id));
    for (const patient of previous.patients) {
      if (!nextPatientIds.has(patient.id)) await this.deleteRecord('clinical_patients', patient.id, patient._syncVersion);
    }
    if (this.config.allowAgendaSharing && this.community.share_agenda) {
      const patientIds = new Set(next.patients.map(patient => patient.id));
      const shareableAppointments = next.appointments.filter(appointment => patientIds.has(appointment.patientId));
      const previousSharedAppointments = previous.appointments.filter(appointment => Number.isInteger(appointment._syncVersion));
      await syncCollection(previousSharedAppointments, shareableAppointments, 'community_appointments', []);
    }
  }
};
