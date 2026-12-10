/* Only a PASSWORD_RECOVERY event with a session may unlock this page. */
(() => {
  'use strict';
  const {byId, showMessage, setButton} = window.NufriRecoveryUI;
  const fragment = new URLSearchParams(location.hash.slice(1));
  const query = new URLSearchParams(location.search);
  const isRecoveryLink = fragment.get('type') === 'recovery' && fragment.has('access_token') && fragment.has('refresh_token') || query.has('code');
  const db = isRecoveryLink ? window.NufriConfig?.createClient({recovery:true}) : null;
  const checking = byId('checking');
  const resetPanel = byId('resetPanel');
  const invalidPanel = byId('invalidPanel');
  const successPanel = byId('successPanel');
  const resetMessage = byId('resetMessage');
  const saveButton = byId('savePassword');
  const passwordInput = byId('newPassword');
  let recoveryUserId = null, recoveryFinished = false;

  function showResetForm(userId) {
    if (recoveryFinished || recoveryUserId) return;
    recoveryUserId = userId;
    checking.hidden = true;
    invalidPanel.hidden = true;
    resetPanel.hidden = false;
    history.replaceState(null, document.title, location.pathname);
    setTimeout(() => passwordInput.focus({preventScroll: true}), 80);
  }
  function showInvalid(message) {
    checking.hidden = true;
    invalidPanel.hidden = false;
    if (message) byId('invalidMessage').textContent = message;
  }
  if (!isRecoveryLink) {
    showInvalid('Este no es un enlace válido de recuperación. Solicita uno nuevo desde Nufri.');
    return;
  }
  if (!db) {
    showInvalid('No pudimos conectar con el servicio de inicio de sesión. Recarga cuando tengas conexión.');
    return;
  }

  const checkTimeout = setTimeout(() => {
    if (!recoveryUserId) showInvalid('No pudimos verificar el enlace de recuperación. Solicita uno nuevo desde Nufri.');
  }, 6000);
  db.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY' && session?.user?.id) {
      clearTimeout(checkTimeout);
      showResetForm(session.user.id);
    }
  });
  db.auth.getSession().then(({data, error}) => {
    if ((error || !data?.session) && !recoveryUserId) {
      clearTimeout(checkTimeout);
      showInvalid('El enlace ha caducado o ya se utilizó. Solicita uno nuevo desde Nufri.');
    }
  }).catch(() => {
    clearTimeout(checkTimeout);
    showInvalid('No pudimos validar el enlace. Solicita uno nuevo desde Nufri.');
  });

  byId('resetForm').addEventListener('submit', async event => {
    event.preventDefault();
    if (!recoveryUserId || recoveryFinished || saveButton.disabled) return;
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
      const {data, error: sessionError} = await db.auth.getSession();
      if (sessionError || data?.session?.user?.id !== recoveryUserId) {
        recoveryUserId = null;
        resetPanel.hidden = true;
        showInvalid('La sesión de recuperación ya no está disponible. Solicita un enlace nuevo.');
        return;
      }
      const {error} = await db.auth.updateUser({password});
      if (error) throw error;
      recoveryFinished = true;
      recoveryUserId = null;
      passwordInput.value = byId('confirmPassword').value = '';
      resetPanel.hidden = true;
      successPanel.hidden = false;
      // The temporary client is in-memory. Best-effort cleanup must not undo a confirmed password change.
      try { await db.auth.signOut({scope:'local'}); } catch { }
    } catch (error) {
      showMessage(resetMessage, error.message || 'No se pudo guardar la contraseña.', 'error');
      setButton(saveButton, 'Guardar contraseña', false);
    }
  });
})();
