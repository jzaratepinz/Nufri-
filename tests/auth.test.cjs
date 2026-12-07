const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');

const implementation=readFileSync(process.env.AUTH_JS||join(__dirname,'..','auth.js'),'utf8');
const key='nufri-jornada-v1-2027-0', key2='nufri-expenses-v1-2027-0';
const date='2027-01-01T00:00:00.000Z';
const row=(user,storage_key,payload,updated_at=date)=>({user_id:user,storage_key,payload,updated_at});
const payload=(end)=>({'2':['08:00',end,0,'']});
const forever=(ms)=>new Promise(r=>setTimeout(r,ms));

class Storage {
  constructor(entries){this.map=new Map(entries);}
  key(i){return [...this.map.keys()][i]??null;}
  get length(){return this.map.size;}
  getItem(key){return this.map.get(key)??null;}
  setItem(key,value){this.map.set(key,String(value));}
  removeItem(key){this.map.delete(key);}
}
class El extends EventTarget {
  constructor(){super();this.value='';this.textContent='';this.hidden=false;this.open=false;this.children=[];}
  after(el){this.afterEl=el;}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=nodes;}
  setAttribute(){}
  removeAttribute(){}
  querySelectorAll(){return [];}
}
function harness({storage,rows,user}) {
  const ids=new Map(), element=id=>{if(!ids.has(id))ids.set(id,new El());return ids.get(id);};
  const auth={session:user&&{user:{id:user,email:user+'@example.invalid'}}, callback:null,
    getSession:async()=>({data:{session:auth.session}}),
    onAuthStateChange(fn){auth.callback=fn;},
    async signOut(){auth.session=null;auth.callback('SIGNED_OUT',null);return {error:null};},
    login(id){auth.session={user:{id,email:id+'@example.invalid'}};auth.callback('SIGNED_IN',auth.session);}
  };
  const state={offline:false, requests:[], nextRace:null};
  const db={auth, from(table){
    let operation='read', values, filters={}, start, end;
    const q={
      select(){return q},eq(k,v){filters[k]=v;return q},order(){return q},range(a,b){start=a;end=b;return q},maybeSingle(){return q},
      delete(){operation='delete';return q},insert(v){operation='insert';values=v;return q},update(v){operation='update';values=v;return q},
      then(resolve){let result;
        if(table==='app_admins')return resolve({data:null,error:null});
        state.requests.push({operation,filters,values});
        if(state.offline)return resolve({data:null,error:{message:'No connection'}});
        if(state.nextRace && operation!=='read'){state.nextRace();state.nextRace=null;}
        let matches=rows.filter(r=>Object.entries(filters).every(([k,v])=>r[k]===v));
        if(operation==='read')result={data:matches.slice(start,end+1),error:null};
        else if(operation==='insert'){
          if(rows.some(r=>r.user_id===values.user_id&&r.storage_key===values.storage_key))result={data:null,error:{code:'23505'}};
          else {matches=[values];rows.push(values);result={data:matches,error:null};}
        }else if(operation==='delete'){for(const r of matches)rows.splice(rows.indexOf(r),1);result={data:matches,error:null};}
        else { for(const r of matches)Object.assign(r,values);result={data:matches,error:null}; }
        return resolve(result);
      }
    };return q;
  }};
  const win=new EventTarget();
  Object.assign(win,{localStorage:storage,NufriConfig:{createClient:()=>db},location:{hash:'',href:'https://nufri.invalid/',origin:'https://nufri.invalid',pathname:'/'},confirm:()=>true});
  const realm={window:win,document:{getElementById:element,createElement:()=>new El()},sessionStorage:new Storage(),Event,URLSearchParams,URL,setTimeout,clearTimeout,console};
  vm.runInNewContext(implementation,realm);
  return {win,auth,state,document:element,store:win.NufriStore};
}
function button(h,label){return h.document('retrySync').afterEl.children.flatMap(x=>x.children.length?x.children:[x]).find(x=>x.textContent===label);}
function click(node){assert(node);node.dispatchEvent(new Event('click'));}
async function waitFor(pred, message){for(let i=0;i<100;i++){if(pred())return;await forever(15);}assert.fail(message);}
(async()=>{
  const storage=new Storage([['nufri-storage-owner','A'],[key,JSON.stringify(payload('12:00'))]]);
  const rows=[row('A',key,payload('11:00')), row('B',key,payload('10:00'))];
  const h=harness({storage,rows,user:'A'});
  assert.equal(h.store.getItem(key),null,'legacy owner not visible during session verification');
  await waitFor(()=>!!button(h,'Conservar mi versión'),'legacy divergence reported as conflict');
  assert.deepEqual(JSON.parse(h.store.getItem(key)),payload('12:00'));
  click(button(h,'Conservar mi versión'));
  await waitFor(()=>rows[0].payload['2'][1]==='12:00','local conflict choice saved');
  await h.auth.signOut();
  assert.equal(h.store.getItem(key),null);
  h.store.setItem(key,JSON.stringify(payload('15:00')));
  h.auth.login('B');
  await waitFor(()=>JSON.parse(h.store.getItem(key)||'null')?.['2']?.[1]==='10:00','B separate from guest');
  assert.equal(rows[1].payload['2'][1],'10:00');
  await h.auth.signOut();
  assert.deepEqual(JSON.parse(h.store.getItem(key)),payload('15:00'));
  h.auth.login('A');
  await waitFor(()=>JSON.parse(h.store.getItem(key)||'null')?.['2']?.[1]==='12:00','A still has original own data');
  h.state.offline=true;
  h.store.setItem(key,JSON.stringify(payload('13:00')));
  h.store.apply({[key]:null,[key2]:JSON.stringify([{id:1}])});
  await waitFor(()=>h.document('syncStatus').textContent.includes('No se pudo sincronizar'),'offline warning');
  const reload=harness({storage,rows,user:'A'});
  await waitFor(()=>!rows.some(x=>x.user_id==='A'&&x.storage_key===key) && rows.some(x=>x.user_id==='A'&&x.storage_key===key2),'reload delivered tombstone and put');
  reload.state.nextRace=()=>{const expense=rows.find(x=>x.user_id==='A'&&x.storage_key===key2);expense.payload=[{id:3}];expense.updated_at='2027-02-01T00:00:00.000Z';};
  reload.store.setItem(key2,JSON.stringify([{id:2}]));
  await waitFor(()=>!!button(reload,'Usar versión de la nube'),'concurrent write rejected; conflict visible');
  assert.deepEqual(JSON.parse(reload.store.getItem(key2)),[{id:2}]);
  click(button(reload,'Usar versión de la nube'));
  assert.deepEqual(JSON.parse(reload.store.getItem(key2)),[{id:3}]);
  console.log('OK: owner migration, guest/account switch, offline tombstone/reload, compare-and-set conflict and explicit resolution');
})().catch(e=>{console.error(e);process.exitCode=1;});
