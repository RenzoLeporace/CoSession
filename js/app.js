/* ===== APP INIT & ROUTING ===== */

// Register all routes
Router.register('/', () => renderLanding());
Router.register('/entrar', () => renderLogin());
Router.register('/crear-cuenta', () => renderSignup());
async function renderWithCloudRefresh(render) {
  if (DB._cloudMode) {
    try { await DB.refreshCloudRecords(); }
    catch (error) { showToast(error.message || 'No se pudieron actualizar los informes', 'error'); }
  }
  render();
}

Router.register('/app', () => renderWithCloudRefresh(renderDashboard));
Router.register('/agenda', () => renderWithCloudRefresh(() => AppAgenda.render()));
Router.register('/pacientes', () => renderWithCloudRefresh(renderPatients));
Router.register('/paciente/:id', (parts, params) => renderWithCloudRefresh(() => renderPatientDetail(params.id)));
Router.register('/comunidad', () => renderCommunity());
Router.register('/perfil', () => renderProfile());
Router.register('/facturacion', () => AppBilling.render());

DB.initialize().then(() => {
  if (!DB.getUser() && DB.getLockedUser() && (!window.location.hash || window.location.hash === '#/' || window.location.hash === '#')) {
    window.location.hash = '#/entrar';
  }
  Router.init();
}).catch(error => {
  const app = document.getElementById('app');
  app.textContent = `No se pudo preparar el almacenamiento seguro: ${error.message}`;
});
