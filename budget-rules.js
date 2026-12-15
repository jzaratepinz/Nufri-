/* Amounts are integer minor units and dates are civil days. */
(function(root){
  'use strict';
  const KEY='nufri-settings-v1-budget-';
  const monthOK=x=>typeof x==='string'&&/^20\d\d-(0[1-9]|1[0-2])$/.test(x);
  const dateOK=x=>{if(typeof x!=='string'||!/^20\d\d-\d\d-\d\d$/.test(x))return false;const d=new Date(x+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===x;};
  const categories=['Mercado','Plan celular','Ocio','Viajes','Otros'];
  const cents=x=>{if(typeof x!=='string'||!/^\d{1,7}([.,]\d{1,2})?$/.test(x.trim()))return 0;return Math.round(Number(x.replace(',','.'))*100);};
  const text=(x,max)=>typeof x==='string'&&x.trim()===x&&x.length>0&&x.length<=max;
  const valid=(list,month)=>monthOK(month)&&Array.isArray(list)&&list.length<=150&&
    new Set(list.map(x=>x?.id)).size===list.length&&list.every(x=>x&&Object.keys(x).every(k=>['id','name','category','cents','due','paidOn','currency'].includes(k))&&
    /^[a-f\d-]{36}$/i.test(x.id||'')&&text(x.name,120)&&text(x.category,120)&&Number.isSafeInteger(x.cents)&&x.cents>0&&x.cents<=999999999999&&(x.currency===undefined||['EUR','COP'].includes(x.currency))&&dateOK(x.due)&&x.due.startsWith(month+'-')&&(x.paidOn===null||dateOK(x.paidOn)));
  const addDays=(x,n)=>new Date(Date.parse(x+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
  const dayFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'});
  function budgetDay(d=new Date()){const p=Object.fromEntries(dayFormat.formatToParts(d).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;}
  const status=(x,today)=>x.paidOn?'paid':x.due<today?'late':'pending';
  const summarize=(rows,today)=>rows.reduce((a,x)=>{const s=status(x,today);a.total+=x.cents;const part=s==='paid'?x.cents:0;a.paid+=part;if(s!=='paid')a.pending+=x.cents-part;if(s==='late')a.late+=x.cents-part;return a;},{total:0,paid:0,pending:0,late:0});
  function forMonth(source,month,id){const [y,m]=month.split('-').map(Number),last=new Date(Date.UTC(y,m,0)).getUTCDate();return source.map(x=>({...x,id:id(),due:month+'-'+String(Math.min(last,+x.due.slice(-2))).padStart(2,'0'),paidOn:null}));}
  const api=Object.freeze({KEY,monthOK,dateOK,categories,cents,valid,addDays,budgetDay,status,summarize,forMonth});
  if(typeof module==='object'&&module.exports)module.exports=api;else root.NufriBudgetRules=api;
})(globalThis);
