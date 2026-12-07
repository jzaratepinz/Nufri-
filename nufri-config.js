/* Public browser configuration only. Service credentials never belong here. */
(() => {
  const url = 'https://loiyohgcgcgdjrkrbpgm.supabase.co', publishableKey = 'sb_publishable_MjcIx-_pVKosFuNzni810Q_0QaMUAUi';
  function createClient() {
    try { return window.supabase?.createClient(url,publishableKey) || null; }
    catch { return null; }
  }
  function requestRecovery(client,email) {
    const redirectTo=new URL('reset-password.html',location.href).href;
    return client.auth.resetPasswordForEmail(email,{redirectTo});
  }
  window.NufriConfig=Object.freeze({createClient,requestRecovery});
})();
