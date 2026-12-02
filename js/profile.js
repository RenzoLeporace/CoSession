/* ===== USER PROFILE ===== */
function renderProfile() {
  const user = DB.getUser();
  if (!user) { Router.navigate('/entrar'); return; }
  const hasBiometricCredential = window.CoSessionBiometric && BiometricLogin.hasCredential();
  const biometricAvailable = window.CoSessionBiometric && BiometricLogin.isAvailable();
  const notificationsAvailable = LocalNotifications.isAvailable();
  const notificationsEnabled = notificationsAvailable && LocalNotifications.areEnabled();
  const biometricSection = window.CoSessionBiometric ? `
    <div class="section-card">
      <div class="section-card-header"><h2>${Icons.fingerprint} Acceso con huella</h2></div>
      <div class="section-card-body biometric-settings">
        <p>${hasBiometricCredential
          ? 'El acceso biométrico está activado en este dispositivo.'
          : 'Activá el acceso biométrico para volver a entrar sin escribir tu contraseña cada vez.'}</p>
        ${hasBiometricCredential
          ? `<button class="btn btn-outline btn-sm" onclick="disableBiometricLogin()">Desactivar huella</button>`
          : (biometricAvailable
            ? `<button class="btn btn-primary btn-sm" onclick="showBiometricSetup()">${Icons.fingerprint} Activar huella</button>`
            : '<span class="form-hint">No hay biometría fuerte configurada o disponible en este dispositivo. Podés seguir entrando con contraseña.</span>')}
      </div>
    </div>` : '';
  const notificationSection = notificationsAvailable ? `
    <div class="section-card">
      <div class="section-card-header"><h2>${Icons.bell} Notificaciones locales</h2></div>
      <div class="section-card-body biometric-settings">
        <p>${notificationsEnabled
          ? 'Las notificaciones del sistema están activadas. Los turnos avisan 30 minutos antes.'
          : 'Activá las notificaciones para recibir avisos de turnos y facturas aunque la app esté cerrada.'}</p>
        ${notificationsEnabled
          ? '<span class="badge badge-green">Activadas</span>'
          : '<button class="btn btn-primary btn-sm" onclick="enableLocalNotifications()">Activar notificaciones</button>'}
      </div>
    </div>` : '';

  const content = `
    <div class="app-page-header">
      <div>
        <h1>Mi perfil</h1>
        <p class="app-page-subtitle">Actualizá tus datos personales y profesionales. El teléfono y los datos de institución se cifran en este dispositivo.</p>
      </div>
      <button class="btn btn-outline btn-sm" onclick="handleLogout()">${Icons.logout} Cerrar sesión</button>
    </div>
    <div class="section-card">
      <div class="section-card-header"><h2>${Icons.user} Datos personales y profesionales</h2></div>
      <div class="section-card-body">
        <form class="auth-form" id="profileForm" onsubmit="saveProfile(event)">
          <div class="auth-row-2">
            <div class="form-group">
              <label class="form-label" for="profileName">Nombre y apellido</label>
              <input id="profileName" class="form-input" maxlength="100" required autocomplete="name" value="${escapeHTML(user.name)}">
            </div>
            <div class="form-group">
              <label class="form-label" for="profileEmail">Correo electrónico</label>
              <input id="profileEmail" type="email" class="form-input" maxlength="254" required autocomplete="email" value="${escapeHTML(user.email)}">
            </div>
          </div>
          <div class="auth-row-2">
            <div class="form-group">
              <label class="form-label" for="profileProfession">Profesión</label>
              <select id="profileProfession" class="form-select">
                ${['Psicopedagogo/a', 'Psicólogo/a', 'Fonoaudiólogo/a', 'Terapeuta', 'Coach', 'Otro'].map(profession =>
                  `<option value="${profession}" ${user.profession === profession ? 'selected' : ''}>${profession}</option>`
                ).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="profilePhone">Teléfono</label>
              <input id="profilePhone" type="tel" class="form-input" maxlength="40" autocomplete="tel" value="${escapeHTML(user.phone || '')}">
            </div>
          </div>
          <div class="auth-row-2">
            <div class="form-group">
              <label class="form-label" for="profileInstitution">Institución / consultorio</label>
              <input id="profileInstitution" class="form-input" maxlength="120" autocomplete="organization" value="${escapeHTML(user.institution || '')}">
            </div>
            <div class="form-group">
              <label class="form-label" for="profileInstitutionRole">Cargo o función</label>
              <input id="profileInstitutionRole" class="form-input" maxlength="100" placeholder="Ej: Coordinación clínica" value="${escapeHTML(user.institutionRole || '')}">
            </div>
          </div>
          <div class="form-group">
            <label class="form-label" for="profileRegistration">Matrícula profesional (opcional)</label>
            <input id="profileRegistration" class="form-input" maxlength="60" value="${escapeHTML(user.professionalRegistration || '')}">
          </div>
          <div class="form-group">
            <label class="form-label">Rol en la comunidad</label>
            <input class="form-input" value="${escapeHTML(user.communityRole || 'Individual')}" disabled>
            <span class="form-hint">El coordinador administra los roles de la comunidad.</span>
          </div>
          <button type="submit" class="btn btn-primary">${Icons.check} Guardar cambios</button>
        </form>
      </div>
    </div>
    ${biometricSection}
    ${notificationSection}`;
  document.getElementById('app').innerHTML = Components.appLayout('perfil', content);
}

