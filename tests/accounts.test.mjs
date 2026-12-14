import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomBytes} from 'node:crypto';
import {localDB} from '../scripts/local.mjs';
import '../scripts/build.mjs';
const {default:worker}=await import('../dist/server/index.js');

function fixture(){return {DB:localDB(),CU_MFA_KEY:randomBytes(32).toString('base64')};}
function testAuthenticator(key,offset=0){
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits=Array.from(key,c=>alphabet.indexOf(c).toString(2).padStart(5,'0')).join('');
  const material=Buffer.from(bits.match(/.{8}/g).map(t=>parseInt(t,2)));
  const counter=Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)+offset));
  const digest=createHmac('sha1',material).update(counter).digest();
  return String((digest.readUInt32BE(digest.at(-1)&15)&0x7fffffff)%1000000).padStart(6,'0');
}
function visitor(env,subject='owner'){
  let proof='',school='';
  async function send(path,data){
    const origin='https://workspace.test';
    const headers={origin,'Content-Type':'application/json','x-cu-school':school};
    if(subject){
      headers['oai-authenticated-user-id']=subject;
      headers['oai-authenticated-user-email']=subject+'@example.test';
    }
    if(proof)headers.cookie=proof;
    const res=await worker.fetch(new Request(origin+path,{method:data?'POST':'GET',headers,body:data?JSON.stringify(data):undefined}),env);
    if(res.headers.has('set-cookie'))proof=res.headers.get('set-cookie').split(';')[0];
    return {status:res.status,body:res.headers.get('content-type').startsWith('application/json')?await res.json():await res.text()};
  }
  async function account(route,data,status=200){
    const res=await send('/account-api/'+route,data);
    assert.equal(res.status,status,route+': '+(res.body.error||res.status));
    if(route==='open'&&res.status===200)school=data.school;
    return res.body;
  }
  async function action(action,data,status=200){
    const res=await send('/school-api/action',{action,data});
    assert.equal(res.status,status,action+': '+(res.body.error||res.status));
    return res.body;
  }
  async function enroll(){
    const start=await account('start',{});
    assert.ok(start.setup?.length===32);
    const code=testAuthenticator(start.setup);
    const result=await account('verify',{code});
    assert.equal(result.verified,true);
    return {code,recovery:result.backupCodes};
  }
  async function purchase(plan='growth'){
    const order=await account('order',{key:crypto.randomUUID(),title:'Fictional School',interval:'monthly',plan,version:1});
    const paid=await account('pay',{id:order.id,outcome:'success'});
    assert.equal(paid.status,'active');
    await account('open',{school:order.id});
    return order.id;
  }
  return {account,send,action,enroll,purchase,state:async()=>{const res=await send('/school-api/state');assert.equal(res.status,200);return res.body;}};
}
const profile={name:'Classroom test',subjects:'Math, Science',section:'7A',zone:'Asia/Karachi',currency:'PKR',brand:'#5449ce',widgets:['work','attendance']};

