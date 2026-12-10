/* Public browser configuration only. Service credentials never belong here. */
(() => {
  const url = 'https://loiyohgcgcgdjrkrbpgm.supabase.co', publishableKey = 'sb_publishable_MjcIx-_pVKosFuNzni810Q_0QaMUAUi';
  function createClient({recovery = false} = {}) {
    // Recovery is local to this page; it cannot replace or broadcast a normal login.
    const options = recovery ? {auth:{persistSession:false,autoRefreshToken:false}} : undefined;
    try { return window.supabase?.createClient(url,publishableKey,options) || null; }
    catch { return null; }
  }
  function requestRecovery(client,email) {
    const redirectTo=new URL('reset-password.html',location.href).href;
    return client.auth.resetPasswordForEmail(email,{redirectTo});
  }
  window.NufriConfig=Object.freeze({createClient,requestRecovery});
})();
