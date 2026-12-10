/* Standalone email request page. NufriConfig owns the reset redirect URL. */
(() => {
  'use strict';
  const {byId, showMessage, setButton} = window.NufriRecoveryUI;
  const db = window.NufriConfig?.createClient();
  const form = byId('recoveryForm');
  const emailField = byId('email');
  const button = byId('sendButton');
  const message = byId('message');

  if (!db) {
    showMessage(message, 'La recuperación no está disponible sin conexión. Intenta cuando vuelva el servicio.');
    button.disabled = true;
    return;
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const email = emailField.value.trim();
    if (!email) { emailField.focus(); return; }
    setButton(button, 'Enviando solicitud…', true);
    showMessage(message, 'Conectando con el servicio de correo…');
    try {
      const {error} = await window.NufriConfig.requestRecovery(db, email);
      if (error) throw error;
      showMessage(message, 'Solicitud enviada. Si existe una cuenta con ese correo, recibirás un enlace. Revisa también spam y promociones.', 'ok');
      form.hidden = true;
    } catch (error) {
      showMessage(message, error.message || 'No se pudo enviar la solicitud. Espera un momento e inténtalo de nuevo.', 'error');
      setButton(button, 'Enviar enlace de recuperación', false);
    }
  });
})();
