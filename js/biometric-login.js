/* ===== ANDROID BIOMETRIC LOGIN BRIDGE ===== */
window.BiometricLogin = {
  _pending: new Map(),
  _nextRequestId: 0,

  isAvailable() {
    try {
      return Boolean(window.CoSessionBiometric && window.CoSessionBiometric.isAvailable());
    } catch (error) {
      return false;
    }
  },

  hasCredential() {
    try {
      return Boolean(window.CoSessionBiometric && window.CoSessionBiometric.hasCredential());
    } catch (error) {
      return false;
    }
  },

  enable(credential) {
    return this._request('enroll', JSON.stringify(credential));
  },

  async unlock() {
    const result = await this._request('unlock');
    let credential;
    try {
      credential = JSON.parse(result);
    } catch (error) {
      throw new Error('No se pudo leer el acceso biométrico. Ingresá con tu contraseña.');
    }
    if (!credential || typeof credential.email !== 'string' || typeof credential.password !== 'string') {
      throw new Error('El acceso biométrico no corresponde a una cuenta válida.');
    }
    return credential;
  },

  disable() {
    return this._request('disable');
  },

  _request(method, payload) {
    const nativeBridge = window.CoSessionBiometric;
    if (!nativeBridge || typeof nativeBridge[method] !== 'function') {
      return Promise.reject(new Error('El acceso biométrico solo está disponible en la APK Android.'));
    }
    const requestId = `biometric-${Date.now()}-${++this._nextRequestId}`;
    return new Promise((resolve, reject) => {
      this._pending.set(requestId, { resolve, reject });
      try {
        if (payload === undefined) nativeBridge[method](requestId);
        else nativeBridge[method](requestId, payload);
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
    else pending.reject(new Error(result || 'No se pudo completar la autenticación biométrica.'));
  }
};
