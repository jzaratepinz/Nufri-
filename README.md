# Control de jornada Nufri 2027

**© 2026 Jhon Zarate. Todos los derechos reservados.**  
Autor y titular del proyecto: Jhon Zarate.

App estática para registrar jornadas, gastos y tarifas por mes. La interfaz se publica en GitHub Pages y sincroniza los datos de cada cuenta con Supabase.

## Funciones

- Calendario mensual y vista de lista con Entrada, Salida, almuerzo y observaciones.
- Cálculo de horas solo cuando entrada y salida están completas; el total semanal aparece al final de cada semana.
- Importación de un Excel al año seleccionado, conservando mes y día de las fechas de origen.
- Resumen mensual de horas, valor en euros y COP, gastos y disponible estimado.
- Registro de gastos por categoría y tipo de cambio EUR/COP de referencia de Frankfurter.
- Registro y acceso independiente para cada usuario, con datos privados por cuenta.
- Perfil con nombre, avatar y cambio de contraseña. Área de administración para ver cuentas y establecer contraseñas temporales.
- Referencias informativas al marco laboral español.

## Supabase: tabla y roles

1. Abre **SQL Editor** en el proyecto Supabase y ejecuta el archivo [supabase/schema.sql](supabase/schema.sql). Además de la tabla de jornadas, crea la tabla de administradores con RLS: cada sesión solo puede consultar su propio rol.
2. Registra tu cuenta en Nufri y confirma el correo.
3. Abre [supabase/bootstrap_admin.sql](supabase/bootstrap_admin.sql), sustituye `REEMPLAZA_POR_TU_CORREO` por el correo exacto de tu cuenta confirmada y ejecuta el bloque en SQL Editor. No configures ese paso para otra dirección; las cuentas nuevas nunca pueden concederse el rol administrador desde la app.
4. Despliega la función privada desde la raíz del repositorio. Si aún no lo has hecho, inicia sesión en Supabase CLI con `supabase login`; luego ejecuta `supabase functions deploy admin-users --project-ref loiyohgcgcgdjrkrbpgm`.
5. La función lee las variables integradas `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEYS` y `SUPABASE_SECRET_KEYS` (con compatibilidad con las variables legacy `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY`). Supabase las proporciona al entorno Edge Functions. **Nunca copies una clave secret/service role a GitHub ni al HTML.**

La Edge Function requiere `verify_jwt = false` en `supabase/config.toml` para aceptar las claves JWT actuales de Supabase. Eso no desactiva el control de acceso de la función: se valida cada sesión con `auth.getUser()` y se comprueba el rol del solicitante en `app_admins` antes de usar los privilegios del backend. Un administrador puede restablecer la contraseña de una cuenta ordinaria. Las cuentas administradoras, incluida la propia, deben usar **Mi perfil** o **Olvidé mi contraseña**. Los cambios de contraseña administrativos siguen usando la clave de servicio exclusivamente en la función. Mantén activa la confirmación de correo para el alta pública.

La lista y las respuestas administrativas se sirven con `Cache-Control: no-store, private`. El origen web autorizado por defecto es `https://jzaratepinz.github.io`; para un dominio adicional controlado por el propietario, configura `NUFRI_ADMIN_ALLOWED_ORIGINS` como lista de orígenes exactos separados por coma. CORS no sustituye la comprobación de identidad ni de rol. No guardes registros de contraseñas o tokens; el repositorio no contiene credenciales privadas.

Los cambios de JavaScript/HTML se publican por GitHub Pages. Las restricciones de la función y los permisos SQL requieren, por separado, desplegar `admin-users` y aplicar `supabase/schema.sql` en el proyecto correcto tras validarlo en un entorno de prueba. Una comprobación local no confirma que producción esté configurada con estas políticas.

### Aislamiento de datos en el dispositivo

Los datos locales conservan un propietario de cuenta. Si inicia sesión otra cuenta en el mismo navegador, la app separa la caché de la primera y carga los registros de la segunda; no copia automáticamente las jornadas locales de una persona a otra. Los datos remotos se guardan en `attendance_months` bajo RLS por `user_id`.

