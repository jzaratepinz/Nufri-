/* UI helpers only. Recovery session validation belongs to recovery-reset.js. */
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  function showMessage(element, copy, state = '') {
    element.textContent = copy;
    element.className = state ? 'message ' + state : 'message';
  }
  function setButton(button, label, disabled) {
    button.textContent = label;
    button.disabled = disabled;
  }
  window.NufriRecoveryUI = Object.freeze({byId, showMessage, setButton});
})();
