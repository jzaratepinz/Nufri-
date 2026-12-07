
'use strict';
// Standalone regression test: run node --test tests/data-import.cjs from the repository.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
const source=fs.readFileSync(process.env.NUFRI_ATTENDANCE_JS || path.join(__dirname,'../attendance.js'),'utf8');
const begin=source.indexOf('      // Excel analysis');
const end=source.indexOf("      $('restoreFile')?.addEventListener",begin);
assert(begin>=0&&end>begin);
const block=source.slice(begin,source.indexOf('\n',end));
const k=(year,m)=>'nufri-jornada-v1-'+year+'-'+m;
const months=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const fakeXlsx={utils:{sheet_to_json:s=>s},SSF:{parse_date_code:()=>null}};
function harness(seed={}){
  const values=new Map(Object.entries(seed)), calls={applied:[],confirm:[],fetchScript:[],toast:[]};
  const el=new Map();
  let context='guest';
  const stubElement=id=>{if(!el.has(id))el.set(id,{value:'',addEventListener(n,fn){this[n]=fn;},click(){}});return el.get(id)};
  const h={months,$:stubElement,ys:{value:'2027'},ms:{value:'0'},render(){},setTimeout,clearTimeout,
    document:{createElement:()=>({remove(){}}),head:{append(script){calls.fetchScript.push(script);queueMicrotask(()=>script.onerror())}}},
    confirm(text){calls.confirm.push(text);return true},showActionToast(msg){calls.toast.push(msg)},
    window:{XLSX:fakeXlsx,NufriRules:{evaluateShift(a,b,p){
      const parse=s=>s.split(':').reduce((m,i)=>m*60+Number(i),0);
      let minutes=parse(b)-parse(a);if(minutes<0)minutes+=1440;
      minutes-=Number(p||0)*60;
      return minutes>0?{status:'valid',workedMinutes:minutes}:{status:'invalid',reason:'Pausa inválida'};
    }},NufriStore:{scope:()=>context,getItem:key=>values.has(key)?values.get(key):null,apply(changes){calls.applied.push(changes);for(const [key,v] of Object.entries(changes))v===null?values.delete(key):values.set(key,v);}}}};
  vm.createContext(h);vm.runInContext(block+'\nthis.qa={parseExcelImport,planExcel,planRestore,handleDataFile,loadXlsx};',h);
  return{...h.qa,context:h,el:stubElement,values,calls,changeScope:s=>context=s};
}
function sheet(rows,total,extras=[]){return[['Hora',10],['Total horas',total],...extras,['Fecha','Entrada','Salida','Almuerzo','Observaciones'],...rows];}
function book(sheets){return{SheetNames:Object.keys(sheets),Sheets:sheets};}
test('duplicate dates and invalid target leap-day fail before planning',()=>{
  const h=harness();
  const jan=sheet([['07/01/2027','08:00','12:00',0]],4);
  const feb=sheet([['29/02/2028','08:00','12:00',0]],4);
  assert.throws(()=>h.parseExcelImport(fakeXlsx,book({Enero:jan,Febrero:feb}),2027),/día no existe/);
  const repeated=sheet([['07/01/2027','08:00','12:00',0],['07/01/2027','08:00','12:00',0]],8);
  assert.throws(()=>h.parseExcelImport(fakeXlsx,book({Enero:repeated}),2027),/duplicada/);
  assert.equal(h.calls.applied.length,0);
});
test('import handler applies one batch, preserves notes and handles night shift',async()=>{
  const h=harness({[k(2027,0)]:JSON.stringify({'7':['08:00','12:00','0','Mi nota'],'8':['08:00','12:00','','Otro día']})});
  const b=book({Enero:sheet([['07/01/2027','22:00','06:00',.5]],7.5,[['Mercado',12]]),Febrero:sheet([['01/02/2027','08:00','12:00',0]],4)});
  h.context.window.XLSX={...fakeXlsx,read:()=>b};
  h.el('importFile').files=[{name:'fixture.xlsx',size:2,arrayBuffer:async()=>new ArrayBuffer(2)}];
  await h.handleDataFile('excel');
  assert.equal(h.calls.applied.length,1);
  assert.match(h.calls.confirm[0],/1 a actualizar/);
  assert.deepEqual(JSON.parse(h.values.get(k(2027,0)))['7'],['22:00','06:00','0.5','Mi nota']);
  assert.equal(JSON.parse(h.values.get(k(2027,0)))['8'][3],'Otro día');
  assert(h.values.has(k(2027,1)));
});
test('invalid backup or account change does not apply anything',async()=>{
  const h=harness();let file={name:'nufri.json',size:1,text:async()=>JSON.stringify({format:'nufri-attendance',version:1,records:{[k(2027,0)]:{},'access_token':'reject'}})};
  h.el('restoreFile').files=[file];
  await h.handleDataFile('restore');assert.equal(h.calls.applied.length,0);assert.match(h.calls.toast.at(-1),/clave no admitida/);
  file.text=async()=>{h.changeScope('account-B');return JSON.stringify({format:'nufri-attendance',version:1,records:{[k(2027,0)]:{}}});};
  await h.handleDataFile('restore');assert.equal(h.calls.applied.length,0);assert.match(h.calls.toast.at(-1),/Cambió la sesión/);
});
test('valid restore previews replacement and keeps other periods',async()=>{
  const h=harness({[k(2027,0)]:JSON.stringify({'4':['07:00','12:00','','']}),[k(2027,1)]:'{}'});
  h.el('restoreFile').files=[{name:'nufri.json',size:1,text:async()=>JSON.stringify({
    format:'nufri-attendance',version:1,records:{[k(2027,0)]:{'19':['08:00','13:00','','Texto']}}})}];
  await h.handleDataFile('restore');
  assert.equal(h.calls.applied.length,1);assert.match(h.calls.confirm[0],/1 conjuntos existentes/);
  assert.deepEqual(Object.keys(JSON.parse(h.values.get(k(2027,0)))),['19']);
  assert.equal(h.values.get(k(2027,1)),'{}');
});
test('failed sheet loader is retryable',async()=>{
  const h=harness();h.context.window.XLSX=null;
  await assert.rejects(h.loadXlsx(),/No se pudo cargar/);
  await assert.rejects(h.loadXlsx(),/No se pudo cargar/);
  assert.equal(h.calls.fetchScript.length,2);
});