## Publicación

GitHub Pages publica `index.html`, `manifest.webmanifest` y los iconos desde `main`. Los cambios de la interfaz se publican al actualizar la rama principal. La Edge Function se despliega por separado en Supabase.

## Documentación técnica

- `index.html` contiene la estructura y los controles. La lógica y los estilos adicionales viven en los módulos indicados abajo.
- `reset-password.html` valida el enlace de recuperación, permite establecer una contraseña nueva y devuelve a la persona al inicio de sesión.
- `forgot-password.html` solicita el correo y muestra el estado de envío del enlace de recuperación.
- `supabase/schema.sql` define tablas y políticas RLS. `supabase/bootstrap_admin.sql` asigna el rol administrador a la cuenta confirmada que el propietario indique.
- `supabase/functions/admin-users/index.ts` comprueba el token y el rol del solicitante en el servidor; usa la clave service role solo en el entorno privado de Supabase para consultar cuentas y restablecer contraseñas.
- Los datos de jornadas, gastos, tasas y avatar se sincronizan por cuenta. No almacenar contraseñas en `localStorage`.
- `manifest.webmanifest` y `nufri-icon.svg` configuran instalación e icono.

## Notas

La tasa EUR/COP es una referencia pública y puede tener retraso; no es una cotización bancaria exacta ni en tiempo real. Las notas laborales son generales y no reemplazan contrato, convenio colectivo ni asesoramiento profesional.

## Autoría y derechos

El proyecto y su código se atribuyen a **Jhon Zarate**. El aviso de copyright identifica la autoría del trabajo; no concede permiso para reutilizar, modificar o redistribuir el código. Para usar una licencia de software específica, el titular debe añadir una licencia elegida por él.


## Cambios de la revisión de 2027

- Usa **Registrar jornada** desde arriba, o **Calendario / Lista** para editar el mismo registro. Las pausas se introducen en minutos; marca «Termina al día siguiente» cuando corresponda. Un subtotal de semana solo incluye los días del mes mostrado.
- **Acciones → Descargar respaldo** guarda un JSON restaurable del espacio activo (jornadas, gastos y tarifas, no la sesión ni el avatar). **Exportar mes CSV** genera un informe, no una copia restaurable. Guarda el JSON en un lugar privado.
- Excel valida primero el archivo y el año elegido. La vista previa indica conjuntos que cambiarían. No se escribe ningún periodo antes de la confirmación y validación completa. La restauración reemplaza conjuntos coincidentes con confirmación; no toca otros periodos.
- Invitado y cada cuenta almacenan sus datos por separado. Al cerrar sesión ya no se muestra el contenido de la cuenta. Las copias de una cuenta siguen en su espacio local; esto no equivale a cifrado en un equipo compartido. No se mezclan automáticamente con invitado.
- Los cambios de una cuenta y su cola se guardan en el mismo sobre local. Al sincronizar, se compara la versión del registro con `updated_at` y se conserva la edición local si hay conflicto hasta que se elija qué versión usar. La cola local no sustituye a un respaldo. No hay que desplegar SQL nuevo para esta versión. **Recarga todas las pestañas antiguas antes de editar**: una versión anterior no aplica la comprobación de versiones.
- Después de la primera carga en línea se puede abrir la interfaz sin red. El inicio o la verificación de una cuenta, el correo, Excel si no se cargó previamente y el cambio de referencia pueden requerir conexión. Si la cuenta no se puede verificar, sus datos no aparecen en el espacio invitado.

### Módulos y pruebas

- `nufri-rules.js`: validación y cálculo común de jornadas, resumen y claves por periodo.
- `attendance.js`: calendario/lista, editor, gastos, tipo de cambio y flujo de archivos. Excel usa la misma regla de horas. La importación construye un plan y lo entrega como lote al almacenamiento.
- `auth.js`: identidad, sesiones, perfiles, almacenamiento por espacio, conflictos y sincronización. `nufri-config.js` contiene solo la configuración pública de cliente y la solicitud compartida de recuperación.
- `index.html` y `redesign.css`: estructura y variantes responsive; `service-worker.js` guarda únicamente archivos públicos del sitio, no respuestas de Supabase.
- `node --test tests/auth.test.cjs tests/data-import.cjs`: almacenamiento y servicios simulados, comprobación de aislamientos, conflictos, Excel y respaldo. `node tests/browser.cjs` (con Playwright instalado) verifica la interfaz sin usar servicios reales.

