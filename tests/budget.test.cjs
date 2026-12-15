const {test}=require('node:test'),assert=require('node:assert/strict'),r=require('../budget-rules.js');
const sample={id:'12345678-1234-1234-1234-abcdefabcdef',name:'Alquiler',category:'Otros',cents:1023,due:'2028-01-31',paidOn:null};
test('amounts in cents, date validation, month boundaries in Bogotá',()=>{
 assert.equal(r.cents('10,23'),1023);assert.equal(r.cents('-5'),0); assert.equal(r.cents('10,234'),0);
 assert.equal(r.dateOK('2027-02-29'),false);assert.equal(r.dateOK('2028-02-29'),true);
 const before=r.budgetDay(new Date('2028-02-01T04:59:59Z')),after=r.budgetDay(new Date('2028-02-01T05:00:00Z'));
 assert.equal(before,'2028-01-31');assert.equal(after,'2028-02-01');
 assert.equal(r.status(sample,before),'pending');assert.equal(r.status(sample,after),'late');
 assert.equal(r.addDays('2027-12-30',2),'2028-01-01');
});
test('paid, overdue and outstanding, no duplicated rows',()=>{
 const paid={...sample,id:'22345678-1234-1234-1234-abcdefabcdef',paidOn:'2028-01-31'};
 assert(r.valid([sample,paid],'2028-01'));assert(!r.valid([sample,sample],'2028-01'));
 assert(!r.valid([sample],'2028-02'));assert(!r.valid([{...sample,cents:100.5}],'2028-01'));
 assert.deepEqual(r.summarize([sample,paid],'2028-02-01'),{total:2046,paid:1023,pending:1023,late:1023});
});
test('copy preserves original history and clips leap/non-leap due dates',()=>{
 const a={...sample,paidOn:'2028-01-31'};
 assert.equal(r.forMonth([a],'2028-02',()=>sample.id)[0].due,'2028-02-29');
 const b=r.forMonth([a],'2027-02',()=>sample.id)[0];assert.equal(b.due,'2027-02-28');assert.equal(b.paidOn,null);assert.equal(a.paidOn,'2028-01-31');
});
