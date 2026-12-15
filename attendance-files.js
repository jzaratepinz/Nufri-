/* Jornada Nufri: CSV report, Excel import, and JSON backup/restore. */
(() => {
  'use strict';
  function downloadFile(name, text, type) {
    const url=URL.createObjectURL(new Blob([text],{type}));
    const link=document.createElement('a');
    link.href=url;
    link.download=name;
    try { link.click(); }
    finally { setTimeout(()=>URL.revokeObjectURL(url),1000); }
  }

  // One binding owns the pending transfer. The dashboard supplies the active
  // period, scoped persistence and render/status callbacks.
  function bind({
    store,rules,months,years,validYear,legacyRateKey,fmtHours,fmtEUR,fmtCOP,
    getPeriod,setMonth,getReport,render,showActionToast
  }) {
    const $=id=>document.getElementById(id);
    // A spreadsheet may execute an unescaped text cell as a formula.
    const csvSafe=v=>/^[\s]*[=+@-]|^[\t\r\n]/.test(String(v))?"'"+v:v;
    const pad=value=>String(value).padStart(2,'0');
    function exportCSV(){
      const {year,month}=getPeriod();
      const {days,expenses,totals,hourlyRate,rate,lastRateDate}=getReport();
      const rows=[['Fecha','Entrada','Salida','Pausa (h)','Total (h)','Observaciones']];
      const lastDay=new Date(year,month+1,0).getDate();
      for(let d=1;d<=lastDay;d++){
        const [start,end,pause,note]=days[String(d)]||[];
        const shift=rules.evaluateShift(start,end,pause??'');
        const total=shift.status==='valid'?fmtHours.format(shift.workedMinutes/60):start&&end?'Revisar jornada':'';
        rows.push([year+'-'+pad(month+1)+'-'+pad(d),start||'',end||'',pause||'',total,csvSafe(note||'')]);
      }
      rows.push(['','','','',''],['Gastos del mes','','','','']);
      for(const x of expenses)rows.push([csvSafe(x.category||'Otros'),csvSafe(x.description||''),fmtEUR.format(Number(x.amount)||0),'','']);
      rows.push(
        ['','','','',''],
        ['Tarifa por hora (EUR)',hourlyRate??''],
        ['Horas del mes',fmtHours.format(totals.minutes/60)],
        ['Valor estimado (EUR)',totals.gross===null?'':fmtEUR.format(totals.gross)],
        ['Disponible estimado (EUR)',totals.available===null?'':fmtEUR.format(totals.available)],
        ['Valor estimado (COP)',totals.gross===null||rate===null?'':fmtCOP.format(totals.gross*rate)],
        ['Tasa EUR/COP de referencia',rate??''],
        ['Fecha de referencia',lastRateDate]
      );
      const csv='\ufeff'+rows.map(r=>r.map(v=>`"${String(v).replaceAll('"','""')}"`).join(';')).join('\r\n');
      downloadFile(`nufri-${year}-${pad(month+1)}.csv`, csv, 'text/csv;charset=utf-8');
      showActionToast(`Descargando ${months[month]} ${year} en CSV.`, 2600);
    }

    // Excel analysis and JSON restore prepare a complete plan before publishing one batch.
    let xlsxLoadPromise=null, transferBusy=false;
    const DATA_FILE_LIMIT=12*1024*1024;
    const validDay=(y,m,d)=>Number.isInteger(y)&&y>=1900&&y<=9999&&Number.isInteger(m)&&m>=0&&m<=11&&Number.isInteger(d)&&d>=1&&d<=new Date(y,m+1,0).getDate();
    const budget=window.NufriBudgetRules;
    const budgetKey=(y,m)=>budget?.KEY+y+'-'+pad(m+1);
    const motoArchive='nufri-settings-v1-moto-budget-source';
    const keySet=()=>[legacyRateKey,...(window.NufriMotoBudget?[motoArchive]:[]),...years.flatMap(y=>months.flatMap((_,m)=>[...Object.values(rules.periodKeys(y,m)),...(budget?[budgetKey(y,m)]:[])]))];
    const readRaw=k=>store.getItem(k);
    // Discover the period from the suffix, then require the exact canonical key.
    function parsePeriodKey(key) {
      if(budget&&key.startsWith(budget.KEY)){
        const ym=key.slice(budget.KEY.length),[y,m]=ym.split('-').map(Number);
        return budget.monthOK(ym)&&validYear(y)?{kind:'budget',y,m:m-1}:null;
      }
      const suffix=key.match(/-(\d{4})-(\d{1,2})$/);
      if(!suffix)return null;
      const [,year,month]=suffix,y=+year,m=+month;
      if(!validYear(y)||m>=months.length)return null;
      const match=Object.entries(rules.periodKeys(y,m)).find(([,canonical])=>key===canonical);
      return match?{kind:match[0],y,m}:null;
    }
    const readJSON=(k,fallback)=>{const raw=readRaw(k);return raw===null?fallback:JSON.parse(raw)};
    const scopeStamp=()=>store.scope?.();
    const assertScope=stamp=>{if(scopeStamp()!==stamp)throw new Error('Cambió la sesión. Vuelve a seleccionar el archivo.');};
    const plain=val=>val!==null&&typeof val==='object'&&!Array.isArray(val);
    const withinTime=v=>typeof v==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);
    const rateValid=v=>v===''||typeof v==='number'&&Number.isFinite(v)&&v>=0;
    function loadXlsx(){
      if(window.XLSX)return Promise.resolve(window.XLSX);
      if(!xlsxLoadPromise)xlsxLoadPromise=new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        const finish=(error,callback)=>{clearTimeout(timer);if(error){script.remove();reject(error)}else resolve(callback)};
        const failed=()=>finish(new Error('No se pudo cargar el lector de Excel. Comprueba la conexión e inténtalo otra vez.'));
        const timer=setTimeout(failed,15000);
        script.src='https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
        script.integrity='sha384-EnyY0/GSHQGSxSgMwaIPzSESbqoOLSexfnSMN2AP+39Ckmn92stwABZynq1JyzdT';
        script.crossOrigin='anonymous';
        script.async=true;script.onload=()=>window.XLSX?finish(null,window.XLSX):failed();script.onerror=failed;
        document.head.append(script);
      }).catch(error=>{xlsxLoadPromise=null;throw error});
      return xlsxLoadPromise;
    }
    function parseExcelImport(xlsx,workbook,destinationYear){
      if(!validYear(destinationYear))throw new Error('Selecciona un año de destino válido.');
      const norm=value=>String(value??'').trim().toLocaleLowerCase('es');
      const has=value=>value!==null&&value!==undefined&&String(value).trim()!=='';
      const number=value=>{
        if(typeof value==='number'&&Number.isFinite(value))return value;
        if(!has(value))return null;
        let str=String(value).trim().replace(/[€$\s]/g,'');
        if(str.includes(',')&&str.includes('.'))str=str.lastIndexOf(',')>str.lastIndexOf('.')?str.replace(/\./g,'').replace(',','.'):str.replace(/,/g,'');
        else str=str.replace(',','.');
        if(!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(str))return null;
        const result=Number(str);return Number.isFinite(result)?result:null;
      };
      const dateParts=value=>{
        if(value instanceof Date&&Number.isFinite(value.getTime()))return[value.getFullYear(),value.getMonth(),value.getDate()];
        if(typeof value==='number'&&value>10000){const d=xlsx.SSF.parse_date_code(value,{date1904:Boolean(workbook.Workbook?.WBProps?.date1904)});return d?[d.y,d.m-1,d.d]:null}
        const d=String(value??'').trim().match(/(?:^|\s)(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        if(d)return[+d[3],+d[2]-1,+d[1]];
        const iso=String(value??'').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
        return iso?[+iso[1],+iso[2]-1,+iso[3]]:null;
      };
      const time=value=>{
        if(!has(value))return'';
        if(value instanceof Date&&Number.isFinite(value.getTime()))return String(value.getHours()).padStart(2,'0')+':'+String(value.getMinutes()).padStart(2,'0');
        if(typeof value==='number'&&Number.isFinite(value)&&value>=0){
          const min=Math.floor((value%1)*1440+0.000001);
          return String(Math.floor(min/60)).padStart(2,'0')+':'+String(min%60).padStart(2,'0');
        }
        const t=String(value).trim().match(/^(\d{1,2}):([0-5]\d)(?::00)?$/);
        return t&&+t[1]<24?t[1].padStart(2,'0')+':'+t[2]:null;
      };
      const monthNames=months.map(norm), result={};
      for(const sheetName of workbook.SheetNames){
        const month=monthNames.indexOf(norm(sheetName));if(month<0)continue;
        if(Object.hasOwn(result,month))throw new Error(sheetName+': hay más de una hoja para el mismo mes.');
        const rows=xlsx.utils.sheet_to_json(workbook.Sheets[sheetName],{header:1,raw:true,defval:null,blankrows:true});
        const header=rows.findIndex(row=>row.some(v=>norm(v)==='fecha')&&row.some(v=>norm(v)==='entrada')&&row.some(v=>norm(v)==='salida')&&row.some(v=>norm(v).startsWith('almuerzo')));
        if(header<0){if(rows.some(row=>row.some(has)))throw new Error(sheetName+': columnas Fecha, Entrada, Salida y Almuerzo no encontradas.');continue;}
        const cols=rows[header].map(norm),dateCol=cols.indexOf('fecha'),entryCol=cols.indexOf('entrada'),exitCol=cols.indexOf('salida'),breakCol=cols.findIndex(v=>v.startsWith('almuerzo')),noteCol=cols.findIndex(v=>v.startsWith('observaci'));
        const days={},seen=new Set();let calculated=0;
        for(let i=header+1;i<rows.length;i++){
          const row=rows[i], entryRaw=row[entryCol], exitRaw=row[exitCol], breakRaw=row[breakCol], note=noteCol<0?'':String(row[noteCol]??'').trim();
          const meaningful=[entryRaw,exitRaw,breakRaw,note].some(has), d=dateParts(row[dateCol]);
          const rowLabel=sheetName+', fila '+(i+1)+': ';
          if(!d){if(meaningful)throw new Error(rowLabel+'falta una fecha válida.');continue;}
          const [sourceYear,sourceMonth,day]=d;
          if(!validDay(sourceYear,sourceMonth,day)||sourceMonth!==month)throw new Error(rowLabel+'la fecha no corresponde a esta hoja.');
          if(!meaningful)continue;
          if(!validDay(destinationYear,month,day))throw new Error(rowLabel+'el día no existe en el año de destino '+destinationYear+'.');
          if(seen.has(day))throw new Error(rowLabel+'fecha duplicada: día '+day+'.');
          seen.add(day);
          const entry=time(entryRaw),exit=time(exitRaw),pause=number(breakRaw);
          if(entry===null||exit===null||(has(breakRaw)&&pause===null)||pause<0||note.length>2000)throw new Error(rowLabel+'hora, pausa u observación no válida.');
          if(!entry&&!exit&&!has(breakRaw)&&note){days[day]=['','','',note];continue;}
          if(!entry||!exit||entry===exit)throw new Error(rowLabel+'escribe entrada y salida distintas.');
          const shift=rules.evaluateShift(entry,exit,pause==null?'':String(pause));
          if(shift.status!=='valid')throw new Error(rowLabel+(shift.reason||'duración o pausa no válida.'));
          days[day]=[entry,exit,pause==null?'':String(pause),note];calculated+=shift.workedMinutes/60;
        }
        const readTotal=label=>{const target=norm(label);for(let r=0;r<header;r++)for(let c=0;c<rows[r].length-1;c++)if(norm(rows[r][c])===target)return rows[r][c+1];return null;};
        const wage=number(readTotal('Hora')), total=number(readTotal('Total horas')), salary=number(readTotal('Sueldo'));
        if(wage==null||wage<0||total==null||total<0)throw new Error(sheetName+': faltan la tarifa o el total de horas válidos.');
        if(Math.abs(calculated-total)>0.01000001)throw new Error(sheetName+': las horas de las jornadas no coinciden con el total de la hoja.');
        const expenses=[];
        for(const [label,category,id] of [['Vuelo','Viajes','vuelo'],['Mercado','Mercado','mercado']]){
          const v=readTotal(label),amount=number(v);if(has(v)&&(amount==null||amount<0))throw new Error(sheetName+': importe no válido en '+label+'.');
          if(amount!==null)expenses.push({id:'excel-'+destinationYear+'-'+month+'-'+id,category,description:label+' (Excel)',amount});
        }
        if(has(readTotal('Sueldo'))&&(salary==null||salary<0))throw new Error(sheetName+': sueldo no válido.');
        const adjustment=salary==null?0:Number((salary-calculated*wage).toFixed(2));
        if(salary!==null)expenses.push({id:'excel-'+destinationYear+'-'+month+'-ajuste',category:'Otros',description:'Ajuste del sueldo (Excel)',amount:Math.max(0,-adjustment)});
        result[month]={days,wage,expenses};
      }
      if(!Object.keys(result).length)throw new Error('No encontré hojas mensuales con columnas Fecha, Entrada, Salida y Almuerzo.');
      return result;
    }
    function planExcel(monthRows,year){
      const changes={},details=[];let collisions=0, expenseCollisions=0;
      const formatAmount=new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR'});
      for(const [m,row] of Object.entries(monthRows)){
        const {days:dk,expenses:ek,rate:wk}=rules.periodKeys(year,m);
        const days=readJSON(dk,{}),expenses=readJSON(ek,[]),oldRate=readJSON(wk,null);
        if(!plain(days)||!Array.isArray(expenses))throw new Error(months[m]+': hay datos locales con formato desconocido; no se han modificado.');
        let add=0,update=0,addedExpenses=0,changedExpenses=0;
        const expenseChanges=[];
        for(const [day,newRow] of Object.entries(row.days)){
          const old=days[day],next=[...newRow];if(!next[3])next[3]=old?.[3]||'';
          if(!old)add++;else if(JSON.stringify([old[0]??'',old[1]??'',old[2]??'',old[3]??''])!==JSON.stringify(next))update++;
          days[day]=next;
        }
        // Match only known Excel entries by their stable month-and-category id.
        // Blank cells produce no entry; an explicit zero is a proposed removal.
        for(const item of row.expenses){
          const i=expenses.findIndex(saved=>saved?.id===item.id);
          if(i<0){if(item.amount>0){expenses.push(item);addedExpenses++;}continue;}
          const previous=expenses[i], oldAmount=Number(previous.amount);
          if(oldAmount===item.amount)continue;
          if(item.amount===0)expenses.splice(i,1);
          else expenses[i]={...previous,amount:item.amount};
          changedExpenses++;
          expenseChanges.push('  · '+item.description+': '+formatAmount.format(oldAmount)+' → '+(item.amount===0?'quitar':formatAmount.format(item.amount)));
        }
        const rateChanged=oldRate!==null&&oldRate!==row.wage;
        collisions+=update+changedExpenses+(rateChanged?1:0);expenseCollisions+=changedExpenses;
        if(add||update)changes[dk]=JSON.stringify(days);
        if(oldRate!==row.wage)changes[wk]=JSON.stringify(row.wage);
        if(addedExpenses||changedExpenses)changes[ek]=JSON.stringify(expenses);
        details.push(months[m]+': '+add+' nuevas, '+update+' a actualizar, '+addedExpenses+' gastos nuevos, '+changedExpenses+' gastos de Excel a modificar'+(rateChanged?', cambia la tarifa':oldRate===null?', añade tarifa':''));
        details.push(...expenseChanges);
      }
      return{changes,details,collisions,expenseCollisions};
    }
    function validateBackupRecord(k,v){
      if(window.NufriMotoBudget&&k===motoArchive){const safe=window.NufriMotoBudget.extract(v);if(JSON.stringify(safe)!==JSON.stringify(v))throw new Error('El historial de presupuesto importado no es válido.');return {kind:'motoArchive'};}
      if(k===legacyRateKey){if(!rateValid(v))throw new Error('Tarifa anterior no válida.');return null;}
      const period=parsePeriodKey(k);
      if(!period)throw new Error('El respaldo contiene una clave no admitida.');
      const {kind,y,m}=period, invalid=()=>{throw new Error('Datos inválidos en '+months[m]+' '+y+'.');};
      if(kind==='budget'){if(!budget.valid(v,k.slice(budget.KEY.length)))invalid();return period;}
      if(kind==='rate'){if(!rateValid(v))invalid();return period;}
      if(kind==='expenses'){
        if(!Array.isArray(v)||v.length>10000)invalid();
        const ids=new Set();
        for(const e of v){
          if(!plain(e)||Object.keys(e).some(k=>!['id','category','description','amount'].includes(k))||typeof e.id!=='string'||!e.id||e.id.length>200||ids.has(e.id)||typeof e.category!=='string'||e.category.length>120||typeof e.description!=='string'||e.description.length>2000||typeof e.amount!=='number'||!Number.isFinite(e.amount)||e.amount<=0)invalid();
          ids.add(e.id);
        }
        return period;
      }
      if(!plain(v))invalid();
      for(const [d,row] of Object.entries(v)){
        const invalidDay=reason=>{throw new Error(months[m]+' '+y+', día '+d+': '+reason);};
        if(String(+d)!==d||!validDay(y,m,+d)||!Array.isArray(row)||row.length<3||row.length>4||[row[0],row[1]].some(t=>t!==''&&!withinTime(t)))invalidDay('fecha o formato de jornada no válido.');
        const [start,end,pause,note]=row;
        if(pause!==''&&typeof pause!=='number'&&typeof pause!=='string')invalidDay('pausa no válida.');
        if(note!==undefined&&(typeof note!=='string'||note.length>2000))invalidDay('observación no válida.');
        // A blank legacy row or a note without hours is not a worked shift.
        if(start===''&&end===''&&pause==='')continue;
        const shift=rules.evaluateShift(start,end,pause);
        if(shift.status!=='valid')invalidDay(shift.reason);
      }
      return period;
    }
    function planRestore(backup){
      if(!plain(backup)||backup.format!=='nufri-attendance'||backup.version!==1||!plain(backup.records))throw new Error('El archivo no es un respaldo Nufri compatible.');
      const changes={},counts={jornada:0,expenses:0,rates:0,budget:0},periods=new Set();let overwritten=0;
      for(const [k,v] of Object.entries(backup.records)){
        const period=validateBackupRecord(k,v);
        if(period&&period.kind!=='motoArchive')periods.add(months[period.m]+' '+period.y);
        if(period?.kind==='days')counts.jornada+=Object.keys(v).length;
        else if(period?.kind==='expenses')counts.expenses+=v.length;
        else if(period?.kind==='budget')counts.budget+=v.length;
        else if(period?.kind!=='motoArchive')counts.rates++;
        const raw=readRaw(k),next=JSON.stringify(v);
        if(raw!==next){if(raw!==null)overwritten++;changes[k]=next;}
      }
      return{changes,counts,periods,overwritten};
    }
    function downloadBackup(){
      try{
        const records={};for(const k of keySet()){const raw=readRaw(k);if(raw!==null)records[k]=JSON.parse(raw);}
        const payload={format:'nufri-attendance',version:1,exportedAt:new Date().toISOString(),records};
        downloadFile('nufri-respaldo-'+payload.exportedAt.slice(0,10)+'.json', JSON.stringify(payload,null,2), 'application/json');
        showActionToast('Respaldo descargado. Guárdalo en un lugar privado.');
      }catch(error){showActionToast('No se pudo descargar el respaldo: '+error.message);}
    }
    async function handleDataFile(mode){
      const input=$(mode==='excel'?'importFile':'restoreFile'),button=$(mode==='excel'?'importBtn':'restoreBtn'),file=input?.files?.[0];
      if(!file||transferBusy)return;
      const initial=getPeriod(), year=initial.year, stamp=scopeStamp();
      transferBusy=true;button.disabled=true;
      try{
        const extension=mode==='excel'?'.xlsx':'.json';
        if(!file.name.toLowerCase().endsWith(extension)||file.size<=0||file.size>DATA_FILE_LIMIT)throw new Error('Selecciona un archivo '+extension+' válido de hasta 12 MB.');
        let plan,message,monthList;
        if(mode==='excel'){
          const xlsx=await loadXlsx(), workbook=xlsx.read(await file.arrayBuffer(),{cellDates:true});
          assertScope(stamp);
          const current=getPeriod();
          if(current.year!==year||current.month!==initial.month)throw new Error('Cambió el periodo seleccionado. Vuelve a seleccionar el archivo.');
          const entries=parseExcelImport(xlsx,workbook,year);monthList=Object.keys(entries);
          plan=planExcel(entries,year);
          message='Archivo: '+file.name+'\nAño destino: '+year+'\n\n'+plan.details.join('\n')+'\n\n'+(plan.collisions?'Hay '+plan.collisions+' cambios sobre datos existentes. Revisa el periodo antes de continuar.\n':'')+(plan.expenseCollisions?'Los importes indicados de gastos de Excel se cambiarán, incluso si los editaste desde Nufri.\n':'')+'Las jornadas y gastos no incluidos se conservan. ¿Aplicar?';
        }else{
          const payload=JSON.parse(await file.text());assertScope(stamp);plan=planRestore(payload);
          message='Respaldo: '+file.name+'\n'+plan.periods.size+' meses, '+plan.counts.jornada+' jornadas, '+plan.counts.expenses+' gastos, '+plan.counts.rates+' tarifas y '+plan.counts.budget+' pagos presupuestados.\n'+(plan.overwritten?plan.overwritten+' conjuntos existentes se reemplazarán completos (jornadas, gastos, presupuesto o tarifa de un mismo mes).\n':'')+'Los demás conjuntos no cambian. ¿Restaurar en el espacio actual?';
        }
        if(!Object.keys(plan.changes).length){showActionToast('No hay cambios que aplicar.');return;}
        if(!confirm(message))return;
        assertScope(stamp);await store.apply(plan.changes);
        if(mode==='excel'&&!monthList.includes(String(getPeriod().month)))setMonth(Number(monthList[0]));
        render();showActionToast(mode==='excel'?'Importación aplicada al '+year+'.':'Respaldo restaurado.');
      }catch(error){showActionToast((mode==='excel'?'No se pudo importar: ':'No se pudo restaurar: ')+error.message);}
      finally{input.value='';button.disabled=false;transferBusy=false;}
    }
    $('exportBtn').addEventListener('click',exportCSV);
    $('importBtn').addEventListener('click',()=>{$('importFile').value='';$('importFile').click()});
    $('importFile').addEventListener('change',()=>handleDataFile('excel'));
    $('backupBtn')?.addEventListener('click',downloadBackup);
    $('restoreBtn')?.addEventListener('click',()=>{$('restoreFile').value='';$('restoreFile').click()});
    $('restoreFile')?.addEventListener('change',()=>handleDataFile('restore'));
  }
  window.NufriAttendanceFiles=Object.freeze({bind});
})();
