/* Browser regression: all external services are mocked or blocked. */
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), http=require('node:http');
const {chromium,webkit,devices}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{
 const p=new URL(req.url,'http://localhost').pathname, name=p==='/'?'index.html':p.slice(1);
 if(!/^[\w.-]+$/.test(name))return res.writeHead(404).end();
 const type={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};
 try{res.writeHead(200,{'content-type':type[path.extname(name)]||'application/json'});res.end(fs.readFileSync(path.join(root,name)));}
 catch {res.writeHead(404).end();}
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port, wk=process.env.NUFRI_WEBKIT==='1';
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
   if(url.includes('supabase-js'))return r.fulfill({contentType:'text/javascript',body:'window.supabase = {createClient(){return null}};'});
   return r.abort();
  });
  await page.clock.setFixedTime(new Date(2027,0,7,12));
  await page.goto(origin);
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
 await recovery.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.fulfill({contentType:'text/javascript',body:'window.supabase={createClient(){return {auth:{onAuthStateChange(cb){setTimeout(()=>cb(location.hash?"PASSWORD_RECOVERY":"SIGNED_IN",{user:{id:"test"}}),30)},getSession:async()=>({data:{session:{user:{id:"test"}}}})}}}}'}));
 await recovery.goto(origin+'/reset-password.html');
 await recovery.locator('#invalidPanel').waitFor({state:'visible'});
 assert(await recovery.locator('#resetPanel').isHidden());
 await recovery.goto(origin+'/reset-password.html?demo=1#type=recovery');
 await recovery.locator('#resetPanel').waitFor({state:'visible'});
 console.log('Recovery: ordinary session rejected; mock recovery event enables the form.');
 if(!wk){
  const offline=await browser.newPage();
  await offline.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await offline.goto(origin);await offline.evaluate(()=>navigator.serviceWorker.ready);
  await offline.waitForFunction(()=>navigator.serviceWorker.controller!==null);
  await offline.context().setOffline(true);
  await offline.reload();await offline.locator('#calendarView button').first().waitFor();
  const entries=await offline.evaluate(async()=>(await (await caches.open('nufri-static-v6')).keys()).map(x=>new URL(x.url).pathname));
  assert(entries.includes('/attendance.js')&&entries.includes('/profile.css')&&entries.includes('/modern.css')&&entries.includes('/shift-favorites.js')&&entries.includes('/shift-favorites.css')&&!entries.includes('/reset-password.html'));
  console.log('Offline reload: static shell opens and recovery pages are not cached.');
  await offline.close();
 }

 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});

