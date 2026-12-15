/* Browser regression: all external services are mocked or blocked. */
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), http=require('node:http');
const {chromium,webkit,devices}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'..'), base='/Nufri-/';
const server=http.createServer((req,res)=>{
 const p=new URL(req.url,'http://localhost').pathname;
 if(!p.startsWith(base))return res.writeHead(404).end();
 const name=p.slice(base.length)||'index.html';
 if(!/^[\w.-]+$/.test(name))return res.writeHead(404).end();
 const type={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};
 try{res.writeHead(200,{'content-type':type[path.extname(name)]||'application/json'});res.end(fs.readFileSync(path.join(root,name)));}
 catch {res.writeHead(404).end();}
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port, app=origin+base, wk=process.env.NUFRI_WEBKIT==='1';
 const browser=wk?await webkit.launch():await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 try {
 for(const [width,height,scheme] of [[320,650,'light'],[390,844,'dark'],[1280,900,'light']]){
  const page=await browser.newPage({serviceWorkers:'block',...(wk&&width<700?devices['iPhone 13']:{}),viewport:{width,height},colorScheme:scheme,acceptDownloads:true});
  let fxFail=false;
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.route('**/*',r=>{
   const url=r.request().url();
   if(url.startsWith(origin+'/'))return r.continue();
   if(url.includes('frankfurter.dev'))return r.fulfill({status:fxFail?503:200,contentType:'application/json',body:JSON.stringify({rate:4500,date:'2026-12-04'})});
   if(url.includes('supabase-js'))return r.abort();
   return r.abort();
  });
  await page.clock.setFixedTime(new Date(2027,0,7,12));
  await page.goto(app);
  assert.equal(await page.locator('html').getAttribute('data-palette'),'acero');
  await page.locator('#calendarView button').first().waitFor();
  await page.waitForFunction(()=>document.querySelector('#rateValue').textContent.includes('4.500'));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(width<700)assert((await page.locator('#calendarView').boundingBox()).y<700);
  assert(await page.locator('#yearSelect').isVisible());
  const menuBounds=await page.locator('#dataMenu summary').boundingBox(),profileBounds=await page.locator('#profileTrigger').boundingBox();
  assert(menuBounds.x+menuBounds.width<=profileBounds.x+1);
  assert.match(await page.locator('#monthSelect').evaluate(e=>getComputedStyle(e).backgroundImage),/linear-gradient/);
  await page.locator('#quickRegister').click();
  await page.locator('#dayPicker').selectOption('4');
  await page.locator('#dayEntry').fill('22:00');
  await page.locator('#dayExit').fill('22:00');
  await page.getByRole('button',{name:'Guardar jornada'}).click();
  assert.match(await page.locator('#dayFormMessage').innerText(),/iguales/);
  await page.locator('#dayExit').fill('06:00');
  await page.getByRole('button',{name:'Guardar jornada'}).click();
  assert.match(await page.locator('#dayFormMessage').innerText(),/día siguiente/);
  await page.locator('#dayOvernight').check();
  await page.locator('#dayLunch').fill('20');
  assert.match(await page.locator('#dayHoursPreview').innerText(),/7,67 h netas/);
  await page.locator('#dayObservation').fill('Turno nocturno');
  await page.getByRole('button',{name:'Guardar jornada'}).click();
  await page.locator('#dayDialog').waitFor({state:'hidden'});
  assert.match(await page.locator('#hoursValue').innerText(),/7,67 h/);
  await page.locator('#listViewBtn').click();
  await page.locator('#daysBody button[data-day="4"]').click();
  assert.equal(await page.locator('#dayObservation').inputValue(),'Turno nocturno');
  assert.equal(await page.locator('#dayLunch').inputValue(),'20');
  await page.locator('#cancelDayDialog').click();
  await page.locator('#listFilter').selectOption('recorded');
  assert.equal(await page.locator('#daysBody tr').count(),1);
  await page.locator('#listSearch').fill('TÚRNO');
  assert.equal(await page.locator('#daysBody tr').count(),1);
  await page.locator('#listSearch').fill('sin coincidencias');
  assert.equal(await page.locator('#daysBody tr').count(),0);
  assert.match(await page.locator('#listResult').innerText(),/No hay días/);
  await page.locator('#listSearch').clear();
  await page.locator('#listFilter').selectOption('blank');
  assert.equal(await page.locator('#daysBody tr').count(),30);
  assert.match(await page.locator('#hoursValue').innerText(),/7,67 h/);
  await page.locator('#listFilter').selectOption('all');
  await page.locator('#daysBody button[data-day="5"]').click();
  const last=page.locator('[data-shift-template="last"]');
  assert(await last.isEnabled());
  await last.click();
  assert.equal(await page.locator('#dayEntry').inputValue(),'22:00');
  assert.equal(await page.locator('#dayExit').inputValue(),'06:00');
  assert.equal(await page.locator('#dayLunch').inputValue(),'20');
  assert(await page.locator('#dayOvernight').isChecked());
  assert.equal(await page.locator('#dayObservation').inputValue(),'');
  await page.locator('#shiftFavorites summary').click();
  await page.locator('[data-shift-favorite-save="night"]').click();
  assert.match(await page.locator('[data-shift-template="night"]').innerText(),/20 min/);
  await page.locator('#cancelDayDialog').click();
  assert.match(await page.locator('#daysValue').innerText(),/^1 jornada$/);
  await page.locator('#hourlyRate').fill('12');await page.locator('#hourlyRate').press('Tab');
  assert.match(await page.locator('#eurWageValue').innerText(),/92,00/);
  await page.locator('#expenseDescription').fill('Prueba comida');await page.locator('#expenseAmount').fill('3.00');
  await page.locator('#expenseSubmit').click();
  await page.getByRole('button',{name:/Editar gasto Prueba comida/}).click();
  await page.locator('#expenseAmount').fill('4');await page.locator('#expenseSubmit').click();
  assert.match(await page.locator('#expensesValue').innerText(),/4,00/);
  await page.getByRole('button',{name:/Eliminar gasto Prueba comida/}).click();
  await page.locator('#undoExpense').click();
  assert.match(await page.locator('#expensesValue').innerText(),/4,00/);
  fxFail=true;await page.locator('#refreshRate').click();
  await page.waitForFunction(()=>document.querySelector('#rateValue').textContent.includes('Última tasa'));
  await page.locator('#dataMenu summary').click();
  const event=page.waitForEvent('download');await page.locator('#backupBtn').click();
  const file=await event;const content=JSON.parse(fs.readFileSync(await file.path(),'utf8'));
  assert(/nocturno/.test(JSON.stringify(content)));
  await page.locator('#dataMenu summary').click();
  const csvEvent=page.waitForEvent('download');await page.locator('#exportBtn').click();
  const csv=fs.readFileSync(await (await csvEvent).path(),'utf8');
  assert.match(csv,/Turno nocturno/);assert.match(csv,/Prueba comida/);
  const backupFile={name:'respaldo.json',mimeType:'application/json'};
  const asFile=data=>({...backupFile,buffer:Buffer.from(JSON.stringify(data))});
  const key='nufri-jornada-v1-2027-0';
  const bad={...content,records:{...content.records,[key]:{'4':['22:00','06:00','-0.5','Inválida']}}};
  await page.locator('#restoreFile').setInputFiles(asFile(bad));
  await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('Enero 2027, día 4'));
  assert.match(await page.locator('#hoursValue').innerText(),/7,67 h/);
  await page.locator('#dataMenu summary').click();page.once('dialog',d=>d.accept());
  await page.locator('#clearBtn').click();await page.waitForFunction(()=>document.querySelector('#hoursValue').textContent.includes('0,00'));
  page.once('dialog',d=>d.accept());await page.locator('#restoreFile').setInputFiles(asFile(content));
  await page.waitForFunction(()=>document.querySelector('#hoursValue').textContent.includes('7,67'));
  assert.match(await page.locator('#expensesValue').innerText(),/4,00/);
  await page.locator('#yearSelect').selectOption('2028');await page.locator('#monthSelect').selectOption('1');
  assert.match(await page.locator('#monthTitle').innerText(),/Febrero de 2028/);
  assert.equal(await page.locator('#daysBody button[data-day="29"]').count(),1);
  await page.reload();
  assert.equal(await page.locator('#yearSelect').inputValue(),'2028');
  assert.equal(await page.locator('#monthSelect').inputValue(),'1');
  assert.equal(await page.locator('#listViewBtn').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('#listSearch').inputValue(),'');
  await page.locator('#daysBody button[data-day="29"]').click();
  await page.locator('[data-shift-template="night"]').click();
  assert.equal(await page.locator('#dayLunch').inputValue(),'20');
  await page.locator('#cancelDayDialog').click();
  assert.deepEqual(errors,[]);
  console.log(width,scheme, 'OK: period, shifts, overnight, expenses, fx, restorable backup, layout');
  await page.close();
 }
 const recovery=await browser.newPage();
 await recovery.addInitScript(() => {
  window.supabase={createClient(_url,_key,options){
   if(options?.auth?.persistSession!==false)throw new Error('The temporary recovery session must be isolated');
   const session={user:{id:'synthetic-account'}};
   return {auth:{onAuthStateChange(callback){setTimeout(()=>callback('PASSWORD_RECOVERY',session),30)},getSession:async()=>({data:{session}})}};
  }};
 });
 await recovery.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
 await recovery.goto(app+'reset-password.html');
 await recovery.locator('#invalidPanel').waitFor({state:'visible'});
 assert(await recovery.locator('#resetPanel').isHidden());
 await recovery.goto(app+'reset-password.html?demo=1#type=recovery&access_token=browser-test&refresh_token=browser-test');
 await recovery.locator('#resetPanel').waitFor({state:'visible'});
 console.log('Recovery: ordinary session rejected; mock recovery event enables the form.');
 if(!wk){
  const offline=await browser.newPage();
  await offline.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await offline.goto(app);await offline.evaluate(()=>navigator.serviceWorker.ready);
  await offline.waitForFunction(()=>navigator.serviceWorker.controller!==null);
  await offline.context().setOffline(true);
  await offline.reload();await offline.locator('#calendarView button').first().waitFor();
  const entries=await offline.evaluate(async()=>(await (await caches.open('nufri-static-v10')).keys()).map(x=>new URL(x.url).pathname.slice('/Nufri-/'.length)));
  for(const name of ['index.html','base.css','attendance-files.js','attendance.js','profile.css','modern.css','shift-favorites.js','shift-favorites.css','register-worker.js','budget.js','budget-rules.js','budget-push.js','budget-moto.js','budget.css'])assert(entries.includes(name),name+' no está en caché');
  assert(entries.every(name=>!name.startsWith('recovery-')&&!name.endsWith('-password.html')));
  console.log('Offline reload: static shell opens and recovery pages are not cached.');
  await offline.close();
 }

 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});

