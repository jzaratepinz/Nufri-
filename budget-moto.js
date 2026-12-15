/* Read only the personal budget block of a Cuentas de Moto backup. */
(function(root){
  'use strict';
  const r=root.NufriBudgetRules||(typeof require==='function'?require('./budget-rules.js'):null);
  const ARCHIVE='nufri-settings-v1-moto-budget-source';
  const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  const bad=()=>{throw new Error('El respaldo contiene datos de presupuesto que no se pudieron validar. No se modificó Nufri.');};
  const label=(x,max=120)=>typeof x==='string'&&x.trim()===x&&x.length>0&&x.length<=max;
  const peso=x=>{const n=Number(x);if((typeof x!=='number'&&typeof x!=='string')||String(x).trim()===''||!Number.isSafeInteger(n)||n<0||n>9999999999)bad();return n;};
  const id=x=>{if((typeof x!=='number'&&typeof x!=='string')||!String(x).match(/^\d{1,24}$/))bad();return String(x);};
  const nullable=(x,fn)=>x===undefined||x===null||x===''?null:fn(x);
  const month=x=>r.monthOK(x)?x:bad(), date=x=>r.dateOK(x)?x:bad(), name=x=>label(x)?x:bad();
  const day=x=>{if(!Number.isInteger(+x)||+x<1||+x>31)bad();return +x;};
  function map(x,fn){if(x===undefined)return {};if(!plain(x)||Object.keys(x).length>150)bad();return Object.fromEntries(Object.entries(x).map(([k,v])=>[name(k),fn(v)]));}
  function list(x,fn){if(x===undefined)return [];if(!Array.isArray(x)||x.length>15000)bad();return x.map(v=>plain(v)?fn(v):bad());}
  function extract(b){
    if(!plain(b)||!plain(b.cat))bad();
    return {
      cat:map(b.cat,peso),payDays:map(b.payDays,x=>Number(x)===0?0:day(x)),payStarts:map(b.payStarts,month),
      payRuleHistory:list(b.payRuleHistory,x=>{
        if(x.from>=x.until)bad();return {name:name(x.name),from:month(x.from),until:month(x.until),day:day(x.day),budget:peso(x.budget)};
      }),
      paidOutside:list(b.paidOutside,x=>({name:name(x.name),month:month(x.month),expenseId:nullable(x.expenseId,id),dueDate:nullable(x.dueDate,date),paidAt:nullable(x.paidAt,date),amount:nullable(x.amount,peso),budget:nullable(x.budget,peso)})),
      e:list(b.e,x=>{if(typeof (x.n??'')!=='string'||(x.n??'').length>2000)bad();return {id:id(x.id),c:name(x.c),f:date(x.f),v:peso(x.v),paymentMonth:nullable(x.paymentMonth,month),n:x.n??''};})
    };
  }
  function parse(file){
    if(!plain(file)||file.format!=='cuentas-de-moto'||file.version!==1||!plain(file.data))bad();
    return extract(file.data.b);
  }
  const bogotaDay=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  async function stableId(m,n){
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('cuentas-moto\0'+m+'\0'+n));
    const h=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
    return h.slice(0,8)+'-'+h.slice(8,12)+'-5'+h.slice(13,16)+'-8'+h.slice(17,20)+'-'+h.slice(20,32);
  }
  async function build(b, today, fromYear=2026,toYear=2035){
    const now=today.slice(0,7), out={}, names=new Set([...Object.keys(b.cat),...Object.keys(b.payDays),...b.payRuleHistory.map(x=>x.name),...b.paidOutside.map(x=>x.name),...b.e.map(x=>x.c)]);
    if(names.size>150)bad();
    const kk=(m,n)=>m+'\0'+n;
    const paid=new Map(), linked=new Map(), spent=new Map();
    for(const x of b.paidOutside){const k=kk(x.month,x.name);if(paid.has(k))bad();paid.set(k,x);if(x.expenseId)linked.set(x.expenseId,x);}
    for(const x of b.e){
      if(x.f>today)continue;
      const link=linked.get(x.id),m=x.paymentMonth||(link?.name===x.c?link.month:x.f.slice(0,7)),k=kk(m,x.c);
      const t=spent.get(k)||{sum:0,last:null,ids:new Set()};t.sum+=x.v;if(!t.last||x.f>t.last)t.last=x.f;t.ids.add(x.id);spent.set(k,t);
    }
    for(let y=fromYear;y<=toYear;y++)for(let mo=1;mo<=12;mo++){
      const m=y+'-'+String(mo).padStart(2,'0'),due=dd=>m+'-'+String(Math.min(dd,new Date(Date.UTC(y,mo,0)).getUTCDate())).padStart(2,'0');
      const rows=[];
      for(const n of names){
        const k=kk(m,n),record=paid.get(k),historic=b.payRuleHistory.find(z=>z.name===n&&z.from<=m&&m<z.until);
        const active=Object.hasOwn(b.payDays,n)&&b.payDays[n]>0&&m>=(b.payStarts[n]||now);
        const activity=spent.get(k), total=record?.budget??historic?.budget??(Object.hasOwn(b.cat,n)?b.cat[n]:0);
        const scheduled=record?.dueDate||(historic?due(historic.day):active?due(b.payDays[n]):record?due(1):null);
        const generic=Object.hasOwn(b.cat,n)&&!b.payDays[n]&&m>=now;
        if(!scheduled&&!activity&&!generic)continue;
        if(scheduled&&!scheduled.startsWith(m+'-'))bad();
        const manual=!!record&&(!record.expenseId||(activity?.ids.has(record.expenseId)&&activity.sum>=total));
        const byExpense=!manual&&total>0&&(activity?.sum||0)>=total;
        rows.push({id:await stableId(m,n),name:n,category:n,currency:'COP',fromMoto:true,cents:total*100,due:scheduled,
          covered:Math.min(total,activity?.sum||0)*100,paidLegacy:manual&&!record.paidAt,paidOn:manual?record.paidAt:byExpense?activity.last:null});
      }
      if(rows.length){if(!r.valid(rows,m))bad();out[m]=rows;}
    }
    return out;
  }
  const api={ARCHIVE,extract,parse,build};
  if(typeof module==='object'&&module.exports){module.exports=api;return;}
  root.NufriMotoBudget=api;
  const $=x=>document.getElementById(x), store=root.NufriStore, msg=x=>{$('budgetMotoMessage').textContent=x;};
  const period=()=> $('yearSelect').value+'-'+String(+$('monthSelect').value+1).padStart(2,'0');
  let pending=null, generation=0;
  const show=()=>{
    const host=$('budgetMotoExpenses');host.replaceChildren();
    try{
      const b=JSON.parse(store.getItem(ARCHIVE)||'null'), rows=b?.e.filter(x=>x.f.startsWith(period()+'-'))||[];
      if(!rows.length){host.textContent='Sin gastos importados para este mes.';return;}
      const fmt=new Intl.NumberFormat('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:0});
      for(const x of rows){
        const p=document.createElement('p');p.textContent=x.f+' · '+x.c+' · '+fmt.format(x.v)+' COP'+(x.n?' · '+x.n:'');host.append(p);
      }
    }catch{host.textContent='No se pudo leer el historial importado.';}
  };
  $('budgetMotoFile').onchange=async()=>{
    const input=$('budgetMotoFile'), file=input.files?.[0],n=++generation,scope=store.scope();
    input.value='';pending=null;$('budgetMotoApply').hidden=true;
    if(!file)return;
    if(!store.account())return msg('Inicia sesión en Nufri antes de elegir el respaldo.');
    if(file.size>7*1024*1024)return msg('El respaldo supera 7 MB.');
    try{
      const b=parse(JSON.parse(await file.text())), rows=await build(b,bogotaDay());
      if(n!==generation||scope!==store.scope())return;
      pending={b,rows,scope};const dueCount=Object.values(rows).flat().filter(x=>x.due).length;
      msg('Listo para importar: '+Object.keys(b.cat).length+' categorías, '+b.e.length+' gastos y '+dueCount+' vencimientos históricos o proyectados hasta 2035. Todo en COP, sin reemplazar pagos existentes.');
      $('budgetMotoApply').hidden=false;
    }catch(e){if(n===generation)msg(e instanceof SyntaxError?'El archivo no es JSON válido.':e.message);}
  };
  $('budgetMotoApply').onclick=()=>{
    if(!pending||!store.account()||pending.scope!==store.scope())return;
    try{
      const changes={[ARCHIVE]:JSON.stringify(pending.b)};let adds=0;
      for(const [m,rows] of Object.entries(pending.rows)){
        const key=r.KEY+m,current=JSON.parse(store.getItem(key)||'[]');
        if(!r.valid(current,m))bad();
        const ids=new Set(current.map(x=>x.id));
        const extra=rows.filter(x=>!ids.has(x.id)), next=[...current,...extra];if(!r.valid(next,m))bad();
        if(extra.length){changes[key]=JSON.stringify(next);adds+=extra.length;}
      }
      if(pending.scope!==store.scope())return;
      store.apply(changes);
      pending=null;$('budgetMotoApply').hidden=true;msg('Importado: '+adds+' registros nuevos. No se duplicaron los pagos existentes. Revisa el estado de sincronización.');
      root.dispatchEvent(new Event('nufri:budget-import'));show();
    }catch{msg('No se pudo completar la importación. No se guardó un resultado parcial.');}
  };
  for(const id of ['yearSelect','monthSelect','prevMonth','nextMonth','currentPeriodBtn'])$(id).addEventListener(['yearSelect','monthSelect'].includes(id)?'change':'click',show);
  root.addEventListener('nufri:scope',()=>{++generation;pending=null;$('budgetMotoApply').hidden=true;msg('');show();});
  root.addEventListener('nufri:period',show);root.addEventListener('nufri:data',show);show();
})(globalThis);
