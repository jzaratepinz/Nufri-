/* Only a PASSWORD_RECOVERY event with a session may unlock this page. */
(() => {
  'use strict';
  const {byId, showMessage, setButton} = window.NufriRecoveryUI;
  const db = window.NufriConfig?.createClient();
  const checking = byId('checking');
  const resetPanel = byId('resetPanel');
  const invalidPanel = byId('invalidPanel');
  const successPanel = byId('successPanel');
  const resetMessage = byId('resetMessage');
  const saveButton = byId('savePassword');
  const passwordInput = byId('newPassword');
  let recoveryReady = false;

  function showResetForm() {
    recoveryReady = true;
    checking.hidden = true;
    invalidPanel.hidden = true;
    resetPanel.hidden = false;
    history.replaceState(null, document.title, location.pathname + location.search);
    setTimeout(() => passwordInput.focus({preventScroll: true}), 80);
  }
  function showInvalid(message) {
    checking.hidden = true;
    invalidPanel.hidden = false;
    if (message) byId('invalidMessage').textContent = message;
  }
  if (!db) {
    showInvalid('No pudimos conectar con el servicio de inicio de sesión. Recarga cuando tengas conexión.');
    return;
  }
  const fragment = new URLSearchParams(location.hash.slice(1));
  const query = new URLSearchParams(location.search);
  if (fragment.get('type') !== 'recovery' && !query.has('code')) {
    showInvalid('Este no es un enlace válido de recuperación. Solicita uno nuevo desde Nufri.');
    return;
  }

  const checkTimeout = setTimeout(() => {
    if (!recoveryReady) showInvalid('No pudimos verificar el enlace de recuperación. Solicita uno nuevo desde Nufri.');
  }, 6000);
  db.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY' && session) {
      clearTimeout(checkTimeout);
      showResetForm();
    }
  });
  db.auth.getSession().then(({data, error}) => {
    if ((error || !data?.session) && !recoveryReady) {
      clearTimeout(checkTimeout);
      showInvalid('El enlace ha caducado o ya se utilizó. Solicita uno nuevo desde Nufri.');
    }
  }).catch(() => {
    clearTimeout(checkTimeout);
    showInvalid('No pudimos validar el enlace. Solicita uno nuevo desde Nufri.');
  });

  byId('resetForm').addEventListener('submit', async event => {
    event.preventDefault();
    if (!recoveryReady) return;
    const password = passwordInput.value;
    const confirmation = byId('confirmPassword').value;
    if (password.length < 8) {
      showMessage(resetMessage, 'Usa al menos 8 caracteres.', 'error');
      return;
    }
    if (password !== confirmation) {
      showMessage(resetMessage, 'Las contraseñas no coinciden.', 'error');
      return;
    }
    setButton(saveButton, 'Guardando…', true);
    showMessage(resetMessage, 'Actualizando contraseña…');
    try {
      const {error} = await db.auth.updateUser({password});
      if (error) throw error;
      await db.auth.signOut();
      resetPanel.hidden = true;
      successPanel.hidden = false;
    } catch (error) {
      showMessage(resetMessage, error.message || 'No se pudo guardar la contraseña.', 'error');
      setButton(saveButton, 'Guardar contraseña', false);
    }
  });
})();