test('Identity, pending MFA and verified access are distinct. Sign-out revokes access.',async()=>{
  const env=fixture();
  await visitor(env,'').account('identity',undefined,401);
  const c=visitor(env);
  await c.account('dashboard',undefined,401);
  const pending=await c.account('start',{});
  await c.account('dashboard',undefined,401);
  const res=await c.account('verify',{code:testAuthenticator(pending.setup)});
  assert.equal(res.backupCodes.length,6);
  assert.equal((await c.account('dashboard')).memberships.length,0);
  await c.account('logout',{});
  await c.account('dashboard',undefined,401);
});
test('Previously consumed TOTP and recovery codes cannot be used again',async()=>{
  const c=visitor(fixture()),{code,recovery}=await c.enroll();
  await c.account('logout',{});
  const login=await c.account('start',{});
  assert.equal(login.enrolled,true);assert.equal(login.setup,undefined);
  await c.account('verify',{code},422);
  assert.equal((await c.account('verify',{code:recovery[0]})).verified,true);
  await c.account('logout',{});await c.account('start',{});
  await c.account('verify',{code:recovery[0]},422);
  await c.account('verify',{code:recovery[1]});
});
test('Expired enrollment requires a fresh challenge and failed attempts are throttled',async()=>{
  const env=fixture(),c=visitor(env);
  const first=await c.account('start',{});
  env.DB.db.exec('UPDATE cu_access SET expires=0');
  await c.account('verify',{code:testAuthenticator(first.setup)},401);
  await c.account('start',{});
  for(let i=0;i<5;i++)await c.account('verify',{code:'invalid'},422);
  await c.account('start',{},429);
  await c.account('dashboard',undefined,401);
});
test('Concurrent verification consumes the enrollment once',async()=>{
  const env=fixture(),c=visitor(env),pending=await c.account('start',{});
  const code=testAuthenticator(pending.setup);
  const attempts=await Promise.all([c.send('/account-api/verify',{code}),c.send('/account-api/verify',{code})]);
  assert.equal(attempts.filter(r=>r.status===200).length,1);
  assert.equal(env.DB.db.prepare('SELECT count(*) AS n FROM cu_access WHERE verified=1').get().n,1);
});
test('A failed order cannot provision. Delayed setup recovers with its original payment reference.',async()=>{
  const env=fixture(),c=visitor(env);await c.enroll();
  const p={title:'Sun School',key:'one',plan:'growth',version:1,interval:'annual'};
  const order=await c.account('order',p);assert.equal(order.purchase.total,7500000);
  assert.equal((await c.account('order',p)).id,order.id);
  await c.account('open',{school:order.id},403);
  assert.equal((await c.account('pay',{id:order.id,outcome:'failed'})).status,'failed');
  await c.account('open',{school:order.id},403);
  const waiting=await c.account('pay',{id:order.id,outcome:'delay'});assert.equal(waiting.status,'verified');
  const original=env.DB.db.prepare('SELECT payment_ref FROM cu_orders').get().payment_ref;
  assert.ok(original);
  await Promise.all([c.account('pay',{id:order.id}),c.account('pay',{id:order.id})]);
  const dashboard=await c.account('dashboard');
  assert.equal(dashboard.memberships.length,1);assert.equal(dashboard.orders.length,1);
  assert.equal(env.DB.db.prepare('SELECT payment_ref FROM cu_orders').get().payment_ref,original);
});
test('School owners are isolated, wizard persists and module grants come from purchases',async()=>{
  const env=fixture(),a=visitor(env),b=visitor(env,'another');
  await a.enroll();await b.enroll();
  const id=await a.purchase('starter');await b.purchase('group');
  await b.account('open',{school:id},403);await b.account('pay',{id,outcome:'success'},404);
  assert.equal((await a.state()).roster.length,0);
  await a.action('profile',profile);
  assert.deepEqual((await a.state()).school.widgets,profile.widgets);
  assert.notEqual((await b.state()).school.name,profile.name);
  await a.action('invoice',{},403);await a.action('campus',{name:'Second'},409);
  assert.equal((await a.send('/school-api/context',{role:'operator',school:'sunrise'})).status,403);
  assert.equal((await a.send('/school-api/export?kind=roster')).status,200);
  await a.account('logout',{});assert.equal((await a.send('/school-api/export?kind=roster')).status,401);
});
test('Teacher invitation follows email, section and revocation across account sessions',async()=>{
  const env=fixture(),a=visitor(env),teacher=visitor(env,'teacher'),other=visitor(env,'another');
  await a.enroll();await teacher.enroll();await other.enroll();
  const id=await a.purchase();await a.action('profile',profile);
  const invite=await a.action('addMember',{email:'teacher@example.test',role:'teacher',name:'Test Teacher',section:'7A',subject:'Science'});
  await other.account('accept',invite,403);await teacher.account('accept',invite);await teacher.account('accept',invite,403);
  await teacher.account('open',{school:id});
  const view=await teacher.state();assert.equal(view.who.role,'teacher');
  await teacher.action('profile',profile,403);
  await a.action('revokeMember',{id:view.who.id});
  assert.equal((await teacher.send('/school-api/state')).status,403);
});
test('Daily WhatsApp simulation respects consent, allowance, retries, timezone and callback state',async()=>{
  const env=fixture(),a=visitor(env),parent=visitor(env,'guardian');await a.enroll();await parent.enroll();
  const school=await a.purchase();await a.action('profile',profile);
  const preview=await a.action('previewRoster',{csv:'roster_code,name\nT1,Test Child\nT2,Other Child',section:'7A'});
  await a.action('commitRoster',{token:preview.token});
  const student=(await a.state()).roster[0].id;
  const binding=await a.action('addMember',{role:'parent',student,approved:true,name:'Guardian',email:'guardian@example.test'});
  await parent.account('accept',binding);await parent.account('open',{school});
  assert.equal((await parent.state()).roster.length,1);
  await a.action('messaging',{ready:true,skipEmpty:false,time:'16:00'});
  await a.action('simulate',{outcome:'failed'});assert.equal((await a.state()).admin.deliveries.length,0);
  await parent.action('consent',{enabled:true});
  await a.action('simulate',{outcome:'failed'});await a.action('simulate',{outcome:'success'});
  const list=(await a.state()).admin.deliveries;assert.equal(list.length,1);assert.equal(list[0].status,'Failed');
  await parent.action('consent',{enabled:false});await a.action('retryDelivery',{key:list[0].key});
  assert.match((await a.state()).admin.deliveries[0].status,/Skipped/);
  await parent.action('consent',{enabled:true});
  const before=Date.parse('2032-03-08T10:59:00Z');
  await worker.scheduled({scheduledTime:before},env);
  assert.equal((await a.state()).admin.deliveries.length,1);
  await worker.scheduled({scheduledTime:before+60000},env);await worker.scheduled({scheduledTime:before+60000},env);
  const queued=(await a.state()).admin.deliveries;
  assert.equal(queued.length,2);assert.equal(queued[0].status,'Submitted');
  await a.action('confirmDelivery',{key:queued[0].key});assert.equal((await a.state()).admin.deliveries[0].status,'Delivered');
});
test('Preview keeps the two fictional schools separate from verified buyer accounts',async()=>{
  const env=fixture();
  const agent=visitor(env);
  const homepage=await agent.send('/');
  assert.match(homepage.body,/Choose your plan/);
  assert.match((await agent.send('/demo')).body,/Opening your school workspace/);
  await agent.send('/api/state');
  assert.equal((await agent.send('/api/context',{school:'sunrise',role:'admin'})).status,200);
  assert.equal((await agent.send('/school-api/state')).status,401);
  assert.equal((await agent.send('/account-api/dashboard')).status,401);
  await agent.send('/api/context',{school:'sunrise',role:'parent'});
  await agent.send('/api/action',{action:'consent',data:{enabled:true}});
  await agent.send('/api/context',{school:'sunrise',role:'admin'});
  await agent.send('/api/action',{action:'messaging',data:{time:'16:00',ready:true,skipEmpty:true}});
  await agent.send('/api/action',{action:'simulate',data:{outcome:'delay'}});
  const state=await agent.send('/api/state');
  assert.equal(state.body.admin.deliveries.length,2);
  assert.ok(state.body.admin.deliveries.every(m=>m.status==='Submitted'));
});

