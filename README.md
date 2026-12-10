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

La Edge Function requiere `verify_jwt = false` en `supabase/config.toml` para aceptar las claves JWT actuales de Supabase; dentro de la función se valida cada sesión con `auth.getUser()` y se comprueba el rol de administrador antes de actuar. Mantén esa validación del servidor. La lista de cuentas y los cambios de contraseña solo se ofrecen después de verificar el rol en el servidor. Para otra persona, el cambio de contraseña funciona como restablecimiento administrativo; avísale que inicie sesión y la cambie en su perfil. El alta pública depende de que el proveedor Email esté habilitado en Supabase; se recomienda mantener activa la confirmación de correo.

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