### Perfil: foto, identidad y seguridad

- Con sesión iniciada, abre **Mi perfil** desde el avatar de la cabecera. El lápiz ofrece elegir una foto o archivo, tomar una foto en dispositivos táctiles compatibles o quitar una foto existente. JPG y PNG hasta 8 MB son las opciones recomendadas; la compatibilidad con otros formatos depende del navegador. La foto se recorta y guarda primero en el espacio actual; el indicador de sincronización informa del envío a la nube.
- **Editar nombre** cambia el nombre visible. **Cambiar contraseña** pide escribir la nueva contraseña dos veces; el perfil no guarda esos campos como parte de sus datos locales.
- La sección **Administrar cuentas** sigue disponible solo para administradores. Esta actualización no requiere cambios de configuración ni migraciones SQL en Supabase.

### Correcciones de importación y respaldo

- Al reimportar Excel, la vista previa muestra el importe anterior y el nuevo para los gastos de Excel que coincidan en mes y categoría. El cambio se aplica solo al confirmar, incluso si ese importe se editó en Nufri. Los demás gastos y sus descripciones se conservan. Si dejas vacía la celda de Mercado o Vuelo, el gasto existente no cambia; si escribes cero, verás una propuesta para quitarlo.
- Un respaldo JSON se valida completo antes de restaurar. Se admiten turnos nocturnos y notas sin horas. Si una jornada tiene horas iguales o incompletas, o una pausa inválida, se muestra el mes y día y no se reemplaza ningún dato. Guarda el archivo original para revisar el registro señalado o prueba otro respaldo.

### Apariencia y navegación

El tablero usa la paleta Obsidiana y acero (negro, gris y blanco) y respeta el modo claro u oscuro del dispositivo. Los selectores de mes, año y categoría siguen usando el control nativo, con estilos unificados. Calendario y Lista abren el mismo editor; el calendario distingue hoy, notas, jornadas con horas y domingos. El editor muestra las horas netas antes de guardar y usa la misma validación que el guardado. Descargas, importaciones y eliminaciones están separadas dentro de Acciones.

### Registrar más rápido

- Nufri recuerda el último mes y si elegiste Calendario o Lista, en este navegador. En la primera visita abre el mes actual si está dentro de los años disponibles.
- **Lista → Mostrar** permite ver todos los días, solo días con registro (incluye observaciones) o solo los días sin registro. **Buscar en las notas** no distingue mayúsculas ni tildes. Los filtros no cambian el resumen ni los archivos de exportación.
- En el editor, **Turnos rápidos** copia las horas y la pausa de la última jornada guardada o de un favorito de día o noche. Los ejemplos se pueden reemplazar en **Configurar favoritos**. No se copia la fecha ni la nota, y no se registra una jornada hasta pulsar **Guardar jornada**. Los favoritos quedan separados por espacio de invitado/cuenta y no forman parte del respaldo de jornadas.

### Cómo está organizada la aplicación

GitHub Pages sirve el sitio estático desde la raíz de `main` bajo `/Nufri-/`. No instala ni despliega la base de datos: Supabase mantiene la autenticación, la sincronización y los permisos por separado. El navegador usa configuración de cliente; no incluir secretos ni claves de servicio en los archivos publicados.

| Área | Archivo |
| --- | --- |
| Estructura del tablero y formularios | `index.html` |
| Estilos | `base.css` (base), `redesign.css` (distribución), `modern.css` (Obsidiana y acero), `profile.css` y `shift-favorites.css` (componentes) |
| Jornadas, calendario, Lista, gastos y resumen | `attendance.js` |
| Importación Excel, respaldo/restauración JSON, descarga CSV y acciones de datos | `attendance-files.js` |
| Reglas de horas, resumen y claves de periodos | `nufri-rules.js` |
| Perfil, identidad, acceso y sincronización de cuentas | `auth.js` y `nufri-config.js` |
| Turnos rápidos y favoritos | `shift-favorites.js` |
| Solicitud y cambio de contraseña | `forgot-password.html` / `reset-password.html`, con `recovery.css`, `recovery-common.js` y sus scripts específicos |
| Acceso sin conexión | `manifest.webmanifest`, `register-worker.js` y `service-worker.js` |

