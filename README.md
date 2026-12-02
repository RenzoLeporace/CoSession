# CoSesión · Agenda al minuto, CUD y evoluciones en comunidad

**CoSesión** es una aplicación web (instalable como PWA en celular) pensada para psicopedagogos, psicólogos y centros interdisciplinarios (como *Integrarte*).

## Demo

La aplicación está publicada en [GitHub Pages](https://renzoleporace.github.io/CoSession/).

## Funcionalidades principales

- **Horarios exactos al minuto**: Agendá turnos en cualquier minuto (por ejemplo `16:20`), sin grilla fija cada 30 minutos.
- **Especialidades**: Incluye Psicopedagogo/a, Psicólogo/a, Fonoaudiólogo/a, Terapeuta, Coach y más.
- **Obra Social / Particular y CUD**: Distinción clara de cobertura y registro de condición frente al Certificado Único de Discapacidad (CUD).
- **Facturación e historial**: Registro local de comprobantes internos, estado de pago, descarga directa en PDF e informes financieros.
- **Evoluciones por sesión**: Registro clínico de qué se trabajó en cada encuentro.
- **Comunidades con aprobación**: Un usuario crea la comunidad como coordinador. Los ingresos por código quedan pendientes hasta que el coordinador los acepte.
- **Roles y permisos**: Coordinador, Profesional, Analista, Recepcionista y Observador. Solo el coordinador administra solicitudes y roles; los permisos también limitan el acceso a agenda, facturación, directorio y fichas clínicas.
- **Recordatorios configurables en Android**: Turnos, evoluciones pendientes, comprobantes sin cobrar y comprobantes pendientes de ARCA. Cada grupo se puede activar o desactivar y permite elegir plazos; cada plazo seleccionado programa un aviso.
- **Instalable en el celular**: Soporte PWA (`manifest.json`).

## Seguridad y alcance de la demo

- Las contraseñas se derivan con PBKDF2-SHA-256 (310.000 iteraciones y sal aleatoria); nunca se guardan en texto plano.
- Fichas, evoluciones, turnos y datos profesionales privados del perfil (teléfono, institución, cargo y matrícula) se cifran con AES-GCM en el almacenamiento local y se desbloquean al ingresar la contraseña.
- El historial de facturación y sus datos se cifran también en el almacenamiento local. Los comprobantes son registros internos: la demo no emite facturas fiscales ni se integra con ARCA/AFIP.
- Los comprobantes y los informes PDF se generan localmente en el navegador; no se envían datos de pacientes a un servicio de generación de documentos.
- Con la configuración vacía, el modo local usa `localStorage`: cuentas, aprobaciones y roles solo existen en el navegador actual. No hay sincronización entre dispositivos ni intercambio de fichas entre cuentas. Los permisos de interfaz no reemplazan controles de acceso en un servidor.
- No usar con información clínica real ni como sistema de producción. Para colaboración real se necesita un backend con autenticación y autorización del lado del servidor, almacenamiento cifrado y gestión de claves.
- Si el navegador contiene datos de una versión anterior, la app intenta cifrarlos durante la actualización con las contraseñas que estaban guardadas localmente. Si la migración no puede completarse, muestra un error y no carga esos datos.

## APK Android local

- El proyecto nativo está en `android/`. Requiere Android Studio/SDK con Android 14 (API 34), JDK 17 o superior y conexión para descargar Gradle y las dependencias en la primera compilación.
- Desde Windows, abrí una terminal en `android` y ejecutá `.\gradlew.bat assembleDebug` (o abrí esa carpeta en Android Studio). El APK de prueba queda en `android/app/build/outputs/apk/debug/app-debug.apk`.
- La aplicación empaqueta los archivos web y los sirve desde un origen HTTPS local; no necesita conexión a internet para funcionar. Para instalar el APK con ADB, desde `android`: `adb install -r app/build/outputs/apk/debug/app-debug.apk`.
- Para activar la huella, iniciá sesión, abrí Perfil y confirmá la contraseña de CoSesión. La credencial queda cifrada con una clave de Android Keystore que exige biometría fuerte para cada uso. Si la huella deja de estar disponible, se puede ingresar con contraseña y volver a configurar el acceso.
- En Perfil podés habilitar las notificaciones del sistema y configurar por separado los avisos de turnos (24 h, 1 h, 30 min o 10 min antes), evoluciones pendientes (1, 24 o 48 h después del turno), cobros pendientes (24 h, 3 o 7 días después del registro) y emisión en ARCA (30 min, 24 o 48 h después). Cada plazo seleccionado agrega un aviso; los avisos de cobro y evolución se cancelan al registrar el cambio correspondiente. Android puede demorar avisos por ahorro de batería.
- La cuenta y los datos de la APK se guardan por separado de los del navegador/GitHub Pages. No se sincronizan ni se migran automáticamente; hay que crear o abrir la cuenta en la APK.
- El APK es una compilación de depuración, adecuada para instalar y probar, no una publicación firmada para Play Store.

## Piloto de sincronización con base real

- La app conserva el modo local cuando `js/backend-config.js` no tiene URL ni clave.
- Para probar sincronización entre dispositivos, ver [docs/supabase-pilot.md](docs/supabase-pilot.md). El piloto usa Supabase Auth y Postgres con RLS; solo integrantes aprobados de una misma comunidad comparten informes. Agenda es opcional y la activa el coordinador.
- No usar datos clínicos reales hasta configurar y probar backups y restauración. La app no pone una clave administrativa en el cliente. El plan gratuito no ofrece backups automáticos; el procedimiento cifrado está en `scripts/backup-supabase.ps1`.
