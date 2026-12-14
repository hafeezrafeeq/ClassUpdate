// Build the Vercel storefront from the same assets and plan catalog as the hosted app.
// Only dist/public goes to the CDN. The Worker, source archive and database stay private.
import { readFile, writeFile, mkdir, rm, copyFile, readdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import './scripts/build.mjs';
const {default:worker}=await import('./dist/server/index.js');
const output='dist/public';
await rm(output,{recursive:true,force:true});
await mkdir(output,{recursive:true});
const read=path=>readFile(path,'utf8');
const save=(file,body)=>writeFile(output+'/'+file,body);
async function asset(path) {
  const res=await worker.fetch(new Request('https://classupdate.example'+path),{});
  assert.equal(res.status,200,path);
  return res;
}
function replace(text,match,value) {
  const result=text.replace(match,()=>value);
  assert.notEqual(result,text,'Update the Vercel adapter for '+match);
  return result;
}
for(const file of ['practice.pdf','home-motion.js','language.js','home.css','campus.webp','brand.svg',
  'lato.woff','lato-bold.woff','lora.woff','lora-i.woff','school.js','app.css','schoolbooks.webp',
  'sans.woff','bold.woff','favicon.svg','motion-runtime.js','qr.js']) {
  await save(file,new Uint8Array(await (await asset('/'+file)).arrayBuffer()));
}
for(const license of ['FONT-LICENSE.txt','lato-license.txt','lora-license.txt']){
  await copyFile('web/'+license,output+'/'+license);
}
await copyFile('vendor/qr/LICENSE',output+'/qr-license.txt');
const catalog=await (await asset('/catalog')).json();
assert.ok(catalog.plans.length);
await save('catalog.json',JSON.stringify(catalog));
let home=await (await asset('/')).text();
home=replace(home,/<a href="\/ClassUpdate-[^"]+\.zip" download>Source ZIP<\/a>/,'<a href="/signin">Private workspace</a>');
home=replace(home,'<button class="button secondary" data-action="request">Request a demo</button>',
  '<a class="button secondary" href="/demo?role=admin">Explore admin demo</a>');
home=replace(home,'All purchases and messages use the sandbox.',
  'Purchases and messages are simulated. Sign-in and checkout require access to the private workspace.');
await save('index.html',home);
const landing=await (await asset('/home.js')).text();
await save('home.js',replace(landing,"if(location.pathname==='/')","if(location.pathname==='/'||location.pathname==='/index.html')"));
const demo=await (await asset('/demo')).text();
await save('demo.html',replace(demo,'<script src="/app.js"','<script src="/demo-session.js" defer></script><script src="/app.js"'));
let app=await (await asset('/app.js')).text();
app=replace(app,/\+link\('Download source ZIP','\/ClassUpdate-[^']+\.zip'\)/,'');
app=replace(app,'Changes stay in this browser’s private demo workspace.','Use fictional data only. Changes stay in this demo tab.');
await save('app.js',replace(app,/async function api\(path,payload\)[\s\S]*?(?=async function refresh\()/,
  'async function api(path,payload){return classUpdateDemo(path,payload);}\n'));
const school=await read('src/schools.js');
const model=await read('src/model.js');
const viewEnd=school.indexOf('function workspaceView(');
const actions=school.indexOf('function schoolAction(');
assert.ok(viewEnd>0 && actions>viewEnd);
const demoModel=[model,school.slice(0,viewEnd),school.slice(actions)].join('\n');
const session=await read('vercel-demo.js');
await save('demo-session.js',"'use strict';\nconst classUpdateDemo=(()=>{\n"+demoModel+'\n'+session+'\nreturn handleDemo;\n})();\n');
const published=await readdir(output);
for(const f of published) {
  assert.match(f,/^[\w-]+\.(?:html|css|js|svg|webp|woff|json|txt|pdf)$/);
  if(/\.(?:html|js|json)$/.test(f)){
    assert.doesNotMatch(await read(output+'/'+f),/CU_MFA_KEY|oai-authenticated-user|\.prepare\(['"`]|ClassUpdate-v[\d.]+\.zip|appgprj_/,'Review published asset '+f);
  }
}
console.log('Vercel storefront and isolated sample workspace ready:',published.length,'files');