test('A later authenticator interval restores access after logout, then expires',async()=>{
  const env=fixture(),user=visitor(env);
  const enrollment=await user.account('start',{});
  await user.account('verify',{code:testAuthenticator(enrollment.setup,-1)});
  await user.account('logout',{});
  assert.equal((await user.account('start',{})).enrolled,true);
  const verified=await user.account('verify',{code:testAuthenticator(enrollment.setup)});
  assert.equal(verified.verified,true);
  assert.deepEqual(verified.backupCodes,[]);
  env.DB.db.exec('UPDATE cu_access SET expires=0');
  await user.account('dashboard',undefined,401);
  assert.equal((await user.account('identity')).verified,false);
});

test('Verified school workflow keeps classwork, marks and delivered reports scoped to the intended child',async()=>{
  const env=fixture(),owner=visitor(env);
  await owner.enroll();
  const school=await owner.purchase('group');
  await owner.action('profile',profile);
  await owner.action('campus',{name:'North'});
  await owner.action('section',{name:'8B',campus:'North'});
  for(const [section,csv] of [['7A','T1,First Pupil'],['8B','T2,Other Pupil']]){
    const preview=await owner.action('previewRoster',{csv:'roster_code,name\n'+csv,section});
    await owner.action('commitRoster',{token:preview.token});
  }
  const state=await owner.state(),[first,other]=state.roster;
  async function member(name,role,details){
    const c=visitor(env,name);await c.enroll();
    const token=await owner.action('addMember',{name,role,email:name+'@example.test',...details});
    await c.account('accept',token);await c.account('open',{school});return c;
  }
  const teacher=await member('teacher','teacher',{section:'7A',subject:'Math'});
  const campus=await member('principal','campus',{campus:'North'});
  const parent=await member('parent','parent',{student:first.id,approved:true});
  const second=await member('second','parent',{student:other.id,approved:true});
  const student=await member('student','student',{student:first.id,approved:true});
  assert.deepEqual((await campus.state()).roster.map(r=>r.id),[other.id]);
  assert.equal((await campus.state()).school.campus,'North');
  const assignment={title:'Homework',body:'Write numbers',section:'7A',due:state.day,subject:'Math'};
  await teacher.action('assignment',{...assignment,subject:'Science'},403);
  await teacher.action('assignment',assignment);
  const task=(await student.state()).tasks[0];
  assert.ok((await student.action('submit',{task:task.id,key:'response',body:'One, two'})).receipt);
  assert.equal((await teacher.state()).submissions.length,1);
  await teacher.action('attendance',{section:'7A',date:state.day,rows:[{student:first.id,status:'Present'}]});
  const grade={title:'Class quiz',student:first.id,max:10,score:9,subject:'Math',published:false};
  await teacher.action('mark',grade);
  assert.equal((await parent.state()).marks.length,0);
  await teacher.action('publish',{id:(await teacher.state()).marks[0].id});
  assert.equal((await parent.state()).marks[0].score,9);
  await owner.action('mark',{...grade,title:'Science test',subject:'Science',published:true});
  assert.equal((await teacher.state()).marks.length,1);
  assert.ok(!(await teacher.state()).activity.some(item=>item.text.includes('Science test')));
  assert.equal((await parent.state()).attendance[0].status,'Present');
  assert.equal((await second.state()).marks.length,0);
  await parent.action('consent',{enabled:true});
  await second.action('consent',{enabled:true});
  await owner.action('messaging',{ready:true,skipEmpty:true,time:'16:00',language:'ur',days:[1,2,3,4,5],holidays:['2032-03-08']});
  await worker.scheduled({scheduledTime:Date.parse('2032-03-08T11:00:00Z')},env);
  assert.equal((await owner.state()).admin.deliveries.length,0);
  await owner.action('simulate',{outcome:'success'});
  const reports=(await parent.state()).digest.updates;
  assert.equal(reports.length,1);
  assert.equal(reports[0].student,first.id);
  assert.match(reports[0].body,/اسکول/);
  assert.ok(reports[0].link.includes(reports[0].reportId));
  assert.equal((await second.state()).digest.updates.length,0);
  await owner.action('revokeMember',{id:(await parent.state()).who.id});
  assert.equal((await parent.send('/school-api/state')).status,403);
});

