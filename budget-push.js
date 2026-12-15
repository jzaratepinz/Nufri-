(() => {
  'use strict';
  const $=id=>document.getElementById(id), store=window.NufriStore, box=$('budgetPush');
  const state=$('budgetPushStatus'),enable=$('budgetEnable'),disable=$('budgetDisable');
  const ready=(text,on=false,off=false)=>{state.textContent=text;enable.hidden=!on;disable.hidden=!off;};
  let reg, key, row, sub, seq=0, busy=false, revoked=true;
  const installed=()=>navigator.standalone===true||matchMedia('(display-mode: standalone)').matches;
  const apple=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const owned=(id,n)=>store.account()===id&&n===seq;
  ready('Abre este panel para revisar los avisos.');
  async function refresh(){
    if(busy||!box.open)return;
    const n=++seq,id=store.account();key=null;reg=null;sub=null;row=null;
    if(!id)return ready('Inicia sesión para activar los avisos automáticos.');
    if(!apple()||!installed())return ready('Las notificaciones automáticas están previstas para Nufri instalada en iPhone o iPad.');
    if(!('serviceWorker' in navigator)||!('Notification' in window))return ready('Este dispositivo no admite avisos en esta instalación.');
    if(!revoked)return ready('No se pudieron desvincular los avisos de la sesión anterior.');
    ready('Revisando disponibilidad…');
    try{
      const [registration,conf,result]=await Promise.all([navigator.serviceWorker.getRegistration(),store.pushConfig(),store.pushTable().select('subscription').eq('user_id',id).maybeSingle()]);
      if(!owned(id,n))return;
      if(conf?.error||result.error||!/^B[A-Za-z0-9_-]{86}$/.test(conf?.data?.publicKey||''))return ready('Los avisos automáticos no están disponibles todavía. Puedes añadir el pago al calendario.');
      if(!registration?.active||!registration.pushManager)return ready('La app aún no está lista para notificar. Cierra la app, vuelve a abrirla y revisa.');
      reg=registration;key=conf.data.publicKey;row=result.data;sub=await reg.pushManager.getSubscription();
      if(!owned(id,n))return;
      const current=!!sub&&sub.endpoint===row?.subscription?.endpoint;
      ready(current?'Avisos activos en este dispositivo.':row?'Los avisos están activos en otro dispositivo. Activarlos aquí lo reemplaza.':'Desactivados. Se avisa dos días antes del vencimiento.',!current&&Notification.permission!=='denied',!!row);
      if(Notification.permission==='denied'&&!current)state.textContent='El dispositivo bloqueó las notificaciones de Nufri. Revisa sus Ajustes.';
    }catch{if(owned(id,n))ready('No se pudo consultar el servicio; puedes reintentar.');}
  }
  enable.onclick=async()=>{
    const id=store.account(), n=seq;if(!id||busy||!key||!reg||!revoked)return;
    busy=true;enable.disabled=disable.disabled=true;
    let created;
    try{
      if(row&&!confirm('¿Recibir los avisos en este dispositivo en lugar del anterior?'))return;
      const bytes=Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')+'='),x=>x.charCodeAt(0));
      const device=sub||(created=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes}));
      if(!owned(id,n))throw Error();
      const {error}=await store.pushTable().upsert({user_id:id,subscription:device.toJSON()},{onConflict:'user_id'});
      if(error||!owned(id,n))throw Error();
    }catch{
      if(created)await created.unsubscribe().catch(()=>{});
      if(owned(id,n))ready('No se pudo activar. Verifica el permiso y revisa el estado.');
      return;
    }finally{busy=false;enable.disabled=disable.disabled=false;}
    await refresh();
  };
  disable.onclick=async()=>{
    const id=store.account(),n=seq;if(!id||busy||!row)return;
    busy=true;enable.disabled=disable.disabled=true;
    try{
      const {error}=await store.pushTable().delete().eq('user_id',id);if(error)throw Error();
      if(owned(id,n)&&sub?.endpoint===row?.subscription?.endpoint)await sub.unsubscribe();
    }catch{if(owned(id,n))ready('No se pudo confirmar la desactivación. Revisa el estado.');return;}
    finally{busy=false;enable.disabled=disable.disabled=false;}
    await refresh();
  };
  let previous=store.account();
  window.addEventListener('nufri:scope',async()=>{
    const prior=previous;previous=store.account();++seq;
    ready('Revisando cuenta…');
    if(prior&&prior!==previous){
      revoked=false;
      try{const local=await navigator.serviceWorker?.getRegistration();const device=await local?.pushManager?.getSubscription();revoked=!device||await device.unsubscribe();}
      catch{/* Do not attach the same subscription to another account. */}
    }
    refresh();
  });
  box.addEventListener('toggle',refresh);$('budgetRefresh').onclick=refresh;
  window.addEventListener('online',refresh);
})();