No hace falta separar cada botón en un archivo. Los ficheros externos agrupan responsabilidades que cambian juntas; se conservan los ID y las rutas de GitHub Pages. La caché solo incluye archivos públicos del tablero. Recuperación, datos privados y solicitudes a Supabase no están en esa lista.

### Verificación antes de publicar

1. Ejecutar `node --test tests/auth.test.cjs tests/data-import.cjs tests/structure.cjs`.
2. Con Playwright y navegador instalados: `node tests/browser.cjs`. Sirve una copia local bajo `/Nufri-/` para detectar rutas que se rompan en GitHub Pages. No usa cuentas reales. Se puede pasar `CHROMIUM_PATH` y, con WebKit instalado, `NUFRI_WEBKIT=1`.
3. Si cambia un recurso cacheado, actualizar la versión en HTML y en el service worker. La prueba de estructura verifica que la lista contiene todos los recursos locales del tablero, que no haya IDs duplicados y que los flujos de cuenta no queden cacheados.
4. Verificar que GitHub Pages responde y sirve los mismos archivos y versiones del commit publicado. La cámara de iPhone y el correo/Supabase reales requieren una prueba aparte autorizada.

### Oportunidades pendientes

- **Primero, sincronización legible:** mostrar mes, día y valores distintos en el conflicto antes de que la persona elija; conservar una copia recuperable de la versión descartada. Probar dos dispositivos editando días diferentes y el mismo día. Es una mejora del flujo de datos, no parte de la separación de archivos.
- **Evitar perder borradores:** avisar antes de cerrar o cambiar de día cuando hay campos modificados. Separar «Guardar», «Cancelar» y «Eliminar» sin depender solo del color.
- **Unificar la apariencia instalada:** la pantalla de inicio ya usa Obsidiana y acero, pero el color inicial y el icono de la PWA aún conservan la identidad antigua. Probar el icono renovado en iPhone/Android sin cambiar los datos.
- **Revisar cálculos por semana real:** dar una vista lunes–domingo que cruce de mes, sin alterar los subtotales mensuales. Agregar pruebas de fin de mes y de turnos que cruzan medianoche.
- **Ampliar la verificación:** prueba automatizada en Chromium y WebKit por commit, dependencias con versiones fijadas y prueba en iPhone físico. Si la app supera el tamaño actual, dividir identidad/perfil y sincronización en módulos separados, sin cambiar los permisos ni el formato de los datos.


### Controles del navegador y validación

- Las páginas referencian la ruta exacta de Supabase JS `2.120.0` con SHA-384 e integridad de subrecursos (SRI); Excel carga SheetJS `0.20.3` con la misma verificación. Al actualizar una dependencia, comprueba el artefacto oficial, recalcula SHA-384 y actualiza las referencias y la caché PWA juntas. Las pruebas de integridad no son una auditoría de las dependencias.
- La política de contenido limita scripts, conexiones y formularios a los orígenes previstos; las páginas no envían encabezado Referer. GitHub Pages no permite configurar aquí `frame-ancestors` como encabezado: una política anti-iframe HTTP requeriría otro control de alojamiento. Los borradores y respaldo contienen datos del usuario y deben mantenerse privados, especialmente en un dispositivo compartido.
- La recuperación configurada usa el enlace de recuperación de Supabase con una sesión en memoria separada del panel. Los enlaces antiguos destinados al inicio se redirigen a la pantalla de restablecimiento. Si se cambia la configuración de Supabase a PKCE, verifica de nuevo el flujo y el almacenamiento de su verificador en el mismo navegador.
- `node --test tests/*.cjs` no es apropiado porque también hay programas para Chromium. Ejecuta `node --test tests/admin-users.test.cjs tests/auth.test.cjs tests/data-import.cjs tests/structure.cjs` (Node 24) y la prueba de navegador habitual. Para probar SRI con los binarios exactos, descarga los dos archivos fijados de sus orígenes oficiales y ejecuta `node tests/security-browser.cjs` con las rutas locales en `NUFRI_SUPABASE_BUNDLE` y `NUFRI_SHEETJS_BUNDLE`. La prueba verifica ambos SHA-384 y usa cuentas/datos sintéticos, sin llamar a Supabase ni Frankfurter reales.