async function saveProfile(event) {
  event.preventDefault();
  const name = document.getElementById('profileName').value.trim();
  const email = document.getElementById('profileEmail').value.trim().toLowerCase();
  if (!name || !email) {
    showToast('Completá tu nombre y correo electrónico', 'error');
    return;
  }

  try {
    await DB.updateProfile({
      name,
      email,
      profession: document.getElementById('profileProfession').value,
      phone: document.getElementById('profilePhone').value,
      institution: document.getElementById('profileInstitution').value,
      institutionRole: document.getElementById('profileInstitutionRole').value,
      professionalRegistration: document.getElementById('profileRegistration').value
    });
    showToast('Perfil actualizado', 'success');
    renderProfile();
  } catch (error) {
    showToast(error.message || 'No se pudo guardar el perfil', 'error');
  }
}

function showBiometricSetup() {
  if (!window.BiometricLogin || !BiometricLogin.isAvailable()) {
    showToast('La huella no está disponible en este dispositivo', 'error');
    return;
  }
  const modalHtml = Components.modal(
    'Activar acceso con huella',
    `
    <p>Confirmá tu contraseña una vez. Se guardará protegida por Android y solo podrá recuperarse tras validar tu huella.</p>
    <div class="form-group">
      <label class="form-label" for="biometricPassword">Contraseña de CoSesión</label>
      <input id="biometricPassword" type="password" class="form-input" autocomplete="current-password" required>
    </div>`,
    `
    <button class="btn btn-ghost" onclick="document.querySelector('.modal-overlay').remove()">Cancelar</button>
    <button class="btn btn-primary" onclick="enableBiometricLogin()">Continuar</button>
    `
  );
  document.body.insertAdjacentHTML('beforeend', modalHtml);
  document.getElementById('biometricPassword').focus();
}

async function enableBiometricLogin() {
  const input = document.getElementById('biometricPassword');
  let password = input.value;
  input.value = '';
  try {
    const currentUser = DB.getUser();
    const account = currentUser && DB.getUsers().find(user => user.id === currentUser.id);
    if (!password || !account || !await DB.unlockUser(account, password)) {
      showToast('La contraseña ingresada no es correcta', 'error');
      return;
    }
    const credential = { email: account.email, password };
    try {
      await BiometricLogin.enable(credential);
    } finally {
      credential.password = '';
    }
    document.querySelector('.modal-overlay').remove();
    showToast('Acceso con huella activado en este dispositivo', 'success');
    renderProfile();
  } catch (error) {
    showToast(error.message || 'No se pudo activar el acceso biométrico', 'error');
  } finally {
    password = '';
  }
}

async function disableBiometricLogin() {
  try {
    await BiometricLogin.disable();
    showToast('Acceso con huella desactivado', 'success');
    renderProfile();
  } catch (error) {
    showToast(error.message || 'No se pudo desactivar el acceso biométrico', 'error');
  }
}

async function enableLocalNotifications() {
  try {
    const granted = await LocalNotifications.requestPermission();
    if (!granted) {
      showToast('No se habilitaron las notificaciones. Podés permitirlas desde los ajustes de Android.', 'info');
      renderProfile();
      return;
    }
    await LocalNotifications.sync();
    showToast('Notificaciones locales activadas', 'success');
    renderProfile();
  } catch (error) {
    showToast(error.message || 'No se pudieron activar las notificaciones', 'error');
  }
}
