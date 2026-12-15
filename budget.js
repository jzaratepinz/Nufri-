(() => {
  'use strict';
  const $=id=>document.getElementById(id), r=window.NufriBudgetRules, store=window.NufriStore;
  const month=()=> $('yearSelect').value+'-'+String(+$('monthSelect').value+1).padStart(2,'0');
  const euro=new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR'});
  const cop=new Intl.NumberFormat('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:0});
  const money=(n,c)=>c==='COP'?cop.format(n/100)+' COP':euro.format(n/100), today=()=>r.spainDay(), uuid=()=>crypto.randomUUID();
  let editing=null, current='', corrupt=false;
  const get=m=>{const raw=store.getItem(r.KEY+m);if(raw===null)return [];const rows=JSON.parse(raw);if(!r.valid(rows,m))throw Error();return rows;};
  const message=t=>{$('budgetMessage').textContent=t;};
  function reset(){
    editing=null;$('budgetForm').reset();$('budgetDue').required=true;$('budgetSave').textContent='Añadir pago';$('budgetCancel').hidden=true;
  }
  function save(rows,text){
    if(!r.valid(rows,month()))return message('Revisa los datos. Se admiten hasta 150 pagos por mes.');
    try{store.setItem(r.KEY+month(),JSON.stringify(rows));reset();render();message(text);}
    catch{message('No se guardó el cambio. Revisa el almacenamiento e inténtalo otra vez.');}
  }
  function node(tag,value){const x=document.createElement(tag);x.textContent=value;return x;}
  function button(label,act){const b=node('button',label);b.type='button';b.addEventListener('click',act);return b;}
  function calendar(x){
    // Standalone calendar fallback. Changes to this payment do not alter an imported event.
    const esc=s=>s.replace(/[\\,;]/g,c=>'\\'+c).replace(/[\r\n]+/g,' ');
    const day=s=>s.replaceAll('-','');
    const created=new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z');
    const blob=new Blob([['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Nufri//Avisos//ES','BEGIN:VEVENT','UID:'+x.id+'@nufri.local','DTSTAMP:'+created,'DTSTART;VALUE=DATE:'+day(x.due),'SUMMARY:Pago Nufri: '+esc([...x.name].slice(0,45).join('')),'BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:Pago de Nufri','TRIGGER:-P2D','END:VALARM','END:VEVENT','END:VCALENDAR',''].join('\r\n')],{type:'text/calendar;charset=utf-8'});
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='recordatorio-nufri.ics';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    message('Importa el archivo en tu calendario para recibir el aviso. Si cambias o pagas la obligación, actualiza el evento allí.');
  }
  function render(){
    const m=month();if(!r.monthOK(m))return;
    if(current!==m){current=m;reset();message('');}
    $('budgetPeriod').textContent=$('monthSelect').selectedOptions[0].textContent+' '+$('yearSelect').value;
    $('budgetDue').min=m+'-01';$('budgetDue').max=r.addDays(r.addDays(m+'-28',4).slice(0,7)+'-01',-1);
    let rows;try{rows=get(m);corrupt=false;}catch{rows=[];corrupt=true;}
    $('budgetSave').disabled=corrupt;$('budgetCopy').disabled=corrupt||rows.length>0;
    const t=today(), euros=rows.filter(x=>x.currency!=='COP'), pesos=rows.filter(x=>x.currency==='COP');
    const total=r.summarize(euros,t), other=r.summarize(pesos,t);
    for(const [key,amount] of Object.entries(total))$('budget'+key[0].toUpperCase()+key.slice(1)).textContent=corrupt?'—':[euros.length||!pesos.length?money(amount):'',pesos.length?money(other[key],'COP'):''].filter(Boolean).join(' · ');
    const host=$('budgetList');host.replaceChildren();
    if(corrupt){host.append(node('p','No se pudo leer el presupuesto. No se reemplazaron tus datos.'));return;}
    const filter=$('budgetFilter').value, visible=rows.filter(x=>{const s=r.status(x,t);return filter==='all'||filter===s||(filter==='pending'&&s==='late');}).sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'));
    if(!visible.length)host.append(node('p',rows.length?'No hay pagos con ese estado.':'Todavía no hay pagos en este mes.'));
    for(const x of visible){
      const s=r.status(x,t), item=node('article',''), info=node('div',''), actions=node('div','');
      item.className='budget-entry';item.dataset.state=s;actions.className='budget-actions';
      const detail=(s==='paid'?x.paidOn?'Pagado el '+x.paidOn:'Pagado · fecha no registrada':s==='late'?'Vencido':'Pendiente de pago');
      info.append(node('strong',x.name+' · '+money(x.cents,x.currency)),node('small',x.category+' · '+(x.due?'Vence '+x.due:'Sin fecha programada')+' · '+detail+(x.covered&&s!=='paid'?' · Pendiente '+money(x.cents-x.covered,x.currency):'')));
      const mutate=(fn,text)=>{try{const latest=get(m);if(month()===m&&latest.some(y=>y.id===x.id))save(fn(latest),text);}catch{message('No se pudo leer el pago.');}};
      actions.append(button(s==='paid'?'Volver a pendiente':'Marcar pagado',()=>{
        if(s!=='paid'&&x.due&&x.due.slice(0,7)>today().slice(0,7))return message('El pago pertenece a un mes futuro.');
        mutate(list=>list.map(y=>y.id===x.id?{...y,paidOn:(y.paidOn||y.paidLegacy)?null:today(),paidLegacy:false,covered:(y.paidOn||y.paidLegacy)?0:y.covered}:y),'Estado de pago actualizado.');
      }),button('Editar',()=>{
        editing={id:x.id,scope:store.scope(),month:m,record:JSON.stringify(x)};
        $('budgetName').value=x.name;if(!Array.from($('budgetCategory').options).some(o=>o.value===x.category))$('budgetCategory').add(new Option(x.category,x.category));$('budgetCategory').value=x.category;$('budgetCurrency').value=x.currency||'EUR';$('budgetAmount').value=(x.cents/100).toFixed(x.currency==='COP'?0:2);$('budgetDue').required=!x.fromMoto;$('budgetDue').value=x.due||'';
        $('budgetSave').textContent='Guardar cambios';$('budgetCancel').hidden=false;$('budgetName').focus();
      }),button('Eliminar',()=>{if(confirm('¿Quitar este pago del presupuesto? No se borrarán gastos ni jornadas.'))mutate(list=>list.filter(y=>y.id!==x.id),'Pago eliminado.');}));
      if(s!=='paid'&&x.due)actions.append(button('Añadir al calendario',()=>calendar(x)));
      item.append(info,actions);host.append(item);
    }
  }
  $('budgetForm').addEventListener('submit',e=>{
    e.preventDefault();if(corrupt)return;
    try{
      const m=month(),rows=get(m), old=editing?rows.find(x=>x.id===editing.id):null;
      if(editing&&(!old||editing.scope!==store.scope()||editing.month!==m||editing.record!==JSON.stringify(old)))return message('Cambió el pago o la sesión. Cancela y abre el pago de nuevo.');
      const c=$('budgetCurrency').value, amount=Number($('budgetAmount').value);
      if(c==='COP'&&!Number.isSafeInteger(amount))return message('Los pesos colombianos se registran sin decimales.');
      const units=c==='COP'&&amount>0&&amount<=9999999999?amount*100:r.cents($('budgetAmount').value);
      if(units<=0&&(!old?.fromMoto||units!==0))return message('Escribe un importe válido.');
      const x={...old,id:old?.id??uuid(),name:$('budgetName').value.trim(),category:$('budgetCategory').value,currency:c,cents:units,covered:old?.currency===c?Math.min(old.covered||0,units):0,due:$('budgetDue').value||null,paidOn:old?.paidOn??null};
      save(old?rows.map(y=>y.id===x.id?x:y):[...rows,x],old?'Pago actualizado.':'Pago añadido.');
    }catch{message('No se pudo guardar el pago.');}
  });
  window.addEventListener('nufri:budget-import',render);
  $('budgetCancel').onclick=()=>{reset();message('');};
  $('budgetCopy').onclick=()=>{try{
    const m=month(),previous=r.addDays(m+'-01',-1).slice(0,7), rows=get(previous);
    if(get(m).length)return message('Solo se puede copiar a un mes sin pagos.');
    if(!rows.length)return message('El mes anterior no tiene pagos.');
    if(confirm('¿Copiar '+rows.length+' pagos como pendientes? El mes anterior no cambia.'))save(r.forMonth(rows,m,uuid),'Pagos copiados como pendientes.');
  }catch{message('No se pudieron copiar los pagos.');}};
  $('budgetFilter').onchange=render;
  for(const id of ['yearSelect','monthSelect','prevMonth','nextMonth','currentPeriodBtn']){
    $(''+id).addEventListener(['yearSelect','monthSelect'].includes(id)?'change':'click',render);
  }
  window.addEventListener('nufri:scope',()=>{reset();$('budgetFilter').value='all';message('');render();});
  window.addEventListener('nufri:data',render);
  window.addEventListener('nufri:period',render);
  window.addEventListener('focus',render);
  render();
})();
