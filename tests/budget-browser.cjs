const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost'),name=url.pathname.replace(/^\/Nufri-\//,'')||'index.html';
 if(!/^[\w.-]+$/.test(name))return res.writeHead(404).end();
 const type={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};
 try{const content=fs.readFileSync(path.join(root,name));res.writeHead(200,{'content-type':type[path.extname(name)]||'application/json'}).end(content);}
 catch{res.writeHead(404).end();}
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 try{
 for(const width of [320,390,1280]){
  const page=await browser.newPage({viewport:{width,height:820},acceptDownloads:true});const errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.route('**/*',rr=>rr.request().url().startsWith(origin)?rr.continue():rr.abort());
  await page.clock.setFixedTime(new Date('2027-02-20T14:00:00Z'));
  await page.goto(origin+'/Nufri-/');
  await page.locator('#yearSelect').selectOption('2027');await page.locator('#monthSelect').selectOption('0');
  assert.match(await page.locator('#budgetList').textContent(),/Todavía no hay pagos/);
  const presets=["BBVA 1","BBVA 2","Tarjeta Nu","Pago Bogotá","Arriendo","Administración","Agua","Luz","Gas","Plan de internet","Plan celular","Seguros","Suscripciones"];
  assert.deepEqual(await page.locator('#budgetPreset optgroup option').allTextContents(),presets);
  for(const name of presets){
   await page.locator('#budgetPreset').selectOption(name);
   assert.equal(await page.locator('#budgetName').inputValue(),name);
   assert.equal(await page.locator('#budgetCurrency').inputValue(),'EUR');
   assert.equal(await page.locator('#budgetAmount').inputValue(),'');
   assert.equal(await page.locator('#budgetDue').inputValue(),'');
   assert.equal(await page.locator('.budget-entry').count(),0);
  }
  await page.locator('#budgetCurrency').selectOption('EUR');
  await page.locator('#budgetName').fill('Alquiler QA');
  await page.locator('#budgetAmount').fill('100.50');await page.locator('#budgetDue').fill('2027-01-31');
  await page.locator('#budgetPreset').selectOption('Gas');
  assert.equal(await page.locator('#budgetCurrency').inputValue(),'EUR');
  assert.equal(await page.locator('#budgetAmount').inputValue(),'100.50');
  assert.equal(await page.locator('#budgetDue').inputValue(),'2027-01-31');
  assert.equal(await page.locator('.budget-entry').count(),0);
  await page.clock.setFixedTime(new Date('2027-02-01T04:59:59Z'));
  await page.locator('#budgetSave').click();
  assert.equal(await page.locator('.budget-entry').getAttribute('data-state'),'pending');
  await page.clock.setFixedTime(new Date('2027-02-01T05:00:00Z'));
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  assert.equal(await page.locator('.budget-entry').getAttribute('data-state'),'late');
  await page.clock.setFixedTime(new Date('2027-02-20T14:00:00Z'));
  assert.match(await page.locator('#budgetLate').textContent(),/100,50/);
  await page.getByRole('button',{name:'Marcar pagado',exact:true}).click();
  assert.match(await page.locator('#budgetPaid').textContent(),/100,50/);
  assert.match(await page.locator('#expensesValue').textContent(),/^0/);
  await page.reload();await page.locator('#yearSelect').selectOption('2027');await page.locator('#monthSelect').selectOption('0');
  assert.equal(await page.getByRole('button',{name:'Volver a pendiente'}).count(),1);
  await page.locator('#monthSelect').selectOption('1');await page.locator('#budgetCopy').click();
  assert.match(await page.locator('#budgetList').textContent(),/2027-02-28.*Pendiente/);
  await page.locator('#budgetFilter').selectOption('paid');assert.match(await page.locator('#budgetList').textContent(),/No hay/);
  await page.locator('#budgetFilter').selectOption('all');
  const download=page.waitForEvent('download');await page.getByRole('button',{name:'Añadir al calendario'}).click();
  const file=await download;assert.match(fs.readFileSync(await file.path(),'utf8'),/TRIGGER:-P2D/);
  await page.getByRole('button',{name:'Editar',exact:true}).last().click();
  await page.locator('#budgetPreset').selectOption('BBVA 1');
  assert.equal(await page.locator('#budgetCurrency').inputValue(),'EUR');
  assert.equal(await page.locator('#budgetAmount').inputValue(),'100.50');
  assert.equal(await page.locator('#budgetDue').inputValue(),'2027-02-28');
  await page.locator('#budgetSave').click();
  assert.match(await page.locator('#budgetList').textContent(),/BBVA 1.*100,50.*€/);
  assert.equal(await page.locator('.budget-entry').count(),1);
  await page.locator('#budgetCurrency').selectOption('COP');
  await page.locator('#budgetPreset').selectOption('BBVA 2');
  assert.equal(await page.locator('#budgetCurrency').inputValue(),'COP');
  await page.locator('#budgetAmount').fill('15000');
  await page.locator('#budgetDue').fill('2027-02-25');
  await page.locator('#budgetSave').click();
  assert.match(await page.locator('#budgetTotal').textContent(),/€.*COP/);
  assert.equal(await page.locator('#budgetMotoFile').count(),0);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
  await page.close();console.log('Presupuesto OK:',width);
 }
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
