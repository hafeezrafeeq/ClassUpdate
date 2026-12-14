// Run with node vercel-check.mjs. Uses only Node built-ins.
import './vercel-build.mjs';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {runInNewContext,Script} from 'node:vm';
const config=JSON.parse(readFileSync('vercel.json'));
const dir=config.outputDirectory+'/';
const read=path=>readFileSync(dir+path,'utf8');
for(const file of ['index.html','demo.html']){
  const html=read(file);
  for(const [,path] of html.matchAll(/(?:href|src)="\/([\w-]+\.[\w-]+)"/g)){
    assert.ok(existsSync(dir+path),path);
    if(path.endsWith('.js'))new Script(read(path));
  }
}
assert.equal(JSON.parse(read('catalog.json')).plans.length,3);
for(const route of ['/signin','/account','/checkout','/workspace']){
  const target=config.redirects.find(r=>r.source===route);
  assert.equal(target.destination,'https://classupdate-workspace.hafeez-rafee-5066.chatgpt.site'+route);
}
for(const file of ['ClassUpdate-v0.4.1.zip','server/index.js','src/worker.js','.openai/hosting.json','vercel.json','.env.example'])assert.ok(!existsSync(dir+file));
function demo(){
  const store=new Map();
  return runInNewContext(read('demo-session.js')+'\nclassUpdateDemo',{
    sessionStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},
    crypto,structuredClone,atob,btoa,document:{addEventListener(){}},
    fetch:async url=>{assert.equal(url,'/practice.pdf');return new Response(readFileSync(dir+'practice.pdf'))}
  });
}
const call=demo();
assert.equal((await call('state')).who.role,'parent');
for(const role of ['admin','parent','teacher','finance','student','campus','operator']){
  await call('context',{school:'cedar',role});
  const view=await call('state');
  assert.equal(view.who.role,role);
  assert.equal(view.school.id,'cedar');
}
await call('context',{school:'sunrise',role:'student'});
const file=await call('upload',{task:'w1',body:readFileSync(dir+'practice.pdf').toString('base64'),mime:'application/pdf'});
assert.equal(file.scan,'Approved');
await call('action',{action:'submit',data:{task:'w1',key:crypto.randomUUID(),body:'Demo test',attachment:file.id}});
assert.ok((await call('state')).submissions.some(s=>s.body==='Demo test'));
assert.ok(!(await demo()('state')).submissions.some(s=>s.body==='Demo test'));
await call('context',{school:'sunrise',role:'teacher'});
assert.ok((await call('state')).submissions.some(s=>s.body==='Demo test'));
await assert.rejects(call('action',{action:'export',data:{kind:'roster'}}));
await call('context',{school:'sunrise',role:'admin'});
await call('action',{action:'messaging',data:{time:'16:00',ready:true,days:[1,2,3,4,5]}});
assert.equal((await call('state')).admin.messaging.ready,true);
console.log('PASS static assets, plans, redirects, privacy checks, seven roles, school and tab isolation, assignments and messaging.');
