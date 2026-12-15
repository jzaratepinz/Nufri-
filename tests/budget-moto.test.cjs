const {test}=require('node:test'),assert=require('node:assert/strict'),m=require('../budget-moto.js'),r=require('../budget-rules.js');
test('imports only budget, recurring dates, COP, paid and partial history',async()=>{
 const input={format:'cuentas-de-moto',version:1,data:{s:{never:'private'},b:{cat:{'Tarjeta ejemplo':365000,'Servicio demo':65000,'Sin fecha demo':123},payDays:{'Tarjeta ejemplo':31,'Servicio demo':15},payStarts:{'Tarjeta ejemplo':'2027-01','Servicio demo':'2027-01'},payRuleHistory:[{name:'Servicio demo',from:'2026-12',until:'2027-01',day:14,budget:50000}],paidOutside:[{name:'Servicio demo',month:'2026-12',dueDate:'2026-12-14',budget:50000}],e:[{id:42,c:'Tarjeta ejemplo',f:'2027-01-17',v:100000,n:'QA'}]}}};
 const b=m.parse(input);assert(!JSON.stringify(b).includes('never'));
 assert.deepEqual(m.extract(b),b);
 const rows=await m.build(b,'2027-01-20',2026,2027);
 const jan=rows['2027-01'].find(x=>x.name==='Tarjeta ejemplo');
 assert.equal(jan.currency,'COP');assert.equal(jan.cents,36500000);assert.equal(jan.covered,10000000);assert.equal(jan.due,'2027-01-31');
 assert.equal(rows['2027-02'].find(x=>x.name==='Tarjeta ejemplo').due,'2027-02-28');
 const dec=rows['2026-12'].find(x=>x.name==='Servicio demo');
 assert.equal(dec.due,'2026-12-14');assert.equal(dec.cents,5000000);assert.equal(dec.paidLegacy,true);assert.equal(r.status(dec,'2027-01-01'),'paid');
 assert.equal(rows['2027-01'].find(x=>x.name==='Sin fecha demo').due,null);
 assert.equal((await m.build(b,'2027-01-20',2027,2027))['2027-01'][0].id,rows['2027-01'][0].id);
});
test('rejects unexpected format and impossible values without normalizing them',()=>{
 assert.throws(()=>m.parse({format:'nufri-attendance',version:1}));
 assert.throws(()=>m.extract({cat:{abc:-5}}));
 assert.throws(()=>m.extract({cat:{abc:3},e:[{id:1,c:'abc',f:'2027-02-29',v:1}]}));
});