### Privacidad al cambiar o cerrar sesión

La interfaz sigue la última transición de Supabase Auth activa. Al cambiar de cuenta en la misma pestaña o en otra pestaña del mismo origen, se limpian los datos visibles del perfil anterior y su lista de administración antes de cargar el siguiente perfil. El cierre pasa inmediatamente al modo invitado y una respuesta inicial tardía no vuelve a abrir la cuenta anterior. Se preservan las copias y operaciones pendientes separadas por cuenta; esto no elimina datos del navegador.

Para la regresión de sesión en el navegador, ejecuta `node tests/session-boundary.cjs` con Playwright y Chromium disponibles (puedes definir `PLAYWRIGHT_MODULE` y `CHROMIUM_PATH`). Usa cuentas y respuestas ficticias y no toca Supabase.

### Presupuesto mensual y avisos (v10)
- Euros en céntimos, por periodo y cuenta; gasto real y pago marcado permanecen separados para evitar doble saldo. Copiar el mes anterior inicializa pagos pendientes; las fechas 29–31 se recortan al último día cuando corresponde.
- Respaldo JSON incluye pagos y su estado. La exportación CSV de jornadas no cambia. Borrar jornadas/gastos de un periodo no borra presupuestos.
- El calendario genera un evento .ics con aviso dos días antes. Debes importarlo en Calendario; cambios en Nufri no actualizan eventos importados.
- Web Push requiere desplegar la migración y `budget-reminders` **en el proyecto Nufri**, configurar un par VAPID nuevo y un secreto independiente. Variables: `NUFRI_VAPID_PUBLIC`, `NUFRI_VAPID_PRIVATE`, `NUFRI_VAPID_SUBJECT`, `NUFRI_BUDGET_CRON` (al menos 32 caracteres). No usar secretos ni datos de Cuentas de Moto. Programar POST en horas 06 y 07 UTC desde Supabase Cron con el secreto de Vault en `x-nufri-cron`; la función solo despacha dentro de las 08 h de Madrid (invierno/verano). Por cuenta y día se despacha como máximo una notificación genérica. Los pagos marcados como pagados antes del despacho no se avisan.
- Verificar en una rama de prueba: RLS con dos cuentas, rechazo sin secreto, deduplicación, hora de Madrid y recepción física en iPhone con la app instalada y permiso explícito. Sin el backend, la interfaz no anuncia avisos automáticos activos.
- Tras verificar los secretos, ejecutar `supabase/deploy/schedule-budget-reminders.sql` en Nufri. Para detener los avisos sin borrar datos: `select cron.unschedule('nufri-budget-reminders-v1');`. Los registros locales, los pagos y las jornadas permanecen.

### Importar presupuesto personal de Cuentas de Moto
1. En la cuenta original de Cuentas de Moto, descargar el respaldo JSON. Iniciar sesión en Nufri con la cuenta que recibirá los datos.
2. En Presupuesto → Traer presupuestos de Cuentas de Moto, elegir el archivo y comprobar el resumen antes de importar.
3. Solo se leen categorías de presupuesto, fechas, reglas de pagos, estados y gastos personales del bloque de presupuesto. Se conservan los COP, fechas civiles, abonos e historial. Los gastos importados aparecen en un listado independiente; no se suman a los gastos en euros de Jornada.
4. Los vencimientos mensuales se generan en los años que admite Nufri (2026–2035). Se preservan los registros ya importados al repetir la operación, incluido el estado que se haya editado en Nufri. No es una sincronización permanente entre apps.
