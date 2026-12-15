/* Jornada Nufri: interface, shifts, monthly finance, and file-controls integration. */
(()=> {
      const months=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
      const weekday=['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
      const fmtHours=new Intl.NumberFormat('es-ES',{minimumFractionDigits:2,maximumFractionDigits:2});
      const fmtCOP=new Intl.NumberFormat('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:0});
      const fmtEUR=new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR',minimumFractionDigits:2,maximumFractionDigits:2});
      const $=id=>document.getElementById(id), ys=$('yearSelect'), ms=$('monthSelect'), body=$('daysBody'), expensesBody=$('expensesBody');
      const store=window.NufriStore, rules=window.NufriRules;
      let rate=null,lastRateDate='';
      const firstYear=2026,lastYear=2035;
      const years=Array.from({length:lastYear-firstYear+1},(_,index)=>firstYear+index);
      const validYear=y=>Number.isInteger(y)&&y>=firstYear&&y<=lastYear;
      const scopeStamp=()=>store.scope?.();
      const assertScope=stamp=>{if(scopeStamp()!==stamp)throw new Error('Cambió la sesión. Vuelve a seleccionar el archivo.');};
      const legacySettingsKey='nufri-settings-v1-hourly-rate';
      const period=()=>rules.periodKeys(Number(ys.value),Number(ms.value));
      const hourlyRateKey=()=>period().rate;
      const key=()=>period().days;
      const expensesKey=()=>period().expenses;
      for(const y of years){const o=document.createElement('option');o.value=y;o.textContent=y;if(y===2027)o.selected=true;ys.append(o)}
      months.forEach((m,i)=>{const o=document.createElement('option');o.value=i;o.textContent=m;ms.append(o)});
      const read=()=>{try{const v=JSON.parse(store.getItem(key())||'{}');return v&&!Array.isArray(v)&&typeof v==='object'?v:{}}catch{return {}}};
      const readExpenses=()=>{try{const v=JSON.parse(store.getItem(expensesKey())||'[]');return Array.isArray(v)?v.filter(x=>x&&typeof x==='object'):[]}catch{return []}};
      const readSetting=key=>{try{return JSON.parse(store.getItem(key)||'null')}catch{return null}};
      const readHourlyRate=()=>readSetting(hourlyRateKey())??readSetting(legacySettingsKey)??'';
      function status(text){$('saveStatus').textContent=text}
      function workedHours(start,end,pause=''){const r=rules.evaluateShift(start,end,pause);return r.status==='valid'?r.workedMinutes/60:null}
      const getSummary=()=>rules.monthSummary(read(),readExpenses(),readHourlyRate());
      const setLocal=(key,data)=>store.setItem(key,JSON.stringify(data));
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
        $('prevMonth').disabled=y===firstYear&&m===0;$('nextMonth').disabled=y===lastYear&&m===11;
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
      window.NufriAttendanceFiles.bind({
        store,rules,months,years,validYear,legacyRateKey:legacySettingsKey,fmtHours,fmtEUR,fmtCOP,
        getPeriod:()=>({year:Number(ys.value),month:Number(ms.value)}),
        setMonth:month=>{ms.value=String(month);window.dispatchEvent(new Event('nufri:period'));},
        getReport:()=>{
          const days=read(),expenses=readExpenses(),hourlyRate=readHourlyRate();
          return {days,expenses,hourlyRate,rate,lastRateDate,totals:rules.monthSummary(days,expenses,hourlyRate)};
        },
        render,showActionToast
      });
      const dataMenu=$('dataMenu');
      dataMenu.addEventListener('click',event=>{if(event.target.closest('button'))dataMenu.open=false});
      document.addEventListener('click',event=>{if(!dataMenu.contains(event.target))dataMenu.open=false});
      document.addEventListener('keydown',event=>{if(event.key==='Escape'&&dataMenu.open){dataMenu.open=false;dataMenu.querySelector('summary').focus()}});
      $('refreshRate').addEventListener('click',refresh);
      ys.addEventListener('change',changePeriod);
      ms.addEventListener('change',changePeriod);
      function storedCounts(year,month=null){
        const out={days:0,expenses:0,rates:0,changes:{}};
        for(const m of month===null?Array.from({length:12},(_,i)=>i):[month]){
          for(const [kind,k] of Object.entries(rules.periodKeys(year,m))){
            const raw=store.getItem(k);
            if(raw===null)continue;
            out.changes[k]=null;
            if(kind==='rate'){out.rates++;continue;}
            try{out[kind]+=Object.keys(JSON.parse(raw)||{}).length;}catch{}
          }
        }
        return out;
      }
      let toastTimeout;
      function showActionToast(message,duration=7200){
        clearTimeout(toastTimeout);$('toast').textContent=message;$('toast').style.display='block';
        toastTimeout=setTimeout(()=>$('toast').style.display='none',duration);
      }
      async function deletePeriod(year,month=null){
        if(!validYear(year))return;
        const label=month===null?'todo el año '+year:months[month]+' '+year;
        try{
          const count=storedCounts(year,month),stamp=scopeStamp();
          if(!Object.keys(count.changes).length){showActionToast('No hay datos para eliminar en '+label+'.');return;}
          if(!confirm('¿Eliminar '+label+'?\n'+count.days+' jornadas, '+count.expenses+' gastos y '+count.rates+' tarifas mensuales.\nLos demás periodos no cambian. Descarga un respaldo antes si necesitas recuperar datos.'))return;
          assertScope(stamp);await store.apply(count.changes);render();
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
        if(!validYear(y)){status('El mes actual está fuera del rango de esta edición.');return}
        ys.value=String(y);ms.value=String(now.getMonth());changePeriod();
      });
      const scheme=window.matchMedia('(prefers-color-scheme: dark)');
      const applyTheme=()=>document.querySelector('meta[name="theme-color"]').content=getComputedStyle(document.documentElement).getPropertyValue('--n-brand').trim();
      applyTheme();scheme.addEventListener?.('change',applyTheme);
      function moveMonth(offset){
        let year=Number(ys.value),month=Number(ms.value)+offset;
        if(month<0){month=11;year--}else if(month>11){month=0;year++}
        if(!validYear(year))return;ys.value=String(year);ms.value=String(month);changePeriod();
      }
      $('prevMonth').onclick=()=>moveMonth(-1);$('nextMonth').onclick=()=>moveMonth(1);
      const ui=readUiPreference();ys.value=String(ui.year);ms.value=String(ui.month);setView(ui.view,false);refresh();
    })();