test('School calendar excludes holidays and weekends and does not count submissions as confirmations',async()=>{
  const env=fixture(),owner=visitor(env),guardian=visitor(env,'family');
  await owner.enroll();await guardian.enroll();
  const id=await owner.purchase();await owner.action('profile',profile);
  const preview=await owner.action('previewRoster',{csv:'roster_code,name\nP1,Test Pupil',section:'7A'});
  await owner.action('commitRoster',{token:preview.token});
  await guardian.account('accept',await owner.action('addMember',{role:'parent',email:'family@example.test',name:'Parent',approved:true,student:(await owner.state()).roster[0].id}));
  await guardian.account('open',{school:id});await guardian.action('consent',{enabled:true});
  const config={ready:true,time:'16:00',days:[1,2,3,4,5],skipEmpty:false,holidays:['2032-03-08']};
  await owner.action('messaging',{...config,days:[]},422);
  await owner.action('messaging',{...config,holidays:['2032-02-30']},422);
  await owner.action('messaging',config);
  for(const date of ['2032-03-07','2032-03-08','2032-03-09','2032-03-09']){
    await worker.scheduled({scheduledTime:Date.parse(date+'T11:05:00Z')},env);
  }
  const log=(await owner.state()).admin.deliveries;
  assert.deepEqual(log.map(m=>[m.day,m.status]),[['2032-03-09','Submitted']]);
  assert.deepEqual((await guardian.state()).digest.updates,[]);
  await owner.action('confirmDelivery',{key:log[0].key});
  assert.equal((await guardian.state()).digest.updates.length,1);
});
