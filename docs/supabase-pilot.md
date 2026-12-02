# Piloto de CoSesión con Supabase

Este piloto agrega sincronización en línea de fichas y evoluciones **solo entre integrantes aprobados de la misma comunidad**. La agenda se mantiene privada al principio; el coordinador puede activarla en el panel de comunidad. Facturación, perfil privado y preferencias de notificación siguen siendo locales.

## Qué falta para conectar un proyecto

1. Crear un proyecto de Supabase y configurar autenticación por correo/contraseña. Para pruebas, usar dos cuentas con correos que puedan confirmar.
2. Abrir el SQL Editor y ejecutar `supabase/migrations/202612020001_pilot_community_sync.sql` completo.
3. En `js/backend-config.js`, completar `url` y `publishableKey` del proyecto. La clave debe ser la publishable/anon del cliente; **nunca** usar `service_role` en la web ni en el APK.
4. Publicar el sitio y compilar un APK nuevo. En la APK, `INTERNET` ya está habilitado para las peticiones HTTPS.
5. Crear dos cuentas, crear la comunidad desde una, copiar su código, solicitar ingreso desde la otra y aprobarla desde el panel del coordinador.
6. Probar creación, edición, borrado y conflicto de una ficha/evolución en ambos celulares. La app vuelve a consultar el servidor al abrir Inicio, Pacientes, una ficha o Agenda. Para ver cambios estando en la misma pantalla, volver a entrar en ella o recargar.

La migración aplica políticas RLS en el servidor. Solo Coordinador/Profesional pueden crear o editar fichas e informes; Analista puede leerlos; Recepcionista y Observador no descargan datos clínicos en este piloto. El APK no puede saltarse estas reglas con una petición directa.

## Comportamiento y límites del piloto

- Requiere conexión a internet para iniciar sesión y sincronizar. Las fichas de la nube se actualizan al navegar entre secciones; no hay sincronización en tiempo real ni cola de escritura offline.
- Si dos profesionales editaron la misma ficha desde la última consulta, la segunda escritura se rechaza por su versión de fila y la app pide actualizar para evitar pisar silenciosamente el cambio.
- Los informes se almacenan como datos estructurados en Postgres; esta versión no sincroniza archivos adjuntos.
- Los datos de salud se guardan en el backend autenticado con transporte HTTPS y controles RLS. El cifrado local existente sigue protegiendo la copia de este dispositivo; no es cifrado de extremo a extremo, por lo que el proveedor administra el cifrado de la base.
- La agenda solo se sincroniza si `allowAgendaSharing` está activo y el coordinador marcó “Compartir agenda”. Al activarla, la app pide confirmación antes de combinar turnos locales vinculados a pacientes de la comunidad. Solo Coordinador/Profesional puede usar la agenda compartida en este piloto. Montos, estado de cobro y tipo de cobertura no se envían al servidor. Al apagarla, los turnos dejan de ser accesibles por la app para el resto; permanecen en la base para que un coordinador pueda decidir su retención.
- Las cuentas, contraseñas, CUD, notas, informes y cualquier dato personal real no deben cargarse hasta completar pruebas de permisos, política de acceso, consentimiento, backup y restauración con la persona responsable del tratamiento.

## Backups

Sincronización no es backup. El plan gratuito de Supabase no crea backups automáticos descargables. La guía de Supabase recomienda exportar regularmente y mantener copias fuera del proyecto. El script `scripts/backup-supabase.ps1` cifra un dump de las tablas de la app con `age` y guarda el archivo fuera del repositorio.

Antes de usar datos reales, elegir y documentar una de estas dos opciones:

- **Respaldo gestionado:** plan con backups automáticos diarios y procedimiento de restauración probado. Supabase conserva 7 días de backups diarios en Pro. Los backups de base de datos no incluyen objetos de Storage; este piloto no almacena adjuntos.
- **Respaldo gratuito manual:** instalar Supabase CLI y `age`, definir `COSESION_SUPABASE_DB_URL` y `COSESION_BACKUP_AGE_RECIPIENT`, ejecutar el script a diario y copiar los `.age` a un destino separado del proyecto y del dispositivo. El dump CLI predeterminado excluye los esquemas gestionados `auth` y `storage`: protege los registros de la app para una recuperación controlada en el proyecto existente, pero **no** sustituye al backup completo del proyecto ni restaura por sí solo las cuentas de autenticación.

Para preparar la clave de cifrado fuera del repositorio:

```powershell
age-keygen -o "$env:USERPROFILE\age-cosesion-key.txt"
```

Guardar la clave privada fuera del celular y del proyecto; cargar el valor público `age1...` en `$env:COSESION_BACKUP_AGE_RECIPIENT` y la cadena de conexión en `$env:COSESION_SUPABASE_DB_URL`. Nunca subir estos valores a GitHub. Ensayar la restauración primero en un proyecto desechable. No guardar volcados `.sql` sin cifrar.

## Configuración de la APK

La URL y clave publishable son configuración pública de cliente, pero el acceso a los datos depende de la migración RLS. El APK empaqueta `js/backend-config.js`; después de modificarlo hay que generar e instalar un APK nuevo. No se incluyen secretos administrativos en el APK.
