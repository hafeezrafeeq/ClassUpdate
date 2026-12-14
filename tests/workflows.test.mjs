import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {localDB} from '../scripts/local.mjs';
import '../scripts/build.mjs';
const {default:app}=await import('../dist/server/index.js');
function client(DB=localDB()){
 let cookie='';async function call(path,data,origin='https://school.test'){
  const headers={cookie};if(data){headers.origin=origin;headers['content-type']='application/json';}
  const response=await app.fetch(new Request('https://school.test/api/'+path,{method:data?'POST':'GET',headers,body:data?JSON.stringify(data):undefined}),{DB});
  if(response.headers.has('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];
  const type=response.headers.get('content-type'),v=type==='application/json'?await response.json():await response.text();
  return {code:response.status,v,headers:response.headers};
 }
 async function ok(path,p){const r=await call(path,p);assert.equal(r.code,200,JSON.stringify(r.v));return r.v;}
 return {DB,call,ok,state:()=>ok('state'),ctx:(role,school='sunrise')=>ok('context',{role,school}),act:(action,data)=>ok('action',{action,data}),deny:async(action,data)=>assert.ok((await call('action',{action,data})).code>=400)};
}
test('First visit creates private fictional schools; each browser has an independent workspace',async()=>{
 const c=client();const v=await c.state();assert.equal(v.who.role,'parent');assert.deepEqual(v.roster.map(s=>s.id),['zoya','omar']);
 await c.ctx('admin');await c.act('settings',{name:'Test School',zone:'Asia/Karachi'});const other=client(c.DB);assert.equal((await other.state()).school.name,'Sunrise Academy');
 await c.ctx('parent','cedar');const cedar=await c.state();assert.equal(cedar.roster[0].id,'mina');assert.deepEqual(cedar.marks,[]);
});
test('Roster import reviews duplicates, commits once and exports current school only',async()=>{
 const c=client();await c.state();await c.ctx('admin');const raw={section:'7A',csv:'roster_code,name\nT1,"Noor, Ali"'};let a=await c.act('previewRoster',raw);
 assert.equal(a.rows[0].name,'Noor, Ali');assert.ok(!(await c.state()).roster.some(r=>r.code==='T1'));
 await c.act('commitRoster',{token:a.token});await c.deny('commitRoster',{token:a.token});assert.equal((await c.act('previewRoster',raw)).token,null);
 assert.match((await c.ok('export?kind=roster')),/T1/);await c.ctx('admin','cedar');assert.doesNotMatch(await c.ok('export?kind=roster'),/T1/);await c.ctx('teacher');assert.equal((await c.call('export?kind=roster')).code,403);
});
test('Guardian invitation accepts once, limits roster to approved child and revokes',async()=>{
 const c=client();await c.state();await c.ctx('admin');const i=await c.act('invite',{student:'ali',name:'Fictional guardian',approved:true});
 await c.ctx('parent','cedar');await c.deny('redeem',i);await c.ctx('parent');await c.act('redeem',i);const v=await c.state();assert.deepEqual(v.roster.map(r=>r.id),['ali']);await c.deny('redeem',i);
 const actor=v.who.id;await c.ctx('admin');await c.act('revoke',{id:(await c.state()).admin.invites[0].id});
 c.DB.db.prepare('UPDATE sessions SET actor=?').run(actor);const revoked=await c.state();assert.equal(revoked.roster.length,0);assert.equal(revoked.marks.length,0);
});
test('Register confirmation, required correction reason and digest deduplication',async()=>{
 const c=client();const {day}=await c.state();await c.ctx('teacher');const rows=(await c.state()).roster.map(s=>({student:s.id,status:s.id==='zoya'?'Late':'Present'}));
 await c.deny('attendance',{section:'7A',date:day,rows});const payload={section:'7A',date:day,rows,reason:'Office confirmed arrival'};await c.act('attendance',payload);await c.act('attendance',payload);
 await c.ctx('parent');const p=await c.state();assert.equal(p.attendance.find(r=>r.student==='zoya'&&r.date===day).status,'Late');assert.equal(p.activity.filter(r=>r.detail==='Late · '+day).length,1);
});
test('Marks distinguish zero, absence and unpublished work; reassignment removes prior class',async()=>{
 const c=client();await c.state();await c.ctx('teacher');const score={title:'Unit quiz',subject:'Science',max:10,score:0,student:'zoya'};await c.act('mark',score);
 const m=(await c.state()).marks.find(v=>v.title==='Unit quiz');await c.ctx('parent');assert.ok(!(await c.state()).marks.some(v=>v.id===m.id));
 await c.ctx('teacher');await c.act('publish',{id:m.id});await c.act('mark',{...score,title:'Absent record',status:'Absent',score:null,published:true});await c.deny('mark',{...score,score:11});
 await c.ctx('parent');const p=await c.state();assert.equal(p.marks.find(v=>v.id===m.id).score,0);assert.equal(p.marks.find(v=>v.title==='Absent record').score,null);
 await c.ctx('admin');await c.act('teacherSection',{section:'5B'});await c.ctx('teacher');assert.ok(!(await c.state()).marks.some(v=>v.id===m.id));await c.deny('correctMark',{id:m.id,score:4,reason:'Reviewed'});
});
test('Assignment publication, receipt on retry, revisions, feedback, and guardian visibility',async()=>{
 const c=client();const {day}=await c.state();await c.ctx('teacher');await c.act('assignment',{section:'7A',title:'Lab notes',body:'Describe the observation.',subject:'Science',due:day});
 await c.ctx('student');const id=(await c.state()).tasks.find(t=>t.title==='Lab notes').id;const req={task:id,body:'Leaf cells',key:'one'};
 const [a,b]=await Promise.all([c.act('submit',req),c.act('submit',req)]);assert.equal(a.receipt,b.receipt);await c.act('submit',{...req,key:'two',body:'Revised notes'});
 await c.ctx('teacher');await c.act('review',{id:a.receipt,feedback:'Good observation.'});await c.ctx('parent');const rows=(await c.state()).submissions.filter(x=>x.task===id);assert.equal(rows.length,2);assert.ok(rows.some(r=>r.feedback==='Good observation.'));
});
test('Opaque QR rotation, expiry, wrong context and concurrent duplicate scans',async()=>{
 const c=client();await c.state();await c.ctx('teacher');const old=await c.act('qr',{section:'7A'}),q=await c.act('qr',{section:'7A'});await c.ctx('student');await c.deny('scan',old);
 const results=await Promise.all([c.act('scan',q),c.act('scan',q)]);assert.deepEqual(results.map(v=>v.already).sort(),[false,true]);await c.ctx('teacher');
 assert.deepEqual((await c.state()).qr[0].students,['zoya']);await c.ctx('student','cedar');await c.deny('scan',q);
 await c.ctx('student');const row=c.DB.db.prepare("SELECT records FROM schools WHERE school='sunrise'").get(),d=JSON.parse(row.records);d.qr.forEach(x=>x.expires=1);c.DB.db.prepare("UPDATE schools SET records=? WHERE school='sunrise'").run(JSON.stringify(d));await c.deny('scan',q);
});
test('Finance issues challan, rejected attempt stays unpaid, concurrent payment has one receipt',async()=>{
 const c=client();const {day}=await c.state();await c.ctx('finance');const v=await c.state();assert.equal(v.marks.length,0);assert.equal(v.tasks.length,0);await c.deny('mark',{});
 const inv=await c.act('invoice',{student:'zoya',title:'Lab fee',amount:12345,due:day});const p={invoice:inv.invoice,currency:'PKR',key:'failed',amount:2345,status:'failed'};await c.act('payment',p);
 assert.equal((await c.state()).invoices.find(i=>i.id===p.invoice).paid,0);const ok={...p,key:'paid',status:'success'};const [a,b]=await Promise.all([c.act('payment',ok),c.act('payment',ok)]);assert.equal(a.receipt,b.receipt);assert.ok(a.receipt.startsWith('R-'));
 await c.deny('payment',{...ok,amount:12345,key:'over'});await c.deny('payment',{...ok,currency:'USD'});const after=await c.state();assert.equal(after.invoices.find(i=>i.id===p.invoice).paid,2345);assert.equal(after.ledger.filter(l=>l.receipt).length,1);
});
test('Module pricing, dependency, entitlement and historical export, separate subscription series',async()=>{
 const c=client();await c.state();await c.ctx('admin');await c.deny('plan',{modules:['qr'],version:1});const p=await c.act('plan',{modules:['attendance'],version:1});assert.match(p.plan,/^SUB-/);const v=await c.state();assert.equal(v.admin.plans[0].total,200000);assert.deepEqual(v.marks,[]);assert.match(await c.ok('export?kind=history'),/Fractions quiz/);
 await c.ctx('teacher');await c.deny('qr',{section:'7A'});await c.deny('mark',{});await c.ctx('operator');assert.equal((await c.state()).roster.length,0);await c.act('price',{module:'attendance',amount:220000});await c.ctx('admin');await c.deny('plan',{modules:['attendance'],version:1});await c.act('plan',{modules:['attendance'],version:2});assert.equal((await c.state()).admin.plans.at(-1).total,220000);
});
test('Private files require linked submission, active entitlement and sandbox scan approval',async()=>{
 const c=client();await c.state();await c.ctx('student');const fixture=readFileSync('web/practice.pdf').toString('base64');
 assert.equal((await c.call('upload',{task:'w1',mime:'video/mp4',body:fixture})).code,422);
 const good=await c.ok('upload',{task:'w1',mime:'application/pdf',body:fixture});assert.equal(good.scan,'Approved');assert.equal((await c.call('file?id='+good.id)).code,403);
 await c.act('submit',{task:'w1',attachment:good.id,body:'',key:'fixture'});assert.match(await c.ok('file?id='+good.id),/^%PDF/);
 const q=await c.ok('upload',{task:'w1',mime:'application/pdf',body:Buffer.from('%PDF-1.3 fictional').toString('base64')});await c.act('submit',{task:'w1',attachment:q.id,body:'Review pending'});assert.equal((await c.call('file?id='+q.id)).code,403);
 await c.ctx('finance');assert.equal((await c.call('file?id='+good.id)).code,403);await c.ctx('parent','cedar');assert.equal((await c.call('file?id='+good.id)).code,403);
});
test('Role checks and session scope reject missing sessions and foreign student references',async()=>{
 const c=client();assert.equal((await c.call('action',{action:'invoice',data:{}})).code,401);await c.state();assert.equal((await c.call('context',{school:'sunrise',role:'admin'},'https://other.test')).code,403);
 await c.ctx('admin','cedar');await c.deny('invite',{student:'zoya',name:'Demo',approved:true});await c.ctx('finance','cedar');await c.deny('invoice',{student:'mina',title:'Fee',amount:100,due:'2026-01-01'});
});
test('Local backup restores a committed change, school boundaries and SQLite integrity',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'cu-test-'));try{const db=localDB(join(dir,'source.sqlite')),c=client(db);await c.state();await c.ctx('admin');await c.act('settings',{name:'Restored school',zone:'UTC'});
 const backup=join(dir,'verified.sqlite');db.db.prepare('VACUUM INTO ?').run(backup);const restored=localDB(backup);assert.equal(Object.values(restored.db.prepare('PRAGMA integrity_check').get())[0],'ok');assert.equal(JSON.parse(restored.db.prepare("SELECT records FROM schools WHERE school='sunrise'").get().records).name,'Restored school');assert.equal(restored.db.prepare('SELECT COUNT(*) AS n FROM schools').get().n,2);restored.db.close();db.db.close();}finally{rmSync(dir,{recursive:true,force:true});}
});
test('Campus scope, all-or-nothing class marks and parent sandbox email delivery',async()=>{
 const c=client();await c.state();await c.ctx('admin');await c.act('campus',{name:'North'});await c.act('section',{name:'9N',campus:'North'});
 const v=await c.act('previewRoster',{section:'9N',csv:'roster_code,name\nN01,Noor Demo'});await c.act('commitRoster',{token:v.token});await c.ctx('campus');assert.ok(!(await c.state()).roster.some(x=>x.code==='N01'));await c.deny('assignment',{section:'9N'});
 await c.ctx('teacher');const marks={title:'Class assessment',subject:'Maths',section:'7A',max:10,published:true,rows:[{student:'zoya',score:6,status:'Scored'},{student:'ali',score:15,status:'Scored'}]};
 await c.deny('bulkMarks',marks);assert.ok(!(await c.state()).marks.some(x=>x.title===marks.title));marks.rows[1].score=5;await c.act('bulkMarks',marks);
 await c.ctx('parent');const visible=(await c.state()).marks.filter(x=>x.title===marks.title);assert.equal(visible.length,1);await c.act('digestPreference',{email:true});assert.equal((await c.act('sandboxDigest',{})).queued,true);assert.equal((await c.act('sandboxDigest',{})).queued,false);const o=(await c.state()).digest.outbox;assert.equal(o.length,1);assert.doesNotMatch(o[0].subject,/assessment|zoya|score/i);
});
