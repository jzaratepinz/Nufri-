/* Jornada Nufri: interface, shifts, finance, and import/export. */
(()=> {
      const months=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
      const weekday=['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
      const fmtHours=new Intl.NumberFormat('es-ES',{minimumFractionDigits:2,maximumFractionDigits:2});
      const fmtCOP=new Intl.NumberFormat('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:0});
      const fmtEUR=new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR',minimumFractionDigits:2,maximumFractionDigits:2});
      const $=id=>document.getElementById(id), ys=$('yearSelect'), ms=$('monthSelect'), body=$('daysBody'), expensesBody=$('expensesBody');
      const store=window.NufriStore, rules=window.NufriRules;
      let rate=null,lastRateDate='';
      const legacySettingsKey='nufri-settings-v1-hourly-rate';
      const period=()=>rules.periodKeys(Number(ys.value),Number(ms.value));
      const hourlyRateKey=()=>period().rate;
      const key=()=>period().days;
      const expensesKey=()=>period().expenses;
      for(let y=2026;y<=2035;y++){const o=document.createElement('option');o.value=y;o.textContent=y;if(y===2027)o.selected=true;ys.append(o)}
      months.forEach((m,i)=>{const o=document.createElement('option');o.value=i;o.textContent=m;ms.append(o)});
      const read=()=>{try{const v=JSON.parse(store.getItem(key())||'{}');return v&&!Array.isArray(v)&&typeof v==='object'?v:{}}catch{return {}}};
      const readExpenses=()=>{try{const v=JSON.parse(store.getItem(expensesKey())||'[]');return Array.isArray(v)?v.filter(x=>x&&typeof x==='object'):[]}catch{return []}};
      const readSetting=key=>{try{return JSON.parse(store.getItem(key)||'null')}catch{return null}};
      const readHourlyRate=()=>readSetting(hourlyRateKey())??readSetting(legacySettingsKey)??'';
      function status(text){$('saveStatus').textContent=text}
      function workedHours(start,end,pause=''){const r=rules.evaluateShift(start,end,pause);return r.status==='valid'?r.workedMinutes/60:null}
      const getSummary=()=>rules.monthSummary(read(),readExpenses(),readHourlyRate());
      const setLocal=(key,data)=>store.setItem(key,JSON.stringify(data));
      const localDate=(y,m,d)=>String(y)+'-'+String(m+1).padStart(2,'0')+'-'+String(d).padStart(2,'0');
      const calendarText=(start,end,observation,dow)=>start||end?'Revisar jornada':observation?'Con observación':dow===0?'Domingo':'Sin registro';
      // Dibuja el calendario mensual y sus días seleccionables.
      function renderCalendar(saved,y,m,count){const view=$('calendarView');view.replaceChildren();['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'].forEach(label=>{const head=document.createElement('div');head.className='calendar-weekday';head.textContent=label;view.append(head)});const firstOffset=(new Date(y,m,1).getDay()+6)%7;for(let i=0;i<firstOffset;i++){const blank=document.createElement('div');blank.className='calendar-day outside';blank.setAttribute('aria-hidden','true');view.append(blank)}const now=new Date(), thisMonth=now.getFullYear()===y&&now.getMonth()===m;let weekHours=0;for(let d=1;d<=count;d++){const dt=new Date(y,m,d),dow=dt.getDay(),row=saved[String(d)]||['','',''],button=document.createElement('button');button.type='button';button.className='calendar-day'+(dow===0?' sunday':'');button.dataset.day=String(d);const today=thisMonth&&d===now.getDate();if(today)button.setAttribute('aria-current','date');const number=document.createElement('span');number.className='calendar-day-number';number.textContent=String(d);const detail=document.createElement('span');detail.className='calendar-day-detail';const [start,end,lunch,observation]=row;button.dataset.state=observation?'nota':'vacío';const hours=workedHours(start,end,lunch??'');if(hours!==null){button.classList.add('has-hours');button.dataset.state='jornada';weekHours+=hours;detail.textContent=hours.toLocaleString('es-ES',{minimumFractionDigits:2,maximumFractionDigits:2})+' h';button.title=start+'–'+end}else detail.textContent=calendarText(start,end,observation,dow);if(today&&hours===null&&!start&&!end&&!observation)detail.textContent='Hoy';if(observation){button.classList.add('has-note');button.title+=(button.title?' · ':'')+observation}button.setAttribute('aria-label',weekday[dow]+' '+d+' '+months[m]+' '+y+(today&&detail.textContent!=='Hoy'?' · Hoy':'')+(detail.textContent?' · '+detail.textContent:''));button.append(number,detail);view.append(button);if(dow===0||d===count){const weekly=document.createElement('div');weekly.className='calendar-week-total';weekly.setAttribute('aria-label','Semana · solo este mes');const label=document.createElement('span');label.textContent='Semana · solo este mes';const value=document.createElement('strong');value.textContent=weekHours.toLocaleString('es-ES',{minimumFractionDigits:2,maximumFractionDigits:2})+' h';weekly.append(label,value);view.append(weekly);weekHours=0}}}
      const listFilter=$('listFilter'),listSearch=$('listSearch');
      const searchText=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('es').trim();
      function renderList(saved=read(),y=Number(ys.value),m=Number(ms.value),count=new Date(y,m+1,0).getDate()){
        body.replaceChildren();
        if($('listView').hidden)return;
        const filter=listFilter.value,search=searchText(listSearch.value);let shown=0;
        for(let d=1;d<=count;d++){
          const day=new Date(y,m,d),raw=saved[String(d)],row=Array.isArray(raw)?raw:[];
          const [a,b,p,note]=row;
          const hasRecord=[a,b,note].some(v=>String(v??'').trim()!=='')||(p!==null&&p!==undefined&&p!=='');
          if((filter==='recorded'&&!hasRecord)||(filter==='blank'&&hasRecord)||(search&&!searchText(note).includes(search)))continue;
          shown++;const tr=document.createElement('tr');
          tr.dataset.day=String(d);
          const date=document.createElement('td');date.className='date';
          date.textContent=day.toLocaleDateString('es-ES',{weekday:'short',day:'numeric',month:'short'});
          if(note){const small=document.createElement('small');small.textContent=note;date.append(small)}
          tr.append(date);
          const h=workedHours(a,b,p), pause=p!==undefined&&p!==''&&Number.isFinite(Number(p))?Math.round(Number(p)*60)+' min':'—';
          for(const [label,value] of [['Entrada',a||'—'],['Salida',b||'—'],['Pausa',pause],['Total',h===null?'—':fmtHours.format(h)+' h']]){
            const td=document.createElement('td');td.dataset.label=label;td.textContent=value;tr.append(td);
          }
          const action=document.createElement('td'),button=document.createElement('button');
          button.type='button';button.textContent=hasRecord?'Editar':'Registrar';button.dataset.day=String(d);
          button.setAttribute('aria-label',button.textContent+' jornada del '+d+' de '+months[m]);
          action.className='day-list-action';action.append(button);tr.append(action);body.append(tr);
        }
        $('listResult').textContent=shown===0?'No hay días que coincidan con los filtros.':shown+' de '+count+' días';
      }
      listFilter.addEventListener('change',()=>renderList());
      listSearch.addEventListener('input',()=>renderList());
      // Calendario y Lista comparten fechas y reglas; el filtro solo afecta la vista.
      function render(){
        const y=Number(ys.value),m=Number(ms.value),saved=read(),count=new Date(y,m+1,0).getDate();
        $('monthTitle').textContent=months[m]+' de '+y;
        $('yearLabel').textContent=String(y);
        $('prevMonth').disabled=y===2026&&m===0;$('nextMonth').disabled=y===2035&&m===11;
        renderCalendar(saved,y,m,count);renderList(saved,y,m,count);
        if(document.activeElement!==$('hourlyRate'))$('hourlyRate').value=readHourlyRate()??'';
        renderExpenses();summary();
      }
      let activeDay=null, dayContext=null, expenseUndo=null, editingExpense=null;
      const dayDialog=$('dayDialog'), dayForm=$('dayForm');
      const dayShift=()=>{const raw=$('dayLunch').value;return rules.evaluateShift($('dayEntry').value,$('dayExit').value,raw===''?'':String(Number(raw)/60),$('dayOvernight').checked);};
      function previewDayHours(){
        const shift=dayShift(), out=$('dayHoursPreview');
        out.textContent=shift.status==='valid'?fmtHours.format(shift.workedMinutes/60)+' h netas':shift.status==='incomplete'?'Completa entrada y salida.':shift.reason;
        out.closest('.day-live').dataset.state=shift.status;
      }
      for(const id of ['dayEntry','dayExit','dayLunch','dayOvernight'])$(id).addEventListener('input',previewDayHours);
      function fillDay(day) {
        activeDay=Number(day);
        const row=read()[String(activeDay)]||[],a=row[0]||'',b=row[1]||'';
        $('dayDialogDate').textContent=new Date(Number(ys.value),Number(ms.value),activeDay).toLocaleDateString('es-ES',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
        $('dayEntry').value=a;$('dayExit').value=b;
        $('dayLunch').value=row[2]!==undefined&&row[2]!==''&&Number.isFinite(Number(row[2]))?String(Math.round(Number(row[2])*60)):'';
        $('dayObservation').value=row[3]||'';
        $('dayOvernight').checked=Boolean(a&&b&&b<a);
        $('dayFormMessage').textContent='';
        $('dayRemove').hidden=!row.length;
        dayContext.snapshot=JSON.stringify(row);
        previewDayHours();
      }
      function openDayForm(day,quick=false){
        if(dayDialog.open)return;
        dayContext={scope:store.scope(),key:key(),quick};
        const picker=$('dayPicker');
        const count=new Date(Number(ys.value),Number(ms.value)+1,0).getDate();
        const now=new Date();
        if(!day)day=Number(ys.value)===now.getFullYear()&&Number(ms.value)===now.getMonth()?now.getDate():1;
        picker.replaceChildren(...Array.from({length:count},(_,i)=>new Option(String(i+1),String(i+1))));
        picker.value=String(day);$('dayPickerLabel').hidden=!quick;
        fillDay(day);
        dayDialog.showModal();(quick?picker:$('dayEntry')).focus({preventScroll:true});
      }
      function closeDay(){
        if(dayDialog.open)dayDialog.close();
      }
      function validContext(){
        if(!dayContext||store.scope()!==dayContext.scope||key()!==dayContext.key){closeDay();return false}
        if(JSON.stringify(read()[String(activeDay)]||[])!==dayContext.snapshot){
          $('dayFormMessage').textContent='La jornada cambió en otro dispositivo. Cierra el formulario y vuelve a abrirla para revisar la última versión.';
          return false;
        }
        return true;
      }
      function finishDay(message){closeDay();render();status(message)}
      $('dayPicker').addEventListener('change',({target})=>fillDay(target.value));
      $('quickRegister')?.addEventListener('click',()=>openDayForm(null,true));
      for(const host of [body,$('calendarView')])host.addEventListener('click',event=>{const b=event.target.closest('button[data-day]');if(b)openDayForm(b.dataset.day)});
      const UI_PREF_KEY='nufri-ui-month-view-v1';
      function readUiPreference(){
        try{
          const p=JSON.parse(localStorage.getItem(UI_PREF_KEY)||'null');
          if(p&&validYear(p.year)&&Number.isInteger(p.month)&&p.month>=0&&p.month<12&&['calendar','list'].includes(p.view))return p;
        }catch{}
        const now=new Date(),year=now.getFullYear();
        return validYear(year)?{year,month:now.getMonth(),view:'calendar'}:{year:2027,month:0,view:'calendar'};
      }
      function rememberUi(){
        try{localStorage.setItem(UI_PREF_KEY,JSON.stringify({year:Number(ys.value),month:Number(ms.value),view:$('listView').hidden?'calendar':'list'}));}catch{}
      }
      function setView(view,persist=true){
        for(const [name,host] of [['calendar','calendarView'],['list','listView']]){
          const active=view===name,btn=$(host+'Btn');$(host).hidden=!active;btn.classList.toggle('primary',active);btn.setAttribute('aria-pressed',String(active));
        }
        if(persist)rememberUi();
        render();
      }
      $('calendarViewBtn').onclick=()=>setView('calendar');$('listViewBtn').onclick=()=>setView('list');
      $('closeDayDialog').onclick=$('cancelDayDialog').onclick=closeDay;
      dayDialog.addEventListener('click',e=>{if(e.target===dayDialog)closeDay()});
      dayDialog.addEventListener('close',()=>{
        const context=dayContext, selector=$('listView').hidden?'#calendarView':'#daysBody';
        dayContext=null;
        if(context?.scope===store.scope()&&context.key===key()){
          const returnTo=context.quick?$('quickRegister'):document.querySelector(selector+' button[data-day="'+activeDay+'"]');
          (returnTo||(selector==='#daysBody'?listFilter:$('calendarViewBtn')))?.focus({preventScroll:true});
        }
      });
      $('dayRemove').onclick=()=>{
        if(!validContext()||!confirm('¿Eliminar el registro del día '+activeDay+'?'))return;
        const days=read();delete days[String(activeDay)];
        try{setLocal(key(),days);finishDay('Registro eliminado.')}catch{$('dayFormMessage').textContent='No se pudo guardar el cambio.'}
      };
      dayForm.addEventListener('submit',e=>{
        e.preventDefault();if(!validContext())return;
        const a=$('dayEntry').value,b=$('dayExit').value,mins=$('dayLunch').value,note=$('dayObservation').value.trim();
        const pause=mins===''?'':String(Number(mins)/60);
        const shift=dayShift();
        if((a||b||mins!=='')&&shift.status!=='valid'){$('dayFormMessage').textContent=shift.reason;return;}
        if(!a&&!b&&!note){$('dayFormMessage').textContent='Escribe una jornada u observación. Para quitar un registro usa Eliminar día.';return;}
        const days=read();days[String(activeDay)]=[a,b,pause,note];
        try{setLocal(key(),days);}catch{$('dayFormMessage').textContent='No se pudo guardar. Revisa el espacio del navegador.';return;}
        if(shift.status==='valid')window.dispatchEvent(new CustomEvent('nufri:shift-saved',{detail:{start:a,end:b,minutes:mins===''?'':Number(mins),overnight:$('dayOvernight').checked}}));
        finishDay('Jornada guardada en este navegador.');
      });
      function summary(){const {minutes,days,gross,expenseTotal,available}=getSummary(),total=minutes/60;
        $('hoursValue').textContent=`${fmtHours.format(total)} h`;$('daysValue').textContent=`${days} ${days===1?'jornada':'jornadas'}`;
        $('eurWageValue').textContent=gross===null?'Configura la tarifa':fmtEUR.format(gross);
        $('copWageValue').textContent=gross===null||rate===null?'— COP':fmtCOP.format(gross*rate);
        $('expensesValue').textContent=fmtEUR.format(expenseTotal);$('expensesCopValue').textContent=rate===null?'— COP':fmtCOP.format(expenseTotal*rate);
        $('netEurValue').textContent=gross===null?'— €':fmtEUR.format(available);$('netCopValue').textContent=gross===null||rate===null?'— COP después de gastos':fmtCOP.format(available*rate)+' después de gastos';
      }
      function resetExpense(){
        editingExpense=null;$('expenseForm').reset();$('expenseSubmit').textContent='Añadir gasto';$('expenseCancelEdit').hidden=true;
      }
      function expenseButtons(item, host){
        for(const action of ['Editar','Eliminar']){
          const button=document.createElement('button');
          button.type='button';button.textContent=action;button.className=action==='Eliminar'?'expense-delete':'expense-edit';
          button.setAttribute('aria-label',action+' gasto '+(item.description||item.category||''));
          button.addEventListener('click',()=>{
            const period=expensesKey(),scope=store.scope();
            if(action==='Editar'){
              editingExpense={id:item.id,period,scope};
              $('expenseCategory').value=item.category;
              if(!$('expenseCategory').value)$('expenseCategory').selectedIndex=0;
              $('expenseDescription').value=item.description||'';$('expenseAmount').value=Number(item.amount);
              $('expenseSubmit').textContent='Guardar gasto';$('expenseCancelEdit').hidden=false;$('expenseDescription').focus();return;
            }
            try{
              setLocal(period,readExpenses().filter(x=>x.id!==item.id));
              if(editingExpense?.id===item.id)resetExpense();
              expenseUndo={item,period,scope};$('undoExpense').hidden=false;
              renderExpenses();summary();status('Gasto eliminado. Puedes deshacer.');
            }catch{status('No se pudo eliminar el gasto.')}
          });host.append(button);
        }
      }
      function renderExpenses(){
        expensesBody.replaceChildren();
        const list=readExpenses();
        for(const item of list){
          const tr=document.createElement('tr');
          for(const value of [item.category||'Otros',item.description||'—',fmtEUR.format(Number(item.amount)||0)]){
            const td=document.createElement('td');td.dataset.label=['Categoría','Descripción','Importe'][tr.children.length];td.textContent=value;tr.append(td);
          }
          const action=document.createElement('td');action.dataset.label='Acciones';action.className='expense-actions';
          expenseButtons(item,action);tr.append(action);expensesBody.append(tr);
        }
        $('expenseSummary').textContent='Total: '+fmtEUR.format(getSummary().expenseTotal);
        $('undoExpense').hidden=!(expenseUndo?.period===expensesKey()&&expenseUndo.scope===store.scope());
      }
      $('undoExpense').onclick=()=>{
        const undo=expenseUndo;if(!undo||undo.scope!==store.scope()||undo.period!==expensesKey())return;
        const list=readExpenses();if(!list.some(x=>x.id===undo.item.id)){
          try{setLocal(undo.period,[...list,undo.item])}catch{status('No se pudo restaurar el gasto.');return}
        }
        expenseUndo=null;renderExpenses();summary();status('Gasto restaurado.');
      };
      $('expenseCancelEdit').onclick=resetExpense;
      // A failed refresh never presents an old exchange rate as a current quote.
      async function refresh(){
        const btn=$('refreshRate');btn.disabled=true;$('rateError').textContent='';
        try {
          const resp=await fetch('https://api.frankfurter.dev/v2/rate/eur/cop',{cache:'no-store'});if(!resp.ok)throw new Error();
          const data=await resp.json();if(!Number.isFinite(data.rate)||data.rate<=0)throw new Error();
          rate=data.rate;lastRateDate=/^\d{4}-\d{2}-\d{2}$/.test(data.date)?data.date:'';
          $('rateValue').textContent='1 EUR = '+fmtCOP.format(rate);$('rateDate').textContent=lastRateDate?'Fecha de referencia: '+lastRateDate:'Fecha de referencia no informada';
        }catch{
          $('rateValue').textContent=rate===null?'No disponible':'Última tasa disponible: '+fmtCOP.format(rate);
          $('rateError').textContent=rate===null?'No se pudo consultar el cambio. Puedes volver a intentar.':'No se pudo actualizar. Los importes en COP usan la última tasa disponible.';
        }finally{btn.disabled=false;summary()}
      }
      // Exporta las jornadas y observaciones del mes seleccionado a CSV.
      const csvSafe=v=>/^[\s]*[=+@-]|^[\t\r\n]/.test(String(v))?"'"+v:v;
      function exportCSV(){const y=Number(ys.value),m=Number(ms.value),rows=[['Fecha','Entrada','Salida','Pausa (h)','Total (h)','Observaciones']],savedDays=read(),daysInMonth=new Date(y,m+1,0).getDate();for(let d=1;d<=daysInMonth;d++){const row=savedDays[String(d)]||['','','',''],hours=workedHours(row[0],row[1],row[2]??''),total=hours!==null?fmtHours.format(hours):row[0]&&row[1]?'Revisar jornada':'';rows.push([localDate(y,m,d),row[0]||'',row[1]||'',row[2]||'',total,csvSafe(row[3]||'')])}
        rows.push(['','','','',''],['Gastos del mes','','','','']);readExpenses().forEach(x=>rows.push([csvSafe(x.category||'Otros'),csvSafe(x.description||''),fmtEUR.format(Number(x.amount)||0),'','']));
        const totals=getSummary();rows.push(['','','','',''],['Tarifa por hora (EUR)',readHourlyRate()??''],['Horas del mes',fmtHours.format(totals.minutes/60)],['Valor estimado (EUR)',totals.gross===null?'':fmtEUR.format(totals.gross)],['Disponible estimado (EUR)',totals.available===null?'':fmtEUR.format(totals.available)],['Valor estimado (COP)',totals.gross===null||rate===null?'':fmtCOP.format(totals.gross*rate)],['Tasa EUR/COP de referencia',rate??''],['Fecha de referencia',lastRateDate]);
        const csv='\ufeff'+rows.map(r=>r.map(v=>`"${String(v).replaceAll('"','""')}"`).join(';')).join('\r\n');const blob=new Blob([csv],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`nufri-${y}-${String(m+1).padStart(2,'0')}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);$('toast').textContent=`Descargando ${months[m]} ${y} en CSV.`;$('toast').style.display='block';setTimeout(()=>$('toast').style.display='none',2600)}
      $('expenseForm').addEventListener('submit',event=>{
        event.preventDefault();const amount=Number($('expenseAmount').value);
        if(!Number.isFinite(amount)||amount<=0)return;
        let list=readExpenses();
        const existing=editingExpense;
        if(existing&&(existing.period!==expensesKey()||existing.scope!==store.scope()||!list.some(x=>x.id===existing.id))){resetExpense();status('El gasto ya no está disponible.');return}
        const entry={id:existing?.id||(crypto.randomUUID?crypto.randomUUID():String(Date.now())),category:$('expenseCategory').value,description:$('expenseDescription').value.trim(),amount};
        list=existing?list.map(item=>item.id===entry.id?entry:item):[...list,entry];
        try{setLocal(expensesKey(),list);resetExpense();renderExpenses();summary();status(existing?'Gasto actualizado.':'Gasto guardado.')}
        catch{status('No se pudo guardar el gasto.')}
      });
      $('hourlyRate').addEventListener('change',()=>{
        const value=$('hourlyRate').value;
        if(value!==''&&(!Number.isFinite(Number(value))||Number(value)<0))return;
        try{setLocal(hourlyRateKey(),value===''?'':Number(value));summary();status('Tarifa guardada.')}
        catch{status('No se pudo guardar la tarifa.')}
      });
      // Excel analysis and JSON restore prepare a complete plan before publishing one batch.
      let xlsxLoadPromise=null, transferBusy=false;
      const DATA_FILE_LIMIT=12*1024*1024;
      const LEGACY_RATE='nufri-settings-v1-hourly-rate';
      const PERIOD_KEY=/^nufri-(jornada|expenses|settings-v1-hourly-rate)(?:-v1)?-(\d{4})-(\d{1,2})$/;
      const kindPrefix={jornada:'nufri-jornada-v1',expenses:'nufri-expenses-v1','settings-v1-hourly-rate':LEGACY_RATE};
      const periodKey=(kind,year,month)=>kindPrefix[kind]+'-'+year+'-'+month;
      const validYear=y=>Number.isInteger(y)&&y>=2026&&y<=2035;
      const validDay=(y,m,d)=>Number.isInteger(y)&&y>=1900&&y<=9999&&Number.isInteger(m)&&m>=0&&m<=11&&Number.isInteger(d)&&d>=1&&d<=new Date(y,m+1,0).getDate();
      const keySet=()=>[LEGACY_RATE,...Array.from({length:10},(_,y)=>2026+y).flatMap(y=>Array.from({length:12},(_,m)=>m).flatMap(m=>Object.keys(kindPrefix).map(k=>periodKey(k,y,m))))];
      const readRaw=k=>window.NufriStore.getItem(k);
      const readJSON=(k,fallback)=>{const raw=readRaw(k);return raw===null?fallback:JSON.parse(raw)};
      const scopeStamp=()=>window.NufriStore.scope?.();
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
            const shift=window.NufriRules.evaluateShift(entry,exit,pause==null?'':String(pause));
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
          const dk=periodKey('jornada',year,m),ek=periodKey('expenses',year,m),wk=periodKey('settings-v1-hourly-rate',year,m);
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
        if(k===LEGACY_RATE){if(!rateValid(v))throw new Error('Tarifa anterior no válida.');return;}
        const p=k.match(PERIOD_KEY);if(!p||!validYear(+p[2])||+p[3]>11||periodKey(p[1],+p[2],+p[3])!==k)throw new Error('El respaldo contiene una clave no admitida.');
        const [kind,y,m]=[p[1],+p[2],+p[3]], invalid=()=>{throw new Error('Datos inválidos en '+months[m]+' '+y+'.');};
        if(kind==='settings-v1-hourly-rate'){if(!rateValid(v))invalid();return;}
        if(kind==='expenses'){
          if(!Array.isArray(v)||v.length>10000)invalid();
          const ids=new Set();
          for(const e of v){
            if(!plain(e)||Object.keys(e).some(k=>!['id','category','description','amount'].includes(k))||typeof e.id!=='string'||!e.id||e.id.length>200||ids.has(e.id)||typeof e.category!=='string'||e.category.length>120||typeof e.description!=='string'||e.description.length>2000||typeof e.amount!=='number'||!Number.isFinite(e.amount)||e.amount<=0)invalid();
            ids.add(e.id);
          }
          return;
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
          const shift=window.NufriRules.evaluateShift(start,end,pause);
          if(shift.status!=='valid')invalidDay(shift.reason);

        }
      }
      function planRestore(backup){
        if(!plain(backup)||backup.format!=='nufri-attendance'||backup.version!==1||!plain(backup.records))throw new Error('El archivo no es un respaldo Nufri compatible.');
        const changes={},counts={jornada:0,expenses:0,rates:0},periods=new Set();let overwritten=0;
        for(const [k,v] of Object.entries(backup.records)){
          validateBackupRecord(k,v);
          const p=k.match(PERIOD_KEY);
          if(p){periods.add(months[+p[3]]+' '+p[2]);if(p[1]==='jornada')counts.jornada+=Object.keys(v).length;else if(p[1]==='expenses')counts.expenses+=v.length;else counts.rates++;}
          else counts.rates++;
          const raw=readRaw(k),next=JSON.stringify(v);
          if(raw!==next){if(raw!==null)overwritten++;changes[k]=next;}
        }
        return{changes,counts,periods,overwritten};
      }
      function downloadBackup(){
        try{
          const records={};for(const k of keySet()){const raw=readRaw(k);if(raw!==null)records[k]=JSON.parse(raw);}
          const payload={format:'nufri-attendance',version:1,exportedAt:new Date().toISOString(),records};
          const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
          const a=document.createElement('a');a.href=url;a.download='nufri-respaldo-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
          showActionToast('Respaldo descargado. Guárdalo en un lugar privado.');
        }catch(error){showActionToast('No se pudo descargar el respaldo: '+error.message);}
      }
      async function handleDataFile(mode){
        const input=$(mode==='excel'?'importFile':'restoreFile'),button=$(mode==='excel'?'importBtn':'restoreBtn'),file=input?.files?.[0];
        if(!file||transferBusy)return;
        const year=Number(ys.value),periodText=String(ms.value),stamp=scopeStamp();
        transferBusy=true;button.disabled=true;
        try{
          const extension=mode==='excel'?'.xlsx':'.json';
          if(!file.name.toLowerCase().endsWith(extension)||file.size<=0||file.size>DATA_FILE_LIMIT)throw new Error('Selecciona un archivo '+extension+' válido de hasta 12 MB.');
          let plan,message,monthList;
          if(mode==='excel'){
            const xlsx=await loadXlsx(), workbook=xlsx.read(await file.arrayBuffer(),{cellDates:true});
            assertScope(stamp);
            if(Number(ys.value)!==year||String(ms.value)!==periodText)throw new Error('Cambió el periodo seleccionado. Vuelve a seleccionar el archivo.');
            const entries=parseExcelImport(xlsx,workbook,year);monthList=Object.keys(entries);
            plan=planExcel(entries,year);
            message='Archivo: '+file.name+'\nAño destino: '+year+'\n\n'+plan.details.join('\n')+'\n\n'+(plan.collisions?'Hay '+plan.collisions+' cambios sobre datos existentes. Revisa el periodo antes de continuar.\n':'')+(plan.expenseCollisions?'Los importes indicados de gastos de Excel se cambiarán, incluso si los editaste desde Nufri.\n':'')+'Las jornadas y gastos no incluidos se conservan. ¿Aplicar?';
          }else{
            const payload=JSON.parse(await file.text());assertScope(stamp);plan=planRestore(payload);
            message='Respaldo: '+file.name+'\n'+plan.periods.size+' meses, '+plan.counts.jornada+' jornadas, '+plan.counts.expenses+' gastos y '+plan.counts.rates+' tarifas.\n'+(plan.overwritten?plan.overwritten+' conjuntos existentes se reemplazarán completos (jornadas, gastos o tarifa de un mismo mes).\n':'')+'Los demás conjuntos no cambian. ¿Restaurar en el espacio actual?';
          }
          if(!Object.keys(plan.changes).length){showActionToast('No hay cambios que aplicar.');return;}
          if(!confirm(message))return;
          assertScope(stamp);await window.NufriStore.apply(plan.changes);
          if(mode==='excel'&&!monthList.includes(String(ms.value)))ms.value=monthList[0];
          render();showActionToast(mode==='excel'?'Importación aplicada al '+year+'.':'Respaldo restaurado.');
        }catch(error){showActionToast((mode==='excel'?'No se pudo importar: ':'No se pudo restaurar: ')+error.message);}
        finally{input.value='';button.disabled=false;transferBusy=false;}
      }
      $('importBtn').addEventListener('click',()=>{$('importFile').value='';$('importFile').click()});
      $('importFile').addEventListener('change',()=>handleDataFile('excel'));
      $('backupBtn')?.addEventListener('click',downloadBackup);
      $('restoreBtn')?.addEventListener('click',()=>{$('restoreFile').value='';$('restoreFile').click()});
      $('restoreFile')?.addEventListener('change',()=>handleDataFile('restore'));
            $('exportBtn').addEventListener('click',exportCSV);const dataMenu=$('dataMenu');dataMenu.addEventListener('click',event=>{if(event.target.closest('button'))dataMenu.open=false});document.addEventListener('click',event=>{if(!dataMenu.contains(event.target))dataMenu.open=false});document.addEventListener('keydown',event=>{if(event.key==='Escape'&&dataMenu.open){dataMenu.open=false;dataMenu.querySelector('summary').focus()}});$('refreshRate').addEventListener('click',refresh);ys.addEventListener('change',changePeriod);ms.addEventListener('change',changePeriod);
      function storedCounts(year,month=null){
        const out={days:0,expenses:0,rates:0,changes:{}};
        for(const m of month===null?Array.from({length:12},(_,i)=>i):[month]){
          for(const [kind,countKey] of [['jornada','days'],['expenses','expenses'],['settings-v1-hourly-rate','rates']]){
            const k=periodKey(kind,year,m),raw=readRaw(k);
            if(raw===null)continue;
            out.changes[k]=null;
            if(kind==='settings-v1-hourly-rate'){out.rates++;continue;}
            try{out[countKey]+=Object.keys(JSON.parse(raw)||{}).length;}catch{}
          }
        }
        return out;
      }
      let toastTimeout;
      function showActionToast(message){
        clearTimeout(toastTimeout);$('toast').textContent=message;$('toast').style.display='block';
        toastTimeout=setTimeout(()=>$('toast').style.display='none',7200);
      }
      async function deletePeriod(year,month=null){
        if(!validYear(year))return;
        const label=month===null?'todo el año '+year:months[month]+' '+year;
        try{
          const count=storedCounts(year,month),stamp=scopeStamp();
          if(!Object.keys(count.changes).length){showActionToast('No hay datos para eliminar en '+label+'.');return;}
          if(!confirm('¿Eliminar '+label+'?\n'+count.days+' jornadas, '+count.expenses+' gastos y '+count.rates+' tarifas mensuales.\nLos demás periodos no cambian. Descarga un respaldo antes si necesitas recuperar datos.'))return;
          assertScope(stamp);await window.NufriStore.apply(count.changes);render();
          showActionToast('Datos eliminados en '+label+'.');
        }catch(error){showActionToast('No se pudo eliminar: '+error.message);}
      }
      $('clearBtn').addEventListener('click',()=>deletePeriod(Number(ys.value),Number(ms.value)));
      $('clearYearBtn').addEventListener('click',()=>deletePeriod(Number(ys.value)));
      function changePeriod(){closeDay();resetExpense();rememberUi();render()}
      window.addEventListener('nufri:scope',()=>{closeDay();resetExpense();listFilter.value='all';listSearch.value='';expenseUndo=null;$('hourlyRate').value=readHourlyRate()??'';$('saveStatus').textContent='';render()});
      window.addEventListener('nufri:data',()=>{if(editingExpense&&!readExpenses().some(x=>x.id===editingExpense.id))resetExpense();render()});
      $('currentPeriodBtn')?.addEventListener('click',()=>{
        const now=new Date(), y=now.getFullYear();
        if(y<2026||y>2035){status('El mes actual está fuera del rango de esta edición.');return}
        ys.value=String(y);ms.value=String(now.getMonth());changePeriod();
      });
      const scheme=window.matchMedia('(prefers-color-scheme: dark)');
      const applyTheme=()=>document.querySelector('meta[name="theme-color"]').content=getComputedStyle(document.documentElement).getPropertyValue('--n-brand').trim();
      applyTheme();scheme.addEventListener?.('change',applyTheme);
      function moveMonth(offset){
        let year=Number(ys.value),month=Number(ms.value)+offset;
        if(month<0){month=11;year--}else if(month>11){month=0;year++}
        if(year<2026||year>2035)return;ys.value=String(year);ms.value=String(month);changePeriod();
      }
      $('prevMonth').onclick=()=>moveMonth(-1);$('nextMonth').onclick=()=>moveMonth(1);
      const ui=readUiPreference();ys.value=String(ui.year);ms.value=String(ui.month);setView(ui.view,false);refresh();
    })();
