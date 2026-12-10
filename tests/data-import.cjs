
'use strict';
// Standalone regression test: run node --test tests/data-import.cjs from the repository.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
const source=fs.readFileSync(process.env.NUFRI_ATTENDANCE_FILES_JS || path.join(__dirname,'../attendance-files.js'),'utf8');
const rulesSource=fs.readFileSync(path.join(__dirname,'../nufri-rules.js'),'utf8');
const k=(year,m)=>'nufri-jornada-v1-'+year+'-'+m;
const months=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const fakeXlsx={utils:{sheet_to_json:s=>s},SSF:{parse_date_code:()=>null}};
function harness(seed={}){
  const values=new Map(Object.entries(seed)), calls={applied:[],confirm:[],fetchScript:[],toast:[],downloads:[],revoked:[]};
  const el=new Map(), blobs=new Map();
  let context='guest', canApply=true, selected={year:2027,month:0}, report={days:{},expenses:[],totals:{minutes:0,gross:null,available:null},hourlyRate:'',rate:null,lastRateDate:''};
  const stubElement=id=>{if(!el.has(id))el.set(id,{value:'',addEventListener(n,fn){this.handlers[n]=fn;},handlers:{},click(){}});return el.get(id)};
  const store={scope:()=>context,getItem:key=>values.has(key)?values.get(key):null,apply(changes){
    calls.applied.push(changes);
    for(const [key,v] of Object.entries(changes))v===null?values.delete(key):values.set(key,v);
  }};
  const realm={
    setTimeout:(callback,ms)=>ms===1000?(callback(),null):setTimeout(callback,ms),clearTimeout,
    Blob,URL:{createObjectURL(blob){const ref='blob:'+blobs.size;blobs.set(ref,blob);return ref;},
      revokeObjectURL(ref){calls.revoked.push(ref);blobs.delete(ref);}},
    document:{
      getElementById:stubElement,
      createElement:tag=>tag==='a'?{click(){calls.downloads.push({name:this.download,blob:blobs.get(this.href)});}}:{remove(){}},
      head:{append(script){calls.fetchScript.push(script);queueMicrotask(()=>script.onerror());}}
    },
    confirm(text){calls.confirm.push(text);return canApply},
    window:{XLSX:fakeXlsx}
  };
  vm.createContext(realm);
  vm.runInContext(rulesSource,realm);
  vm.runInContext(source,realm);
  const eur=new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR',minimumFractionDigits:2,maximumFractionDigits:2});
  const cop=new Intl.NumberFormat('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:0});
  realm.window.NufriAttendanceFiles.bind({
    store,rules:realm.window.NufriRules,months,years:Array.from({length:10},(_,y)=>2026+y),
    validYear:y=>Number.isInteger(y)&&y>=2026&&y<=2035,legacyRateKey:'nufri-settings-v1-hourly-rate',
    fmtHours:new Intl.NumberFormat('es-ES',{minimumFractionDigits:2,maximumFractionDigits:2}),fmtEUR:eur,fmtCOP:cop,
    getPeriod:()=>({...selected}),setMonth:m=>{selected.month=m;},getReport:()=>report,
    render(){},showActionToast(message){calls.toast.push(message);}
  });
  return{
    context:realm,el:stubElement,values,calls,changeScope:s=>context=s,
    changePeriod:(year,month)=>selected={year,month},setReport:v=>report=v,confirm:value=>canApply=value,
    readFile:mode=>stubElement(mode==='excel'?'importFile':'restoreFile').handlers.change(),
    download:mode=>stubElement(mode==='csv'?'exportBtn':'backupBtn').handlers.click()
  };
}
function sheet(rows,total,extras=[]){return[['Hora',10],['Total horas',total],...extras,['Fecha','Entrada','Salida','Almuerzo','Observaciones'],...rows];}
function book(sheets){return{SheetNames:Object.keys(sheets),Sheets:sheets};}
test('duplicate dates and invalid target leap-day fail before planning',async()=>{
  const h=harness();
  const jan=sheet([['07/01/2027','08:00','12:00',0]],4);
  const feb=sheet([['29/02/2028','08:00','12:00',0]],4);
  const repeated=sheet([['07/01/2027','08:00','12:00',0],['07/01/2027','08:00','12:00',0]],8);
  for(const [data,error] of [[book({Enero:jan,Febrero:feb}),/día no existe/],[book({Enero:repeated}),/duplicada/]]){
    h.context.window.XLSX={...fakeXlsx,read:()=>data};
    h.el('importFile').files=[{name:'fixture.xlsx',size:2,arrayBuffer:async()=>new ArrayBuffer(2)}];
    await h.readFile('excel');
    assert.match(h.calls.toast.at(-1),error);
  }
  assert.equal(h.calls.applied.length,0);
});
test('import handler applies one batch, preserves notes and handles night shift',async()=>{
  const h=harness({[k(2027,0)]:JSON.stringify({'7':['08:00','12:00','0','Mi nota'],'8':['08:00','12:00','','Otro día']})});
  const b=book({Enero:sheet([['07/01/2027','22:00','06:00',.5]],7.5,[['Mercado',12]]),Febrero:sheet([['01/02/2027','08:00','12:00',0]],4)});
  h.context.window.XLSX={...fakeXlsx,read:()=>b};
  h.el('importFile').files=[{name:'fixture.xlsx',size:2,arrayBuffer:async()=>new ArrayBuffer(2)}];
  await h.readFile('excel');
  assert.equal(h.calls.applied.length,1);
  assert.match(h.calls.confirm[0],/1 a actualizar/);
  assert.deepEqual(JSON.parse(h.values.get(k(2027,0)))['7'],['22:00','06:00','0.5','Mi nota']);
  assert.equal(JSON.parse(h.values.get(k(2027,0)))['8'][3],'Otro día');
  assert(h.values.has(k(2027,1)));
});
test('invalid backup or account change does not apply anything',async()=>{
  const h=harness();let file={name:'nufri.json',size:1,text:async()=>JSON.stringify({format:'nufri-attendance',version:1,records:{[k(2027,0)]:{},'access_token':'reject'}})};
  h.el('restoreFile').files=[file];
  await h.readFile('restore');assert.equal(h.calls.applied.length,0);assert.match(h.calls.toast.at(-1),/clave no admitida/);
  file.text=async()=>{h.changeScope('account-B');return JSON.stringify({format:'nufri-attendance',version:1,records:{[k(2027,0)]:{}}});};
  await h.readFile('restore');assert.equal(h.calls.applied.length,0);assert.match(h.calls.toast.at(-1),/Cambió la sesión/);
});
test('valid restore previews replacement and keeps other periods',async()=>{
  const h=harness({[k(2027,0)]:JSON.stringify({'4':['07:00','12:00','','']}),[k(2027,1)]:'{}'});
  h.el('restoreFile').files=[{name:'nufri.json',size:1,text:async()=>JSON.stringify({
    format:'nufri-attendance',version:1,records:{[k(2027,0)]:{'19':['08:00','13:00','','Texto']}}})}];
  await h.readFile('restore');
  assert.equal(h.calls.applied.length,1);assert.match(h.calls.confirm[0],/1 conjuntos existentes/);
  assert.deepEqual(Object.keys(JSON.parse(h.values.get(k(2027,0)))),['19']);
  assert.equal(h.values.get(k(2027,1)),'{}');
});
test('failed sheet loader is retryable',async()=>{
  const h=harness();h.context.window.XLSX=null;
  h.el('importFile').files=[{name:'fixture.xlsx',size:2,arrayBuffer:async()=>new ArrayBuffer(2)}];
  await h.readFile('excel');assert.match(h.calls.toast.at(-1),/No se pudo cargar/);
  await h.readFile('excel');assert.match(h.calls.toast.at(-1),/No se pudo cargar/);
  assert.equal(h.calls.fetchScript.length,2);
});

test('Excel previews, cancels, then updates only the matched expense',async()=>{
  const e='nufri-expenses-v1-2027-0';
  const row={id:'excel-2027-0-mercado',category:'Mercado',description:'Mi nota manual',amount:10};
  const unrelated={id:'personal-1',category:'Mercado',description:'Compra manual',amount:4};
  const h=harness({[e]:JSON.stringify([row,unrelated])});
  const load=(extra)=>{h.context.window.XLSX={...fakeXlsx,read:()=>book({Enero:sheet([['07/01/2027','08:00','12:00',0]],4,extra)})};h.el('importFile').files=[{name:'fixture.xlsx',size:2,arrayBuffer:async()=>new ArrayBuffer(2)}];};
  load([['Mercado',20]]);h.confirm(false);
  await h.readFile('excel');
  assert.match(h.calls.confirm[0],/10,00.*→.*20,00/);assert.match(h.calls.confirm[0],/incluso si los editaste/);assert.equal(h.calls.applied.length,0);
  h.confirm(true);load([['Mercado',20]]);await h.readFile('excel');
  assert.deepEqual(JSON.parse(h.values.get(e)),[{...row,amount:20},unrelated]);
  load([]);await h.readFile('excel');assert.match(h.calls.toast.at(-1),/No hay cambios/);
  load([['Mercado',0]]);await h.readFile('excel');
  assert.match(h.calls.confirm.at(-1),/20,00.*→ quitar/);assert.deepEqual(JSON.parse(h.values.get(e)),[unrelated]);
});

test('JSON rejects invalid shifts without altering any month and preserves valid old rows',async()=>{
  const jan=k(2027,0),feb=k(2027,1);
  const original=JSON.stringify({'19':['07:00','12:00','0','Original']});
  const h=harness({[jan]:original,[feb]:original});
  const load=(row)=>{h.el('restoreFile').files=[{name:'qa.json',size:3,text:async()=>JSON.stringify({format:'nufri-attendance',version:1,records:{[jan]:{'7':['22:00','06:00',.5,'Turno nocturno'],'8':['','','','Solo nota'],'9':['','','']},[feb]:{'4':row}}})}];};
  for(const row of [['08:00','16:00','-0.5'],['08:00','16:00','8'],['08:00','08:00',''],['08:00','',''],['','','1'],['08:00','16:00',null]]){
    load(row);await h.readFile('restore');
    assert.match(h.calls.toast.at(-1),/Febrero 2027, día 4/);
    assert.equal(h.calls.applied.length,0);assert.equal(h.calls.confirm.length,0);assert.equal(h.values.get(jan),original);assert.equal(h.values.get(feb),original);
  }
  load(['08:00','16:00','1']);await h.readFile('restore');
  assert.equal(h.calls.applied.length,1);
  assert.equal(JSON.parse(h.values.get(jan))['8'][3],'Solo nota');
  assert.equal(JSON.parse(h.values.get(jan))['7'][2],.5);
});

test('CSV retains the monthly report and JSON retains the canonical backup format',async()=>{
  const jan=k(2027,0), legacy='nufri-settings-v1-hourly-rate', avatar='nufri-settings-v1-profile-avatar-demo';
  const h=harness({[jan]:JSON.stringify({'19':['08:00','13:00','','Nota']}),[legacy]:'12',[avatar]:'"demo"'});
  h.setReport({
    days:{'19':['08:00','13:00','0.5','=1+1']},expenses:[{category:'Otros',description:'Compra "QA"',amount:10}],
    totals:{minutes:270,gross:54,available:44},hourlyRate:12,rate:4500,lastRateDate:'2026-12-09'
  });
  h.download('csv');
  const csv=h.calls.downloads[0];
  assert.equal(csv.name,'nufri-2027-01.csv');
  assert.match(csv.blob.type,/^text\/csv/);
  const listing=await csv.blob.text();
  assert.match(listing,/"2027-01-19";"08:00";"13:00";"0.5";"4,50";"'=1\+1"/);
  assert.match(listing,/"Compra ""QA"""/);
  assert.match(listing,/Fecha de referencia";"2026-12-09"/);
  assert.equal(new Uint8Array(await csv.blob.arrayBuffer())[0],0xef);
  h.download('backup');
  const backup=h.calls.downloads[1];
  assert.match(backup.name,/^nufri-respaldo-\d{4}-\d{2}-\d{2}\.json$/);
  assert.equal(backup.blob.type,'application/json');
  const payload=JSON.parse(await backup.blob.text());
  assert.equal(payload.version,1);
  assert.equal(payload.format,'nufri-attendance');
  assert.deepEqual(Object.keys(payload.records),[legacy,jan]);
  assert.equal(payload.records[jan]['19'][3],'Nota');
  assert.equal(h.calls.revoked.length,2);
});

test('a period change cancels an Excel selection, and aliases are not backup keys',async()=>{
  const h=harness();
  h.context.window.XLSX={...fakeXlsx,read:()=>book({Enero:sheet([['07/01/2027','08:00','12:00',0]],4)})};
  h.el('importFile').files=[{name:'fixture.xlsx',size:2,arrayBuffer:async()=>{h.changePeriod(2027,1);return new ArrayBuffer(2);}}];
  await h.readFile('excel');
  assert.match(h.calls.toast.at(-1),/Cambió el periodo/);
  for(const alias of ['nufri-jornada-2027-0','nufri-jornada-v1-2027-00','nufri-jornada-v1-2027-12','nufri-jornada-v1-2036-0']){
    h.el('restoreFile').files=[{name:'qa.json',size:3,text:async()=>JSON.stringify({format:'nufri-attendance',version:1,records:{[alias]:{}}})}];
    await h.readFile('restore');
    assert.match(h.calls.toast.at(-1),/clave no admitida/);
  }
  assert.equal(h.calls.applied.length,0);
});
