/*
 * CoSesión backend settings.
 * The Supabase URL and publishable (anon) key are client-side identifiers, not
 * service-role secrets. Access is enforced by PostgreSQL RLS policies.
 * Keep an empty URL to use the existing device-local demo mode.
 */
window.COSESION_BACKEND_CONFIG = Object.freeze({
  provider: 'supabase',
  url: '',
  publishableKey: '',
  allowAgendaSharing: true
});
