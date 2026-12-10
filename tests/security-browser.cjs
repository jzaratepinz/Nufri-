/* Entry-point checks with verified dependency bytes and mocked data services. */
'use strict';
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs'), path=require('node:path'), http=require('node:http');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const files=[
 ['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js','NUFRI_SUPABASE_BUNDLE'],
 ['https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js','NUFRI_SHEETJS_BUNDLE'],
];
const read=name=>fs.readFileSync(path.join(__dirname,'..',name));
const sri=bytes=>'sha384-'+crypto.createHash('sha384').update(bytes).digest('base64');
const assets = new Map(files.map(([url,key])=>{
 assert(process.env[key], 'Set '+key+' to the local copy of '+url);
 return [url,fs.readFileSync(process.env[key])];
}));
for(const page of ['index.html','forgot-password.html','reset-password.html']) assert(read(page).includes(Buffer.from(sri(assets.get(files[0][0])))));
assert(read('attendance-files.js').includes(Buffer.from(sri(assets.get(files[1][0])))));

const home='/Nufri-/';
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 const name=url.pathname.slice(home.length)||'index.html';
 if (!url.pathname.startsWith(home)||!/^[\w.-]+$/.test(name))return res.writeHead(404).end();
 try{
   const content=read(name), mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml'};
   res.writeHead(200,{'Content-Type':mime[path.extname(name)]||'application/json'}).end(content);
 }catch{res.writeHead(404).end();}
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 try {
 const context=await browser.newContext({serviceWorkers:'block'});
 const user={id:'10000000-0000-4000-8000-000000000001',email:'nufri@example.test',aud:'authenticated',role:'authenticated',user_metadata:{},app_metadata:{}};
 let resetRequested=false, passwordUpdated=false, localLogout=false;
 await context.route('**/*',route=>{
  const req=route.request(), url=new URL(req.url());
  if(url.origin===origin)return route.continue();
  if(assets.has(req.url()))return route.fulfill({status:200,contentType:'application/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:assets.get(req.url())});
  if(url.hostname==='api.frankfurter.dev')return route.fulfill({json:{rate:4500,date:'2026-12-08'},headers:{'Access-Control-Allow-Origin':'*'}});
  if(url.hostname==='loiyohgcgcgdjrkrbpgm.supabase.co'){
   const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,POST,PUT,OPTIONS'};
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
   if(url.pathname==='/auth/v1/recover'){
    resetRequested=true;
    assert.equal(req.postDataJSON().email,user.email);
    assert.equal(url.searchParams.get('redirect_to'),origin+home+'reset-password.html');
    return route.fulfill({headers,json:{}});
   }
   if(url.pathname==='/auth/v1/user'){
    assert.match(req.headers().authorization||'',/^Bearer /);
    if(req.method()==='PUT'){ passwordUpdated=true; assert.equal(req.postDataJSON().password,'Nueva frase 2026'); }
    return route.fulfill({headers,json:user});
   }
   if(url.pathname==='/auth/v1/logout'){
    localLogout=url.searchParams.get('scope')==='local';
    return route.fulfill({headers,status:204});
   }
  }
  return route.abort();
 });
 await context.addInitScript(()=>{
  window.policyViolations=[];
  document.addEventListener('securitypolicyviolation',event=>window.policyViolations.push([event.violatedDirective,event.blockedURI]));
 });
 const page=await context.newPage();
 await page.goto(origin+home);
 await page.waitForFunction(()=>typeof window.supabase?.createClient==='function');
 await page.locator('#calendarView button').first().waitFor();
 // Select an ordinary attendance workbook; the browser must accept the exact SheetJS bytes.
 const xlsx=require('node:vm').runInNewContext(assets.get(files[1][0]).toString()+'\nXLSX');
 const workbook=xlsx.utils.book_new();
 xlsx.utils.book_append_sheet(workbook,xlsx.utils.aoa_to_sheet([['Hora',12],['Total horas',8],['Fecha','Entrada','Salida','Almuerzo','Observaciones'],['2026-12-01','08:00','16:00',0,'Turno diurno']]),'Diciembre');
 const buffer=Buffer.from(xlsx.write(workbook,{type:'buffer',bookType:'xlsx'}));
 page.once('dialog',dialog=>dialog.accept());
 await page.locator('#importFile').setInputFiles({name:'jornadas.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer});
 await page.waitForFunction(()=>window.XLSX?.version==='0.20.3');
 await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('Importación aplicada'));
 assert.deepEqual(await page.evaluate(()=>window.policyViolations),[]);

 await page.goto(origin+home+'forgot-password.html');
 await page.locator('#email').fill(user.email);
 await page.locator('#sendButton').click();
 await page.waitForFunction(()=>document.querySelector('#message').textContent.includes('Solicitud enviada'));
 assert(resetRequested);
 assert.deepEqual(await page.evaluate(()=>window.policyViolations),[]);

 await page.goto(origin+home+'reset-password.html');
 await page.locator('#invalidPanel').waitFor({state:'visible'});
 assert(await page.locator('#resetPanel').isHidden());

 const jsonPart=part=>Buffer.from(JSON.stringify(part)).toString('base64url');
 const now=Math.floor(Date.now()/1000);
 const token=jsonPart({alg:'HS256',typ:'JWT'})+'.'+jsonPart({sub:user.id,exp:now+3600,iat:now,aud:'authenticated'})+'.dGVzdA';
 const fragment=new URLSearchParams({type:'recovery',access_token:token,refresh_token:'test-refresh',expires_in:'3600',token_type:'bearer'}).toString();
 await page.goto(origin+home+'#'+fragment);
 await page.locator('#resetPanel').waitFor({state:'visible'});
 assert.equal(new URL(page.url()).pathname,home+'reset-password.html');
 assert.equal(new URL(page.url()).hash,'');
 assert.equal(await page.evaluate(()=>Object.keys(localStorage).some(key=>key.startsWith('sb-')&&key.endsWith('-auth-token'))),false);
 await page.locator('#newPassword').fill('Nueva frase 2026');
 await page.locator('#confirmPassword').fill('Nueva frase 2026');
 await page.locator('#savePassword').click();
 await page.locator('#successPanel').waitFor({state:'visible'});
 assert(passwordUpdated);
 await page.waitForTimeout(100);
 assert(localLogout);
 assert.deepEqual(await page.evaluate(()=>window.policyViolations),[]);
 console.log('Security browser OK: verified Supabase/SheetJS SRI, CSP, workbook import, recovery email, isolated verified reset, local signout.');
 }finally{await browser.close();server.close();}
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
