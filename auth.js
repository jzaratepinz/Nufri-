/* Nufri: almacenamiento separado por cuenta, cola local y sincronización Supabase. */
(() => {
      // Legacy recovery links must never initialize a normal dashboard session.
      const landing = new URL(window.location.href);
      if (new URLSearchParams(landing.hash.slice(1)).get('type') === 'recovery') {
        const reset = new URL('reset-password.html', landing);
        reset.hash = landing.hash;
        window.location.replace(reset.href);
        return;
      }
      let db = null;
      try { db = window.NufriConfig?.createClient?.() || null; } catch { /* Offline mode remains available. */ }
      const prefixes = ['nufri-jornada-v1-', 'nufri-expenses-v1-', 'nufri-settings-v1-'];
      const isAppKey = key => prefixes.some(prefix => String(key).startsWith(prefix));
      const authPanel = document.getElementById('authPanel');
      const box = document.getElementById('authMessage');
      const form = document.getElementById('authForm');
      const profileMenu = document.getElementById('profileMenu');
      const profileTrigger = document.getElementById('profileTrigger');
      const profileSettings = document.getElementById('profileSettings');
      const profileMessage = document.getElementById('profileMessage');
      let currentUser = null;
      // Async sign-in/initialization may finish after an auth event from this
      // tab or another tab. Never restore an account superseded by that event.
      let authGeneration = 0;
      let authRequestPending = false;
      const dataMenu = document.getElementById('dataMenu');
      const avatarEditorButton = document.getElementById('editProfileAvatarBtn');
      const avatarActions = document.getElementById('profileAvatarActions');
      const galleryInput = document.getElementById('profileAvatarInput');
      const cameraInput = document.getElementById('profileAvatarCameraInput');
      const removeAvatarButton = document.getElementById('removeAvatarBtn');
      const newPassword = document.getElementById('newPassword');
      const confirmNewPassword = document.getElementById('confirmNewPassword');
      const showNewPassword = document.getElementById('showNewPassword');
      let avatarEditSequence = 0;
      const setAvatarActions = open => {
        avatarActions.hidden = !open;
        avatarEditorButton.setAttribute('aria-expanded', String(open));
      };
      const resetPasswordFields = () => {
        newPassword.value = confirmNewPassword.value = '';
        newPassword.type = confirmNewPassword.type = 'password';
        showNewPassword.checked = false;
      };
      const closeProfile = ({returnFocus = false} = {}) => {
        profileMenu.open = false;
        if (returnFocus) profileTrigger.focus?.();
      };
      profileMenu.addEventListener('toggle', () => {
        if (profileMenu.open) {
          dataMenu.open = false;
          if (currentUser) profileSettings.hidden = false;
          else { profileSettings.hidden = true; authPanel.hidden = false; }
        } else {
          if (!currentUser) authPanel.hidden = true;
          setAvatarActions(false);
          resetPasswordFields();
        }
      });
      document.getElementById('closeProfileBtn').addEventListener('click', () => closeProfile({returnFocus:true}));
      dataMenu.addEventListener('toggle', event => {
        if (event.target.open && profileMenu.open) closeProfile();
      });
      profileMenu.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || !profileMenu.open) return;
        event.preventDefault();
        event.stopPropagation();
        if (!avatarActions.hidden) {
          setAvatarActions(false);
          avatarEditorButton.focus?.();
        } else closeProfile({returnFocus:true});
      });
      const setMessage = (text, kind) => { box.textContent = text; box.className = 'auth-msg' + (kind ? ' ' + kind : ''); };
      const setProfileMessage = (text, kind) => { profileMessage.textContent = text; profileMessage.className = 'profile-message' + (kind ? ' ' + kind : ''); };
      // Each scope is stored as one envelope. A save and its delivery metadata
      // are committed by the same localStorage write; successful remote writes
      // are acknowledged only for the exact queued operation they completed.
      const storage = window.localStorage;
      const legacyOwnerKey = 'nufri-storage-owner';
      const legacyCache = 'nufri-isolated-cache:';
      const namespace = 'nufri-v2-scope:';
      const scopeKey = userId => namespace + (userId ? 'account:' + userId : 'guest');
      const blank = () => ({values: {}, versions: {}, queue: {}, conflicts: {}});
      const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
      let scopeGeneration = 0, migrationError = false, syncTimer, statusError = '';
      let scopes = { id: null, generation: scopeGeneration, ready: false };
      const running = new Set();
      const syncStatus = document.getElementById('syncStatus');
      const retrySync = document.getElementById('retrySync');
      const syncDetails = document.createElement('div');
      syncDetails.className = 'sync-details';
      (retrySync || syncStatus || document.getElementById('saveStatus'))?.after(syncDetails);
      const newToken = () => window.crypto?.randomUUID?.() || Date.now() + '-' + Math.random().toString(36).slice(2);
      const queueItem = value => ({token: newToken(), value});
      const notifyData = () => window.dispatchEvent(new Event('nufri:data'));
      function envelope(id) {
        const raw = storage.getItem(scopeKey(id));
        if (!raw) return blank();
        const result = JSON.parse(raw);
        if (!result || !['values','versions','queue','conflicts'].every(k => result[k] && typeof result[k] === 'object' && !Array.isArray(result[k]))) {
          throw new Error('La copia local no se pudo leer. No se ha modificado.');
        }
        return result;
      }
      const persist = (id, model) => storage.setItem(scopeKey(id), JSON.stringify(model));
      function migrated(id, entries) {
        if (!entries.length) return;
        const model = envelope(id);
        for (const {key, value} of entries) {
          if (!has(model.values, key) && !has(model.queue, key) && !has(model.versions, key)) {
            model.values[key] = value;
            if (id) model.queue[key] = queueItem(value);
          } else if (model.values[key] !== value) {
            // Retain the legacy alternative rather than collapsing two different snapshots.
            const archive = namespace + 'legacy-backup:' + (id || 'guest') + ':' + key;
            const archived = storage.getItem(archive);
            if (archived !== value) storage.setItem(archived === null ? archive : archive + ':' + newToken(), value);
          }
        }
        persist(id, model);
        for (const e of entries) storage.removeItem(e.storageKey);
      }
      function migrateLegacy() {
        const owner = storage.getItem(legacyOwnerKey) || null;
        const active = [], detached = new Map();
        for (const k of Array.from({length: storage.length}, (_, i) => storage.key(i)).filter(Boolean)) {
          const value = storage.getItem(k);
          if (value === null) continue;
          if (isAppKey(k)) active.push({key:k, value, storageKey:k});
          else if (k.startsWith(legacyCache)) {
            const [id, key] = k.slice(legacyCache.length).split(':');
            if (!id || !isAppKey(key)) continue;
            if (!detached.has(id)) detached.set(id, []);
            detached.get(id).push({key, value, storageKey:k});
          }
        }
        migrated(owner, active);
        for (const [id, entries] of detached) migrated(id, entries);
        storage.removeItem(legacyOwnerKey);
      }
      try { migrateLegacy(); }
      catch { migrationError = true; }
      function readModel() {
        try { return envelope(scopes.id); }
        catch { statusError = 'La copia local no se pudo leer. No se ha modificado.'; return blank(); }
      }
      function apply(changes) {
        const id = scopes.id, model = envelope(id);
        for (const [key, value] of Object.entries(changes)) {
          if (!isAppKey(key) || (value !== null && typeof value !== 'string')) throw new Error('Cambio local inválido.');
          if (value !== null) JSON.parse(value);
          const before = model.values[key] ?? null;
          if (before === value) continue;
          if (value === null) delete model.values[key]; else model.values[key] = value;
          if (id) model.queue[key] = queueItem(value);
        }
        persist(id, model);
        if (id) schedule();
        refreshSyncControls();
      }
      const local = window.NufriStore = {
        getItem: key => readModel().values[key] ?? null,
        setItem: (key, value) => apply({[key]:value}),
        removeItem: key => apply({[key]:null}),
        keys: () => Object.keys(readModel().values),
        key: i => Object.keys(readModel().values)[i] ?? null,
        get length() { return Object.keys(readModel().values).length; },
        scope: () => scopes.generation,
        account: () => scopes.id,
        pushTable: () => db?.from('nufri_budget_push'),
        pushConfig: () => db?.functions?.invoke('budget-reminders',{method:'GET'}),
        apply
      };
      function selectScope(id) {
        if (scopes.id !== id) {
          clearTimeout(syncTimer);
          scopes = {id, generation: ++scopeGeneration, ready:false};
          statusError = '';
          window.dispatchEvent(new Event('nufri:scope'));
          notifyData();
        }
        refreshSyncControls();
      }
      function syncButton(label, handler) {
        const button = document.createElement('button');
        button.type = 'button'; button.textContent = label; button.addEventListener('click', handler);
        return button;
      }
      function describeKey(key) {
        const period = key.match(/-(\d{4})-(\d{1,2})$/);
        const name = key.startsWith('nufri-jornada') ? 'jornadas' : key.startsWith('nufri-expenses') ? 'gastos' : key.startsWith('nufri-settings-v1-budget-') ? 'presupuesto' : key.includes('avatar') ? 'foto del perfil' : key.includes('-shift-') ? 'preferencias de turnos' : 'tarifa';
        return name + (period ? ' (' + String(+period[2]+1).padStart(2,'0') + '/' + period[1] + ')' : '');
      }
      function refreshSyncControls() {
        let model;
        try { model = envelope(scopes.id); } catch { model = blank(); }
        const count = Object.keys(model.queue).length, conflicts = Object.keys(model.conflicts);
        if (syncStatus) syncStatus.textContent = migrationError ? 'Hay datos antiguos que no se pudieron trasladar: no se han borrado.'
          : !scopes.id ? 'Modo local · datos separados de tu cuenta'
          : conflicts.length ? 'Conflicto de sincronización: hay dos versiones. Tus cambios siguen guardados aquí.'
          : statusError || (count ? count + ' cambio(s) guardado(s) aquí, pendientes de sincronizar' : scopes.ready ? 'Sincronizado' : 'Conectando para sincronizar…');
        if (retrySync) { retrySync.hidden = !scopes.id; retrySync.disabled = running.has(scopes); }
        syncDetails.replaceChildren();
        if (!scopes.id) return;
        for (const key of conflicts) {
          const row = document.createElement('div');
          const label = document.createElement('span');
          label.textContent = 'Dos versiones de ' + describeKey(key) + '. ';
          row.append(label, syncButton('Conservar mi versión', () => resolveConflict(key, 'local')),
            syncButton('Usar versión de la nube', () => resolveConflict(key, 'cloud')));
          syncDetails.append(row);
        }
        try {
          if (Object.keys(envelope(null).values).some(key => !has(model.values,key) && !has(model.queue,key) && !has(model.versions,key))) {
            syncDetails.append(syncButton('Copiar datos de invitado', () => {
              const guest = envelope(null), active = envelope(scopes.id);
              const entries = Object.entries(guest.values).filter(([key]) => !has(active.values,key) && !has(active.queue,key) && !has(active.versions,key));
              if (!entries.length || !window.confirm('¿Copiar ' + entries.length + ' registro(s) de invitado a esta cuenta? No se reemplazarán registros existentes ni se eliminará la copia de invitado.')) return;
              try { apply(Object.fromEntries(entries)); notifyData(); }
              catch { statusError = 'No se pudo copiar: la copia original sigue disponible.'; refreshSyncControls(); }
            }));
          }
        } catch { /* The guest data, if invalid, is not copied to this account. */ }
      }
      function resolveConflict(key, choice) {
        const model = envelope(scopes.id);
        const remote = model.conflicts[key];
        if (!remote || !model.queue[key]) return;
        if (!window.confirm((choice === 'local' ? '¿Aplicar tu versión local a la nube' : '¿Reemplazar tu copia local por la de la nube') + ' para ' + describeKey(key) + '?')) return;
        try {
          model.versions[key] = remote.version;
          delete model.conflicts[key];
          if (choice === 'cloud') {
            if (remote.value === null) delete model.values[key]; else model.values[key] = remote.value;
            delete model.queue[key];
          }
          persist(scopes.id, model);
          if (choice === 'cloud') { notifyData(); renderAvatar(); }
          schedule(); refreshSyncControls();
        } catch { statusError = 'No se pudo guardar la elección. No se descartó ninguna versión.'; refreshSyncControls(); }
      }
      const comparable = value => Array.isArray(value) ? value.map(comparable)
        : value !== null && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(k => [k, comparable(value[k])])) : value;
      function equalData(a,b) {
        if (a === b) return true;
        if (a === null || b === null) return false;
        try { return JSON.stringify(comparable(JSON.parse(a))) === JSON.stringify(comparable(JSON.parse(b))); }
        catch { return false; }
      }
      function schedule(delay = 350) {
        clearTimeout(syncTimer);
        if (running.has(scopes)) { scopes.retry = true; return; }
        if (scopes.id) syncTimer = setTimeout(() => syncRemote(scopes), delay);
      }
      retrySync?.addEventListener('click', () => { scopes.attempts = 0; schedule(0); });
      window.addEventListener('online', () => schedule(0));
      window.addEventListener('storage', event => {
        if (event.key === scopeKey(scopes.id)) { notifyData(); refreshSyncControls(); }
      });
      async function remoteRows(id) {
        const rows = [];
        for (let offset = 0; ; offset += 500) {
          const {data, error} = await db.from('attendance_months').select('storage_key,payload,updated_at').eq('user_id',id).order('storage_key').range(offset,offset + 499);
          if (error || !Array.isArray(data)) throw (error || new Error('Respuesta de sincronización inválida.'));
          rows.push(...data);
          if (data.length < 500) return rows;
        }
      }
      async function syncRemote(active) {
        if (active !== scopes || !active.id || running.has(active)) return;
        const id = active.id; running.add(active); statusError = ''; refreshSyncControls();
        try {
          const rows = await remoteRows(id);
          if (active !== scopes) return;
          const cloud = new Map(rows.filter(row => isAppKey(row.storage_key) && row.updated_at).map(row =>
            [row.storage_key, {value:JSON.stringify(row.payload), version:row.updated_at}]));
          const model = envelope(id), pending = [];
          let dataChanged = false;
          for (const key of new Set([...cloud.keys(), ...Object.keys(model.values), ...Object.keys(model.queue)])) {
            const remote = cloud.get(key) || {value:null, version:null};
            const op = model.queue[key];
            if (!op) {
              if (!equalData(model.values[key] ?? null, remote.value)) {
                if (remote.value === null) delete model.values[key]; else model.values[key] = remote.value;
                dataChanged = true;
              }
              model.versions[key] = remote.version;
              delete model.conflicts[key];
              continue;
            }
            if (equalData(op.value, remote.value)) {
              model.versions[key] = remote.version;
              delete model.queue[key]; delete model.conflicts[key];
              continue;
            }
            const base = model.versions[key];
            if ((base === undefined && remote.version !== null) || (base !== undefined && base !== remote.version)) {
              model.conflicts[key] = remote;
            } else { delete model.conflicts[key]; pending.push(key); }
          }
          persist(id, model);
          active.ready = true;
          if (dataChanged) { notifyData(); renderAvatar(); }
          for (const key of pending) {
            if (active !== scopes) return;
            const latest = envelope(id), op = latest.queue[key];
            if (!op || latest.conflicts[key]) continue;
            const base = cloud.get(key)?.version || null;
            const version = new Date(Math.max(Date.now(), (Date.parse(base) || 0) + 1)).toISOString();
            const table = db.from('attendance_months');
            let result;
            if (op.value === null) {
              if (base === null) continue;
              result = await table.delete().eq('user_id',id).eq('storage_key',key).eq('updated_at',base).select('storage_key');
            } else if (base === null) {
              result = await table.insert({user_id:id,storage_key:key,payload:JSON.parse(op.value),updated_at:version}).select('updated_at');
            } else {
              result = await table.update({payload:JSON.parse(op.value),updated_at:version}).eq('user_id',id).eq('storage_key',key).eq('updated_at',base).select('updated_at');
            }
            if (active !== scopes) return;
            if (result.error && result.error.code !== '23505') throw result.error;
            if (!result.error && !Array.isArray(result.data)) throw new Error('No se confirmó el guardado remoto.');
            if (result.error || result.data.length === 0) { active.retry = true; continue; }
            const after = envelope(id);
            after.versions[key] = op.value === null ? null : (result.data[0]?.updated_at || version);
            if (after.queue[key]?.token === op.token) delete after.queue[key];
            else if (after.queue[key]) active.retry = true;
            persist(id, after);
          }
        } catch {
          if (active === scopes) statusError = 'No se pudo sincronizar. Tus cambios siguen guardados en este navegador.';
        } finally {
          running.delete(active);
          if (active === scopes) {
            refreshSyncControls();
            if (active.retry) {
              active.retry = false; active.attempts = (active.attempts || 0) + 1;
              if (active.attempts <= 3) schedule(120);
              else { statusError = 'Hay cambios pendientes. Pulsa Reintentar para sincronizar.'; refreshSyncControls(); }
            } else active.attempts = 0;
          }
        }
      }
      let profileAvatarKey = 'nufri-settings-v1-profile-avatar';
      function getSavedAvatar() {
        const saved = local.getItem(profileAvatarKey);
        if (!saved) return null;
        try { const value = JSON.parse(saved); return typeof value === 'string' && value.startsWith('data:image/') ? value : null; }
        catch { return saved.startsWith('data:image/') ? saved : null; }
      }
      function renderAvatar(value = getSavedAvatar()) {
        const avatar = document.getElementById('profileAvatar'), preview = document.getElementById('profileAvatarPreview');
        const fallback = document.getElementById('profileFallbackIcon');
        const placeholder = document.getElementById('profileAvatarPlaceholder');
        removeAvatarButton.hidden = !value;
        if (value) { avatar.src = value; avatar.hidden = false; fallback.hidden = true; preview.src = value; preview.hidden = false; if (placeholder) placeholder.hidden = true; }
        else { avatar.removeAttribute('src'); avatar.hidden = true; fallback.hidden = false; preview.removeAttribute('src'); preview.hidden = true; if (placeholder) placeholder.hidden = false; }
      }
      function showProfile(user) {
        profileAvatarKey = 'nufri-settings-v1-profile-avatar-' + user.id;
        const fallback = (user?.email || 'Mi perfil').split('@')[0];
        const displayName = String(user?.user_metadata?.display_name || user?.user_metadata?.full_name || fallback);
        document.getElementById('profileDisplayName').value = displayName;
        document.getElementById('profileVisibleName').textContent = displayName;
        renderAvatar();
        profileMenu.hidden = false;
        profileTrigger.setAttribute('aria-label', 'Abrir ajustes del perfil');
        profileTrigger.title = 'Abrir ajustes del perfil';
        profileSettings.hidden = false;
        authPanel.hidden = true;
      }
      function clearPrivateProfile() {
        profileSettings.hidden = true;
        adminSection.hidden = true; adminSection.open = false; profileRole.hidden = true;
        adminUsers.replaceChildren();
        adminMessage.textContent = '';
        adminMessage.className = 'profile-message';
        setProfileMessage('');
        ++avatarEditSequence;
        setAvatarActions(false);
        resetPasswordFields();
      }
      async function sync(user) {
        if (!user?.id || user.id === currentUser) return;
        clearPrivateProfile();
        currentUser = user.id;
        selectScope(user.id);
        showProfile(user);
        document.getElementById('authPassword').value = '';
        setMessage('Sesión iniciada. Tus datos de esta cuenta se muestran por separado.', 'ok');
        const active = scopes;
        await Promise.all([checkAdmin(false), syncRemote(active)]);
      }
      function leaveAccount() {
        ++authGeneration;
        clearPrivateProfile();
        currentUser = null;
        selectScope(null);
        profileMenu.open = false;
        profileSettings.hidden = true; authPanel.hidden = true; form.hidden = false;
        profileAvatarKey = 'nufri-settings-v1-profile-avatar';
        renderAvatar(null);
        document.getElementById('profileDisplayName').value = '';
        document.getElementById('profileVisibleName').textContent = '';
        profileTrigger.setAttribute('aria-label', 'Iniciar sesión');
        profileTrigger.title = 'Iniciar sesión';
        setMessage('Sesión cerrada. Los datos de la cuenta ya no están visibles; el modo invitado es independiente.');
      }

      async function authenticate(config) {
        if (authRequestPending) return;
        authRequestPending = true;
        const expected = authGeneration;
        setMessage(config.progress);
        try {
          const {data,error} = await config.request();
          if (expected !== authGeneration) return;
          if (error) {
            const invalid = error.message === 'Invalid login credentials';
            setMessage(invalid ? 'El correo o la contraseña de Nufri no coinciden. Cuentas moto y Nufri usan cuentas separadas. Si no recuerdas la contraseña de Nufri, toca «Olvidé mi contraseña».' : error.message, 'error');
          } else if (data?.user && (!config.confirm || data.session)) {
            await sync(data.user);
          } else if (config.confirm) {
            setMessage('Cuenta creada. Confirma el correo y luego inicia sesión.', 'ok');
          }
        } catch {
          if (expected === authGeneration) setMessage(config.failure, 'error');
        } finally { authRequestPending = false; }
      }
      form.addEventListener('submit', event => {
        event.preventDefault();
        const email = document.getElementById('authEmail').value.trim(), password = document.getElementById('authPassword').value;
        authenticate({ progress:'Iniciando sesión…', failure:'No se pudo conectar para iniciar sesión. Inténtalo de nuevo.',
          request: () => db.auth.signInWithPassword({email,password}) });
      });
      const recoveryRequestForm=document.getElementById('recoveryRequestForm');
      const recoveryEmail=document.getElementById('recoveryEmail');
      const recoveryButton=document.getElementById('sendRecoveryButton');
      document.getElementById('forgotPasswordBtn').addEventListener('click',()=>{
        document.getElementById('authForm').hidden=true;
        recoveryRequestForm.hidden=false;
        recoveryEmail.value=document.getElementById('authEmail').value.trim();
        setMessage('Escribe el correo de tu cuenta Nufri para solicitar el enlace de recuperación.');
        recoveryEmail.focus();
      });
      document.getElementById('backToLoginButton').addEventListener('click',()=>{
        recoveryRequestForm.hidden=true;
        document.getElementById('authForm').hidden=false;
        setMessage('Inicia sesión para sincronizar tus registros entre dispositivos.');
      });
      recoveryRequestForm.addEventListener('submit',async event=>{
        event.preventDefault();
        const email=recoveryEmail.value.trim();
        if(!email){recoveryEmail.focus();return}
        recoveryButton.disabled=true;
        recoveryButton.textContent='Enviando solicitud…';
        setMessage('Conectando con el servicio de correo…');
        const redirectTo=new URL('reset-password.html',window.location.href).toString();
        try{
          const {error}=await (window.NufriConfig?.requestRecovery
            ? window.NufriConfig.requestRecovery(db,email) : db.auth.resetPasswordForEmail(email,{redirectTo}));
          if(error)throw error;
          setMessage('Solicitud enviada. Si existe una cuenta con ese correo, recibirás el enlace. Revisa también spam y promociones.','ok');
          recoveryButton.textContent='Solicitud enviada';
        }catch(error){
          setMessage(error.message||'No se pudo enviar la solicitud. Espera un momento e inténtalo de nuevo.','error');
          recoveryButton.disabled=false;
          recoveryButton.textContent='Enviar enlace de recuperación';
        }
      });
      document.getElementById('signUpBtn').addEventListener('click', () => {
        const email = document.getElementById('authEmail').value.trim(), password = document.getElementById('authPassword').value;
        if (!email || password.length < 8) { setMessage('Escribe tu correo y una contraseña de al menos 8 caracteres.', 'error'); return; }
        authenticate({ progress:'Creando cuenta…', failure:'No se pudo conectar para crear la cuenta. Inténtalo de nuevo.', confirm:true,
          request: () => db.auth.signUp({email,password,options:{emailRedirectTo:window.location.origin+window.location.pathname}}) });
      });
      async function resizeAvatar(file) {
        if (file.type && !file.type.startsWith('image/')) throw new Error('Selecciona un archivo de imagen.');
        if (file.size > 8 * 1024 * 1024) throw new Error('La imagen debe pesar menos de 8 MB.');
        const source = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('No se pudo leer el archivo de imagen.'));
          reader.readAsDataURL(file);
        });
        const image = await new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => reject(new Error('El formato no se pudo abrir. Guarda la foto como JPG o PNG e inténtalo de nuevo.'));
          img.src = source;
        });
        if (!image.naturalWidth || !image.naturalHeight) throw new Error('La imagen no tiene dimensiones válidas.');
        const size = 256, scale = Math.max(size / image.naturalWidth, size / image.naturalHeight), width = Math.round(image.naturalWidth * scale), height = Math.round(image.naturalHeight * scale);
        const canvas = document.createElement('canvas'); canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('El navegador no pudo procesar la imagen.');
        ctx.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
        let quality = 0.82, result = canvas.toDataURL('image/jpeg', quality);
        while (result.length > 240000 && quality > 0.5) { quality -= 0.1; result = canvas.toDataURL('image/jpeg', quality); }
        return result;
      }
      avatarEditorButton.addEventListener('click', () => {
        if (!currentUser) return;
        setAvatarActions(avatarActions.hidden);
      });
      document.getElementById('pickProfileAvatarBtn').addEventListener('click', () => {
        if (currentUser) galleryInput.click();
      });
      document.getElementById('takeProfileAvatarBtn').addEventListener('click', () => {
        if (currentUser) cameraInput.click();
      });
      async function changeAvatar(event) {
        const input = event.target, file = input.files?.[0];
        if (!file || !currentUser) return;
        const active = scopes, key = profileAvatarKey, operation = ++avatarEditSequence;
        setProfileMessage('Procesando foto…');
        try {
          const avatar = await resizeAvatar(file);
          if (active !== scopes || operation !== avatarEditSequence) return;
          local.setItem(key, JSON.stringify(avatar));
          renderAvatar(avatar);
          setAvatarActions(false);
          if (profileMenu.open) avatarEditorButton.focus?.();
          setProfileMessage('Foto guardada en este navegador.', 'ok');
        } catch(error) {
          if (active === scopes && operation === avatarEditSequence) setProfileMessage(error.message || 'No se pudo guardar la imagen.', 'error');
        } finally {
          input.value = '';
        }
      }
      galleryInput.addEventListener('change', changeAvatar);
      cameraInput.addEventListener('change', changeAvatar);
      removeAvatarButton.addEventListener('click', () => {
        if (!currentUser) return;
        ++avatarEditSequence;
        try {
          local.removeItem(profileAvatarKey);
          renderAvatar(null);
          setAvatarActions(false);
          if (profileMenu.open) avatarEditorButton.focus?.();
          setProfileMessage('Foto de perfil eliminada.', 'ok');
        } catch { setProfileMessage('No se pudo quitar la foto.', 'error'); }
      });
      const passwordVisibility = () => {
        newPassword.type = confirmNewPassword.type = showNewPassword.checked ? 'text' : 'password';
      };
      showNewPassword.addEventListener('change', passwordVisibility);
      document.getElementById('changePasswordSection').addEventListener('toggle', event => {
        if (!event.target.open) resetPasswordFields();
      });
      async function saveProfileUpdate(form, progress, update, success, failure) {
        const active = scopes, button = form.querySelector('button[type="submit"]');
        if (!currentUser || button.disabled) return;
        button.disabled = true;
        setProfileMessage(progress);
        try {
          const {data, error} = await db.auth.updateUser(update);
          if (error) throw error;
          if (active === scopes) success(data);
        } catch {
          if (active === scopes) setProfileMessage(failure, 'error');
        } finally { button.disabled = false; }
      }
      document.getElementById('profileForm').addEventListener('submit', async event => {
        event.preventDefault();
        const input = document.getElementById('profileDisplayName');
        const displayName = input.value.trim();
        if (!displayName) { setProfileMessage('Escribe un nombre.', 'error'); input.focus?.(); return; }
        await saveProfileUpdate(event.currentTarget, 'Guardando nombre…', {data:{display_name:displayName}}, data => {
          showProfile(data.user);
          setProfileMessage('Nombre actualizado.', 'ok');
        }, 'No se pudo guardar el nombre. Revisa la conexión e inténtalo de nuevo.');
      });
      document.getElementById('changePasswordForm').addEventListener('submit', async event => {
        event.preventDefault();
        const password = newPassword.value;
        if (password.length < 8) { setProfileMessage('Usa al menos 8 caracteres.', 'error'); newPassword.focus?.(); return; }
        if (password !== confirmNewPassword.value) {
          setProfileMessage('Las contraseñas no coinciden.', 'error');
          confirmNewPassword.focus?.();
          return;
        }
        await saveProfileUpdate(event.currentTarget, 'Actualizando contraseña…', {password}, () => {
          resetPasswordFields();
          setProfileMessage('Contraseña actualizada.', 'ok');
        }, 'No se pudo actualizar la contraseña. Comprueba tu sesión e inténtalo de nuevo.');
      });
      document.getElementById('signOutBtn').addEventListener('click', async () => {
        const button = document.getElementById('signOutBtn');
        button.disabled = true;
        const expected = authGeneration, active = scopes;
        try {
          const { error } = await db.auth.signOut();
          if (error) throw error;
          if (expected === authGeneration && active === scopes) leaveAccount();
        } catch {
          if (expected === authGeneration && active === scopes) setProfileMessage('No se pudo cerrar sesión. Comprueba la conexión e inténtalo de nuevo.', 'error');
        }
        finally { button.disabled = false; }
      });
      const adminSection=document.getElementById('adminSection');const profileRole=document.getElementById('profileRole');
      const adminUsers=document.getElementById('adminUsers');
      const adminMessage=document.getElementById('adminMessage');
      async function checkAdmin(load=false) {
        const id = currentUser, active = scopes;
        if (!id) { adminSection.hidden=true; profileRole.hidden=true; return false; }
        try {
          if (!load) {
            const {data,error} = await db.from('app_admins').select('user_id').eq('user_id',id).maybeSingle();
            if (active !== scopes) return false;
            adminSection.hidden = profileRole.hidden = Boolean(error || !data);
            return !adminSection.hidden;
          }
          const {data,error} = await db.functions.invoke('admin-users',{method:'GET'});
          if (active !== scopes) return false;
          if (error || !Array.isArray(data)) throw error || new Error('Respuesta no válida');
          renderAdminUsers(data);
          return true;
        } catch {
          if (active === scopes) { adminMessage.textContent='No se pudo comprobar el acceso o cargar la lista.'; adminMessage.className='profile-message error'; }
          return false;
        }
      }
      function renderAdminUsers(users) {
        adminUsers.replaceChildren();
        for(const user of users) {
          const card=document.createElement('article');card.className='admin-user';
          const head=document.createElement('div');head.className='admin-user-head';
          const email=document.createElement('strong');email.textContent=user.email||'Sin correo';
          const name=document.createElement('span');name.textContent=user.display_name||'';head.append(email,name);
          const created=document.createElement('small');created.textContent='Cuenta creada: '+(user.created_at?new Date(user.created_at).toLocaleDateString('es-ES'):'—');
          const form=document.createElement('form');form.className='admin-password-form';form.dataset.userId=user.id;
          const input=document.createElement('input');input.type='password';input.minLength=8;input.required=true;input.autocomplete='new-password';input.placeholder='Nueva contraseña (8+ caracteres)';input.setAttribute('aria-label','Nueva contraseña para '+(user.email||'usuario'));
          const button=document.createElement('button');button.type='submit';button.textContent='Cambiar';if(user.id===currentUser||user.password_reset_allowed===false){const own=document.createElement('small');own.textContent=user.id===currentUser?'Tu cuenta: cambia la contraseña en Mi perfil.':'Cuenta administradora: usa Mi perfil o el enlace de recuperación.';card.append(head,created,own)}else{form.append(input,button);card.append(head,created,form)}adminUsers.append(card);
        }
        adminMessage.textContent=users.length+' cuentas';adminMessage.className='profile-message';
      }
      document.getElementById('refreshAdminUsers').addEventListener('click',()=>{adminMessage.textContent='Cargando cuentas…';checkAdmin(true)});
      adminUsers.addEventListener('submit', async event => {
        const request = event.target.closest('form[data-user-id]');
        if (!request) return;
        event.preventDefault();
        const input = request.querySelector('input'), button = request.querySelector('button');
        if (!currentUser || button.disabled || adminSection.hidden) return;
        const active = scopes, password = input.value;
        if (password.length < 8 || new TextEncoder().encode(password).length > 72) {
          input.setCustomValidity('Usa al menos 8 caracteres y una contraseña que no supere 72 bytes.');
          input.reportValidity();
          input.setCustomValidity('');
          return;
        }
        input.value = '';
        button.disabled = true;
        adminMessage.textContent = 'Actualizando contraseña…';
        try {
          const {error} = await db.functions.invoke('admin-users', {method:'POST', body:{action:'set-password', userId:request.dataset.userId, password}});
          if (error) throw error;
          if (active !== scopes) return;
          adminMessage.textContent = 'Contraseña actualizada. Informa al usuario para que vuelva a iniciar sesión.';
          adminMessage.className = 'profile-message ok';
        } catch {
          if (active !== scopes) return;
          adminMessage.textContent = 'No se pudo cambiar la contraseña. Comprueba el acceso y vuelve a intentarlo.';
          adminMessage.className = 'profile-message error';
        } finally { button.disabled = false; }
      });
      document.getElementById('adminSection').addEventListener('toggle',event=>{if(event.target.open)checkAdmin(true)});
      refreshSyncControls();
      if (!db) {
        setMessage('La conexión con las cuentas no está disponible. Puedes seguir usando el modo local.', 'error');
        for (const control of authPanel.querySelectorAll('input, button')) control.disabled = true;
        return;
      }
      let observedAuthEvent = false;
      db.auth.onAuthStateChange((event,session) => {
        if (event === 'INITIAL_SESSION' && (observedAuthEvent || authRequestPending)) return;
        if (event !== 'INITIAL_SESSION' && event !== 'SIGNED_IN' && event !== 'SIGNED_OUT') return;
        observedAuthEvent = true;
        if (event === 'SIGNED_OUT') { leaveAccount(); return; }
        const user = session?.user;
        if (currentUser && user?.id && user.id !== currentUser) leaveAccount();
        const generation = ++authGeneration;
        if (user?.id) {
          // Do not call back into Supabase while its auth callback holds a lock.
          setTimeout(() => { if (generation === authGeneration) void sync(user); }, 0);
        }
      });
      const startedAt = authGeneration;
      db.auth.getSession().then(({data}) => {
        if (startedAt !== authGeneration || observedAuthEvent || authRequestPending || !data?.session) return;
        return sync(data.session.user);
      }).catch(() => {
        if (startedAt === authGeneration && !observedAuthEvent && !authRequestPending) setMessage('No se pudo comprobar la sesión. Tus datos de invitado siguen disponibles.', 'error');
      });
    })();
