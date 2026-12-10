/* Integration regression at /Nufri-/. Every response is local or synthetic. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const base = '/Nufri-/';
const mime = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};
const mock = `
(() => {
 const user=id=>({id,email:id+'@example.invalid',user_metadata:{display_name:'Perfil '+id}});
 const session=id=>({user:user(id)});
 let cb, resolveInitial;
 const state={reads:[],adminReads:[]};
 window.fakeAuth = {
  session:(id)=>cb('SIGNED_IN',session(id)),
  signOut:()=>cb('SIGNED_OUT',null),
  resolveInitial:id=>resolveInitial({data:{session:id?session(id):null}}),
  state
 };
 window.NufriConfig={createClient:()=>({
  auth:{
   onAuthStateChange(handler){cb=handler},
   getSession(){return new Promise(resolve=>{resolveInitial=resolve})}
  },
  from(table){
   const q={id:'',select(){return q},eq(k,id){q.id=id;return q},order(){return q},range(){return q},
   maybeSingle(){state.adminReads.push(q.id);return q.id==='A'?Promise.resolve({data:{user_id:'A'}}):new Promise(()=>{})},
   then(resolve){state.reads.push(q.id);resolve({data:[]})}};
   return q;
  },
  functions:{invoke:async()=>({data:[{id:'fixture',email:'administracion-ficticia@example.invalid'}]})}
 })};
})();`;
const server = http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if (!url.pathname.startsWith(base)) return res.writeHead(404).end();
 const asset=url.pathname.slice(base.length)||'index.html';
 if (!/^[\w.-]+$/.test(asset)) return res.writeHead(404).end();
 try {
  const payload=asset==='nufri-config.js' ? mock : fs.readFileSync(path.join(__dirname,'..',asset));
  res.writeHead(200,{'content-type':mime[path.extname(asset)]||'application/json'}).end(payload);
 } catch {res.writeHead(404).end();}
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 try {
  const page=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:844}});
  page.setDefaultTimeout(6000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',r=>r.request().url().startsWith(origin+base)?r.continue():r.abort());
  await page.goto(origin+base);
  // Normal ordering: the most recent session event is authoritative and the
  // profile switches without retaining the earlier account's private cards.
  await page.evaluate(()=>{fakeAuth.session('A');fakeAuth.resolveInitial(null)});
  await page.locator('#profileTrigger[aria-label="Abrir ajustes del perfil"]').waitFor();
  await page.locator('#profileTrigger').click();
  await page.locator('#adminSection summary').click();
  await page.getByText('administracion-ficticia@example.invalid',{exact:true}).waitFor();
  await page.evaluate(()=>fakeAuth.session('B'));
  await page.waitForFunction(()=>document.querySelector('#profileVisibleName').textContent === 'Perfil B');
  assert.equal(await page.locator('#adminUsers article').count(),0);
  assert.equal(await page.locator('#adminSection').evaluate(el=>el.hidden),true);
  await page.evaluate(()=>fakeAuth.signOut());
  await page.locator('#profileTrigger[aria-label="Iniciar sesión"]').waitFor();
  assert.equal(await page.locator('#profileVisibleName').textContent(),'');
  assert.equal(await page.locator('#profileSettings').evaluate(el=>el.hidden),true);

  // An initialization response from a previous UI state is ignored after logout.
  await page.reload();
  await page.evaluate(()=>{fakeAuth.signOut();fakeAuth.resolveInitial('A')});
  await page.locator('#quickRegister').waitFor();
  await page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,20)));
  assert.equal(await page.locator('#profileTrigger').getAttribute('aria-label'),'Iniciar sesión');
  assert.deepEqual(await page.evaluate(()=>fakeAuth.state.reads),[]);
  assert.deepEqual(errors,[]);
  console.log('Chromium 390 px: account switch clears administration UI, sign-out restores guest, late initialization ignored.');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
