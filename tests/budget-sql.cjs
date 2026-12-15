const fs=require('node:fs'), assert=require('node:assert/strict');
const {PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite');
(async()=>{
 const db=new PGlite();
 const a='00000000-1000-1000-1000-100000000001', b='00000000-1000-1000-1000-100000000002';
 const setUser=id=>db.exec("set role authenticated; set request.jwt.claim.sub='"+id+"'");
 const endpoint='https://web.push.apple.com/fake-a';
 const sub=(u)=>JSON.stringify({endpoint:u,keys:{p256dh:'B'+'a'.repeat(86),auth:'a'.repeat(22)}});
 try{
 await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;");
 await db.exec(fs.readFileSync('supabase/schema.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/202612150001_budget_push.sql','utf8'));
 await db.exec("grant select on public.attendance_months to service_role");
 await db.query('insert into auth.users values ($1),($2)',[a,b]);
 for(const [id,subscription,paidOn] of [[a,endpoint,null],[b,'https://web.push.apple.com/fake-b','2027-01-01']]){
   await db.exec('reset role');await setUser(id);
   await db.query('insert into nufri_budget_push(user_id,subscription) values ($1,$2)',[id,sub(subscription)]);
   await db.query('insert into attendance_months(user_id,storage_key,payload) values ($1,$2,$3)',[id,'nufri-settings-v1-budget-2027-01',JSON.stringify([{due:'2027-01-01',paidOn}])]);
 }
 assert.deepEqual((await db.query('select user_id from nufri_budget_push')).rows,[{user_id:b}]);
 await assert.rejects(db.query('select * from nufri_budget_targets($1)', ['2026-12-30']), /permission denied/);
 await assert.rejects(db.query('insert into nufri_budget_push values ($1,$2)',[a,sub('https://web.push.apple.com/other')]),/row-level security/);
 await db.exec('reset role; set role anon;');
 await assert.rejects(db.query('select * from nufri_budget_push'),/permission denied/);
 await db.exec('reset role; set role service_role;');
 const rows=(await db.query('select * from nufri_budget_targets($1)', ['2026-12-30'])).rows;
 assert.deepEqual(rows.map(x=>x.user_id),[a]);
 const claim=()=>db.query('select nufri_budget_claim($1,$2,$3) as accepted',[a,'2026-12-30',endpoint]);
 assert.equal((await claim()).rows[0].accepted,true);assert.equal((await claim()).rows[0].accepted,false);
 assert.equal((await db.query('select * from nufri_budget_targets($1)', ['2026-12-30'])).rows.length,0);
 console.log('SQL OK: RLS, sin acceso anónimo, pendiente vs pagado, cambio de año, deduplicación');
 }finally{await db.close();}
})().catch(e=>{console.error(e);process.exit(1);});
